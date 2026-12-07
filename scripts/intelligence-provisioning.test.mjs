import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, readdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { createIntelligenceManifest, validIntelligenceManifest, AIM_RESOURCE_IDS } from '../supabase/functions/_shared/intelligence-manifest.ts';
import { INTELLIGENCE_RESOURCES } from '../src/studio/intelligence/resources.ts';
import { createDesktopReasoningPort } from '../src/studio/intelligence/desktop.ts';
import { verifyArtifactFile } from './intelligence-resource-files.mjs';
import { AleXIntelligenceCore } from '../src/studio/aic/core.ts';

const modes = ['basic', 'spindle_0_2', 'spindle_0_3'];
const bundleImport = async options => {
  const built = await build({ bundle: true, platform: 'node', format: 'esm', write: false, ...options });
  return import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].contents).toString('base64'));
};
// Test-only bundling: expose the private validator, without changing production exports or handlers.
const exportSource = await readFile('supabase/functions/alex-mss-authorized-export/index.ts', 'utf8');
const { validManifest } = await bundleImport({
  stdin: { contents: exportSource + '\nexport { validManifest };', loader: 'ts', resolveDir: path.resolve('supabase/functions/alex-mss-authorized-export') },
  plugins: [{ name: 'no-backend-in-contract-test', setup(b) {
    b.onResolve({ filter: /_shared\/(rpc|http)\.ts$/ }, args => ({ path: args.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const authenticatedUser=()=>{},callRpc=()=>{},corsHeaders=()=>{},fail=()=>{},requirePost=()=>{};' }));
  } }],
  banner: { js: 'const Deno = { serve() {} };' },
});
const roleRoot = path.resolve('src/roles');
const roles = await Promise.all((await readdir(roleRoot, { withFileTypes: true })).filter(x => x.isDirectory() && x.name.endsWith('-Role')).map(async x => {
  const names = ['manifest','instructions','commands','knowledge','routines','triggers','memory','responses','capabilities','onboarding'];
  return Object.fromEntries(await Promise.all(names.map(async name => [name, JSON.parse(await readFile(path.join(roleRoot, x.name, name + '.json'), 'utf8'))])));
}));
const pkg = await bundleImport({
  stdin: { contents: "export {defaultConfig} from './src/studio/defaults'; export {buildPackage,validatePackageBytes} from './src/studio/package'; export {voiceClipKey} from './src/voice-scripts/clipKey'; export {calculateOffline} from './src/studio/engine';", resolveDir: process.cwd(), loader: 'ts' },
  define: { 'import.meta.env.DEV': 'false' },
  plugins: [{ name: 'role-library', setup(b) {
    b.onResolve({ filter: /roles[\\/]registry$/ }, () => ({ path: 'roles', namespace: 'fixture' }));
    b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: `const packs=${JSON.stringify(roles)}; export const rolePack=id=>packs.find(p=>p.manifest.id===id);` }));
  } }],
});
const voice = JSON.parse(await readFile('src/voices/response-manifest.json', 'utf8'));
const fixture = async (mode, extra = {}) => {
  const config = pkg.defaultConfig();
  config.intelligenceModeId = mode;
  config.intelligence = { basic: 'basic', spindle_0_2: 'advanced', spindle_0_3: 'connected' }[mode];
  config.identity.voicePackId = 'synthetic-voice'; config.identity.voicePackVersion = '1.0.0';
  Object.assign(config,extra);
  const clips = new Map(voice.responses.filter(r => r.required !== false).map(r => [pkg.voiceClipKey('synthetic-voice', r.id),
    { id: r.id, name: r.id + '.wav', rate: 16000, channels: 1, pcm: new Int16Array(160).buffer }]));
  return pkg.buildPackage(config, clips, new Date('2026-12-06T00:00:00Z'));
};
const reframe = async (original, manifest) => {
  const priorLength = new DataView(original.buffer, original.byteOffset).getUint32(8, true);
  const data = original.slice(16 + Math.ceil(priorLength / 4) * 4, -32);
  const json = Buffer.from(JSON.stringify(manifest));
  const body = Buffer.alloc(16 + Math.ceil(json.length / 4) * 4 + data.length);
  body.write('ANTP'); body.writeUInt16LE(1, 4); body.writeUInt32LE(json.length, 8); body.writeUInt32LE(data.length, 12);
  json.copy(body, 16); body.set(data, 16 + Math.ceil(json.length / 4) * 4);
  return Buffer.concat([body, Buffer.from(await crypto.subtle.digest('SHA-256', body))]);
};

test('AIM is a closed mode-bound contract with canonical personalization references', () => {
  for (const mode of modes) {
    const aim = createIntelligenceManifest(mode);
    assert.ok(validIntelligenceManifest(JSON.parse(JSON.stringify(aim)), mode));
    assert.equal(aim.bindings.configurationRevision, '/aleXIdentity/configurationVersion');
    assert.equal(aim.cloud.requested, mode === 'spindle_0_3');
    assert.equal(aim.localReasoning.enabled, mode !== 'basic');
    for (const other of modes.filter(m => m !== mode)) assert.equal(validIntelligenceManifest(aim, other), false);
    for (const bad of [null, [], { ...aim, apiKey: 'injected' }, { ...aim, schemaVersion: 999 },
      { ...aim, bindings: { ...aim.bindings, identity: '/attacker' } }, { ...aim, cloud: { requested: true, authorization: 'manifest' } }]) {
      assert.equal(validIntelligenceManifest(bad, mode), false);
    }
  }
});

test('All modes round-trip through real ANTP framing and both validators; universal models stay excluded', async () => {
  for (const mode of modes) {
    const built = await fixture(mode);
    assert.ok((await pkg.validatePackageBytes(built.bytes)).ok);
    assert.ok(validManifest(built.manifest, mode));
    assert.ok(built.manifest.resources.every(r => r.kind === 'voice'));
    assert.ok(built.bytes.length < 192 * 1024, 'compact synthetic fixture fits current manifest parser budget');
    const entry = built.manifest.resourceAudit.find(r => r.id === 'ale-x-intelligence-manifest');
    assert.equal(entry.sizeBytes, Buffer.byteLength(JSON.stringify(built.manifest.extensions.intelligenceManifest)));
    console.log(`  ${mode}: package=${built.bytes.length} AIM=${entry.sizeBytes} bytes (synthetic voice)`);
  }
});

test('Legacy ANTP without AIM stays accepted; rehashed altered AIM is rejected by both validators', async () => {
  const built = await fixture('spindle_0_2');
  const legacy = structuredClone(built.manifest); delete legacy.extensions.intelligenceManifest;
  legacy.extensions.configurationSync.configurationFields = legacy.extensions.configurationSync.configurationFields.filter(x => x !== 'intelligenceManifest');
  legacy.resourceAudit = legacy.resourceAudit.filter(x => x.id !== 'ale-x-intelligence-manifest');
  assert.ok(validManifest(legacy, 'spindle_0_2'));
  assert.ok((await pkg.validatePackageBytes(await reframe(built.bytes, legacy))).ok);
  for (const mutate of [m => { m.extensions.intelligenceManifest.cloud.requested = true; },
    m => { m.extensions.intelligenceManifest.bindings.mode = '/fake'; },
    m => { m.extensions.intelligenceManifest = null; },
    m => { m.extensions.intelligenceManifest.privateMemory = []; }]) {
    const bad = structuredClone(built.manifest); mutate(bad);
    assert.equal(validManifest(bad, 'spindle_0_2'), false);
    assert.equal((await pkg.validatePackageBytes(await reframe(built.bytes, bad))).ok, false);
  }
});

test('Resource catalog pins byte counts, digests and upstream revisions, without phone-download approval', () => {
  assert.deepEqual(INTELLIGENCE_RESOURCES.map(r => r.id), [...AIM_RESOURCE_IDS]);
  for (const r of INTELLIGENCE_RESOURCES) {
    assert.ok(Number.isSafeInteger(r.artifact.sizeBytes) && r.artifact.sizeBytes > 400_000_000);
    assert.match(r.artifact.sha256, /^[0-9a-f]{64}$/); assert.match(r.artifact.revision, /^[0-9a-f]{40}$/);
    assert.ok(r.artifact.url.includes('/' + r.artifact.revision + '/'));
    assert.equal(r.approvedForPhoneDownload, false); assert.equal(r.compatibility.androidPerformanceValidated, false);
  }
});

test('Streaming local artifact verifier rejects size, hash and format mismatches', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'alex-artifact-'));
  try {
    const file = path.join(dir, 'model.gguf'); const bytes = Buffer.from('GGUFsynthetic-format-only');
    await writeFile(file, bytes);
    const metadata = { sizeBytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
    assert.deepEqual(await verifyArtifactFile(file, metadata), { bytes: bytes.length, verified: true });
    await assert.rejects(verifyArtifactFile(file, { ...metadata, sizeBytes: bytes.length + 1 }), /size/);
    await assert.rejects(verifyArtifactFile(file, { ...metadata, sha256: '0'.repeat(64) }), /SHA-256/);
    await writeFile(file, Buffer.from('BAD!synthetic-format-only'));
    await assert.rejects(verifyArtifactFile(file, metadata), /GGUF/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('Desktop adapter uses real loopback HTTP, bounded history, loaded aliases and text-only responses', async () => {
  let behavior = 'ok'; let requests = 0; let received;
  const server = createServer(async (req, res) => {
    requests++;
    if (behavior === 'slow') return; // caller cancellation must terminate this request
    if (behavior === 'redirect') { res.writeHead(302, { location: 'https://example.invalid' }); res.end(); return; }
    if (behavior === 'oversized') { res.end('x'.repeat(262145)); return; }
    if (behavior === 'malformed') { res.end('{'); return; }
    if (req.url === '/v1/models') { res.end(JSON.stringify({ data: [{ id: behavior === 'wrong-alias' ? 'other' : AIM_RESOURCE_IDS[0] }] })); return; }
    let body = ''; for await (const chunk of req) body += chunk;
    received = JSON.parse(body);
    res.end(JSON.stringify({ choices: [{ message: behavior === 'tool' ? { content: 'done', tool_calls: [{}] } : { content: 'Synthetic runtime reply' } }] }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const settings = { url: `http://127.0.0.1:${server.address().port}`, modelId: AIM_RESOURCE_IDS[0], systemInstruction: 'Synthetic instructions' };
  const query = { requestId: 'fixture', text: 'Question', source: 'text', history: [{ role: 'user', text: 'Question' }] };
  const port = createDesktopReasoningPort(settings);
  try {
    assert.equal((await port(query, new AbortController().signal)).reply, 'Synthetic runtime reply');
    assert.equal(received.model, settings.modelId); assert.equal(received.stream, false);
    assert.deepEqual(received.messages, [{ role: 'system', content: settings.systemInstruction }, { role: 'user', content: 'Question' }]);
    const before = requests;
    for (const url of ['https://127.0.0.1:8080', 'http://example.invalid', settings.url + '/path', 'http://user:pass@127.0.0.1']) {
      await assert.rejects(createDesktopReasoningPort({ ...settings, url })(query, new AbortController().signal));
    }
    assert.equal(requests, before, 'invalid endpoints never send requests');
    for (behavior of ['wrong-alias', 'tool', 'redirect', 'oversized', 'malformed']) await assert.rejects(port(query, new AbortController().signal));
    behavior = 'slow'; const abort = new AbortController(); const timer = setTimeout(() => abort.abort(), 50);
    await assert.rejects(port(query, abort.signal)); clearTimeout(timer);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('Failed local runtime keeps supported commands and never silently falls back to cloud', async () => {
  let clouds = 0; let locals = 0;
  const context = { ownerId: 'fixture-owner', assistantId: 'fixture-assistant', modeId: 'spindle_0_3', online: true, cloudConsent: true,
    capabilities: [], memoryGates: { transferConfirmed: false, authorizedPhone: false, configurationValidated: false, localMemoryInitialized: false } };
  const core = new AleXIntelligenceCore(context, { deterministic: () => ({ matched: null, score: 0, reason: 'unknown', reply: 'Supported commands remain.', speech: [], actions: [] }),
    ports: { localReasoning: async () => { locals++; throw Error('unavailable'); }, cloud: async () => { clouds++; return { reply: 'cloud', confidence: 1 }; } } });
  const request = { requestId: 'failure', source: 'text', input: { text: 'Question' }, allowCloud: true };
  assert.equal((await core.run(request)).code, 'LOCAL_REASONING_UNAVAILABLE');
  assert.equal(locals, 1); assert.equal(clouds, 0);
});

test('Ordinary and explicit local reasoning receive the same transient conversation history', async () => {
  const history = [{ role: 'user', text: 'Previous question' }, { role: 'assistant', text: 'Previous answer' }];
  const seen = [];
  const core = new AleXIntelligenceCore({ ownerId: 'owner', assistantId: 'assistant', modeId: 'spindle_0_2', online: false,
    cloudConsent: false, capabilities: [], memoryGates: { transferConfirmed: false, authorizedPhone: false, configurationValidated: false, localMemoryInitialized: false } },
    { deterministic: () => ({ matched: null, score: 0, reason: 'unknown', reply: 'Unavailable', speech: [], actions: [] }),
      ports: { localReasoning: async query => { seen.push(query.history); return { reply: 'Synthetic history answer', confidence: .5 }; } } });
  for (const task of ['utterance', 'local_reasoning']) await core.run({ requestId: task, source: 'text', task, input: { text: 'Follow-up' }, history });
  assert.deepEqual(seen, [history, history]);
});

test('Personal AMI and temporary working state never enter personalized ANTP or AIM',async()=>{
  const secret='SYNTHETIC_AMI_PRIVATE_SENTINEL';
  const built=await fixture('spindle_0_2',{personalMemories:[{content:secret}],workingContext:{private:secret}});
  assert.ok(!JSON.stringify(built.manifest).includes(secret));
  assert.equal(built.manifest.extensions.memoryActivation.conversationMemoryIncluded,false);
  assert.equal(built.manifest.extensions.intelligenceManifest.memory.storage,'phone_private');
});

test('Evolving AWI caches and provider runtime configuration stay outside AIM and ANTP',async()=>{
  const marker='SYNTHETIC_AWI_CACHE_SENTINEL';
  const built=await fixture('spindle_0_2',{externalKnowledgeCache:[{query:marker,source:'public fixture'}],webRuntime:{evaluationEndpoint:marker}});
  assert.ok(!JSON.stringify(built.manifest).includes(marker));assert.equal(built.manifest.extensions.intelligenceManifest.web.personalMemoryInQueries,false);
});

test('Independent AKE packs and ALE runtime data never enter personalized AIM or ANTP',async()=>{
  const marker='SYNTHETIC_AKE_UNIVERSAL_RESOURCE_SENTINEL';
  const built=await fixture('spindle_0_2',{knowledgePacks:[{records:[{text:marker}]}],logicRuntime:{calculationHistory:marker}});
  assert.ok(!JSON.stringify(built.manifest).includes(marker));
  assert.ok(!Buffer.from(built.bytes).includes(Buffer.from(marker)));
});

test('Universal speech models, profiles and transient audio never enter personalized AIM or ANTP',async()=>{
  const marker='SYNTHETIC_UNIVERSAL_SPEECH_PRIVATE_AUDIO_SENTINEL';
  const built=await fixture('spindle_0_2',{speechRuntime:{model:marker,privateTranscript:marker},speechProfiles:[{data:marker}],microphoneAudio:marker});
  assert.ok(!JSON.stringify(built.manifest).includes(marker));assert.ok(!Buffer.from(built.bytes).includes(Buffer.from(marker)));
  assert.equal(built.manifest.extensions.intelligenceManifest.speech.substituteVoiceSilently,false);
});

test('Shared ALE parser preserves legacy arithmetic normalization, 40-token and spoken-result bounds',()=>{
  assert.equal(pkg.calculateOffline('what is 5 plus 7'),12);
  assert.equal(pkg.calculateOffline('10000000000000000/10000000000000000'),1);
  assert.equal(pkg.calculateOffline('('.repeat(19)+'1'+')'.repeat(19)),1);
  assert.equal(pkg.calculateOffline('('.repeat(20)+'1'+')'.repeat(20)),null);
  for(const s of ['-2','1/0','2^3','0.5','999999999999999'])assert.equal(pkg.calculateOffline(s),null,s);
});
test('Private AAI observations and ABE state never enter personalized AIM or ANTP',async()=>{
  const marker='SYNTHETIC_AAI_ABE_PRIVATE_SENTINEL';
  const built=await fixture('spindle_0_2',{adaptiveRuntime:{observations:marker},behaviorRuntime:{temporaryState:marker},learnedPreferences:marker});
  assert.ok(!JSON.stringify(built.manifest).includes(marker));assert.ok(!Buffer.from(built.bytes).includes(Buffer.from(marker)));
});
test('Milestone 8 personalized package fixtures preserve unverified ownership and canonical AIM across all modes',async()=>{
  const rows=[];for(const mode of modes){const built=await fixture(mode);assert.equal((await pkg.validatePackageBytes(built.bytes)).ok,true);
    assert.equal(built.manifest.aleXIdentity.ownerAccount.associationStatus,'development_unverified');
    assert.equal(built.manifest.aleXIdentity.smartphoneAuthorizationStatus,'not_authorized');
    assert.ok(validIntelligenceManifest(built.manifest.extensions.intelligenceManifest,mode));
    rows.push({mode,packageBytes:built.bytes.length,aimBytes:Buffer.byteLength(JSON.stringify(built.manifest.extensions.intelligenceManifest)),voiceResourceCount:built.manifest.resources.length});}
  await writeFile('docs/benchmarks/milestone-8-package-fixtures.json',JSON.stringify({schemaVersion:1,scope:'Real Studio builder and byte validator, synthetic PCM voices, no physical transfer/pairing or production ownership',passed:true,rows},null,2)+'\n');
});
