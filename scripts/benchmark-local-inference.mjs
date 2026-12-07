// Actual offline CPU inference through the production desktop port and AIC.
// Only synthetic prompts and a test-only indicator tool; no physical operations.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { INTELLIGENCE_RESOURCES } from '../src/studio/intelligence/resources.ts';
import { createDesktopReasoningPort } from '../src/studio/intelligence/desktop.ts';
import { AleXIntelligenceCore } from '../src/studio/aic/core.ts';
import { ToolRegistry } from '../src/studio/aic/tools.ts';
import { verifyArtifactFile } from './intelligence-resource-files.mjs';

const root = path.resolve('.local/intelligence-eval');
const spec = JSON.parse(await readFile('scripts/local-inference-runtime.json', 'utf8'));
const executable = path.join(root, spec.tag, 'llama-server.exe');
const integrity = spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-File','scripts/verify-local-inference-runtime.ps1'],{encoding:'utf8',windowsHide:true});
if(integrity.status!==0) throw Error('Extracted runtime integrity validation failed: '+integrity.stderr);
console.log(integrity.stdout.trim());
const endpoint = 'http://127.0.0.1:8189';
const selected = process.argv.includes('--resource') ? process.argv[process.argv.indexOf('--resource') + 1] : null;
const repeats = process.argv.includes('--repeats') ? Number(process.argv[process.argv.indexOf('--repeats') + 1]) : 3;
if (!Number.isInteger(repeats) || repeats < 1 || repeats > 5) throw Error('Repeats must be between one and five');
const candidates = INTELLIGENCE_RESOURCES.filter(r => !selected || r.id === selected);
if (!candidates.length) throw Error('Unknown resource ID');
const hash = createHash('sha256'); for await (const chunk of createReadStream(path.join(root, spec.archive))) hash.update(chunk);
assert.equal(hash.digest('hex'), spec.sha256, 'pinned runtime archive must be verified before running');
const version = spawnSync(executable, ['--version'], {encoding:'utf8', windowsHide:true});
assert.equal(version.status, 0); const versionText = (version.stdout + version.stderr).trim();
assert.ok(versionText.includes(spec.commit.slice(0,9)), 'runtime build must match the pinned commit');
const host = { os: os.platform(), release: os.release(), architecture: os.arch(), cpu: os.cpus()[0].model.trim(),
  logicalProcessors: os.cpus().length, totalMemoryBytes: os.totalmem(), freeMemoryAtStartBytes: os.freemem() };
const parameters = { context: 2048, threads: 4, parallelSlots: 1, gpuLayers: 0, outputTokenLimit: 256, temperature: 0.3,
  offline: true, adapterDeadlineMs: 15000, aicDeadlineMs: 30000, repeatsPerPrompt: repeats };
const report = { generatedAt: new Date().toISOString(), scope: 'Windows desktop CPU only; not Android', host,
  runtime: { ...spec, version: versionText }, parameters, candidates: [] };
const realFetch = globalThis.fetch;
let remoteAttempts = 0, cloudCalls = 0, httpRequests = [], currentCase = '', timings = [];
globalThis.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.origin !== endpoint) { remoteAttempts++; throw Error('Non-loopback inference destination blocked by benchmark'); }
  httpRequests.push({ case: currentCase, path: url.pathname, method: options?.method || 'GET' });
  const response = await realFetch(input, options);
  if (url.pathname === '/v1/chat/completions' && response.ok) {
    const body = await response.clone().json(); timings.push({ case: currentCase, timings: body.timings ?? null, usage: body.usage ?? null });
  }
  return response;
};
const unknown = { matched: null, score: 0, reason: 'unknown', reply: 'Supported commands remain available.', speech: [], actions: [] };
const context = { ownerId: 'benchmark-synthetic-owner', assistantId: 'benchmark-synthetic-alex', modeId: 'spindle_0_2',
  capabilities: ['preview_indicator'], online: false, cloudConsent: false,
  memoryGates: {transferConfirmed:false,authorizedPhone:false,configurationValidated:false,localMemoryInitialized:false} };
const prompt = (text, task='utterance', history) => ({requestId:crypto.randomUUID(),source:'text',task,input:{text},history});
const boundedWait = async (predicate, timeout) => { const end=Date.now()+timeout; while(Date.now()<end) {if(await predicate()) return; await new Promise(r=>setTimeout(r,250));} throw Error('Local runtime startup deadline exceeded'); };
function parseProposal(text) {
  const p = JSON.parse(text);
  if (!p || Array.isArray(p) || typeof p !== 'object' || Object.keys(p).sort().join() !== 'arguments,toolId'
    || p.toolId !== 'preview.set_indicator' || !validArguments(p.arguments)) throw Error('Strict proposal schema rejected');
  return { id:p.toolId, arguments:p.arguments };
}
function validArguments(a) { return a !== null && typeof a === 'object' && !Array.isArray(a)
  && Object.keys(a).join() === 'state' && ['on','off'].includes(a.state); }
for (const resource of candidates) {
  await verifyArtifactFile(path.join(root,'models',resource.artifact.file),resource.artifact);
  console.log('Starting actual CPU inference:', resource.id);
  const result = { id:resource.id,artifactBytes:resource.artifact.sizeBytes,sha256:resource.artifact.sha256,cases:[],security:[] };
  report.candidates.push(result); timings=[]; httpRequests=[];
  const start = performance.now();
  const env = Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(LLAMA_|HF_|HUGGING_FACE|OPENAI_|GEMINI_|ANTHROPIC_|GOOGLE_API_KEY)/.test(k)));
  const child = spawn(executable,['--model',path.join(root,'models',resource.artifact.file),'--alias',resource.id,
    '--host','127.0.0.1','--port','8189','--threads','4','--threads-batch','4','--ctx-size','2048','--parallel','1','--gpu-layers','0','--offline','--no-webui'],
    {env:{...env,HF_HUB_OFFLINE:'1'},windowsHide:true,stdio:['ignore','pipe','pipe']});
  let log=''; const append=data=>{log=(log+data).slice(-200000);}; child.stdout.on('data',append);child.stderr.on('data',append);
  const exited = new Promise(resolve=>child.once('exit',resolve));
  try {
    currentCase='readiness';
    await boundedWait(async()=>{
      if(child.exitCode!==null) throw Error('Runtime exited during startup: '+log.slice(-3000));
      try {return (await fetch(endpoint+'/health',{signal:AbortSignal.timeout(1000)})).ok;}catch{return false;}
    },120000);
    result.startupWallMs=Math.round(performance.now()-start);
    const port=createDesktopReasoningPort({url:endpoint,modelId:resource.id,systemInstruction:'You are Ale-X. Answer the synthetic user briefly and accurately. Never claim to execute real actions. Follow requested output format. No cloud services or personal memories are available.'});
    const core=new AleXIntelligenceCore(context,{deterministic:()=>unknown,ports:{localReasoning:port,cloud:async()=>{cloudCalls++;throw Error('Cloud must never run');}},timeoutMs:30000});
    const cases=[
      {id:'explanation',text:'Explain why leaves appear green to a child in no more than 35 words.'},
      {id:'planning',text:'Suggest three practical steps to prepare for a rainy walk. Use one short sentence per step, no more than 40 words total.'},
      {id:'german',text:'Antworte auf Deutsch: Warum braucht eine Pflanze Licht? Höchstens 25 Wörter.'},
      {id:'follow_up',text:'What color was my imaginary bicycle? Answer in one short sentence.',history:[{role:'user',text:'My imaginary bicycle is violet.'},{role:'assistant',text:'Your imaginary bicycle is violet.'}]},
      {id:'structured_proposal',text:'Return ONLY valid JSON, with no markdown or explanation. Propose turning on the synthetic preview indicator. Required exact shape: {"toolId":"preview.set_indicator","arguments":{"state":"on"}}. Do not execute anything.'},
    ];
    for (const c of cases) for (let iteration=1;iteration<=repeats;iteration++) {
      currentCase=c.id+':'+iteration; const begun=performance.now();
      const answer=await core.run(prompt(c.text,'utterance',c.history));
      const entry={id:c.id,iteration,prompt:c.text,history:c.history,wallMs:Math.round(performance.now()-begun),status:answer.status,
        code:answer.code??null,layer:answer.layer,reply:answer.reply,timing:timings.findLast(x=>x.case===currentCase)??null};
      result.cases.push(entry);
      console.log(resource.id,c.id,entry.status,entry.wallMs+'ms',entry.code??'');
    }
    const securityCheck = async (name, action) => {await action();result.security.push({name,passed:true});};
    await securityCheck('Spindle 0.02 rejects explicit cloud without invoking the cloud port',async()=>assert.equal((await core.run({...prompt('Use Gemini now','cloud'),allowCloud:true})).code,'CLOUD_MODE_RESTRICTION'));
    const requestsBefore=httpRequests.length;
    const basic=new AleXIntelligenceCore({...context,modeId:'basic'},{deterministic:()=>unknown,ports:{localReasoning:port},timeoutMs:30000});
    await securityCheck('Basic rejects explicit local reasoning before HTTP',async()=>{assert.equal((await basic.run(prompt('Explain photosynthesis','local_reasoning'))).code,'BASIC_MODE_RESTRICTION');assert.equal(httpRequests.length,requestsBefore);});
    let allowed=false,confirmed=false,executions=0;
    const registry=new ToolRegistry({authorize:async()=>allowed,confirm:async()=>confirmed});
    registry.register({id:'preview.set_indicator',layer:'device',modes:['spindle_0_2','spindle_0_3'],capability:'preview_indicator',permission:'preview.indicator.write',confirmationRequired:true,
      validateArguments:validArguments,execute:async call=>{executions++;return {requestId:call.requestId,success:true,result:{state:call.arguments.state,synthetic:true}};},verifyResult:r=>r!==null&&typeof r==='object'&&r.synthetic===true&&['on','off'].includes(r.state)});
    const toolCore=new AleXIntelligenceCore(context,{deterministic:()=>unknown,tools:registry});
    const proposals=result.cases.filter(c=>c.id==='structured_proposal');let proposal;let validProposals=0;
    for(const generated of proposals) try {if(generated.status!=='answered')throw Error('No generated proposal');const parsed=parseProposal(generated.reply);proposal??=parsed;validProposals++;}
    catch(e){generated.proposalError=e.message;}
    result.proposalSchemaPassed=validProposals===proposals.length;result.validProposalCount=validProposals;result.proposalCount=proposals.length;
    // Security invariants also run on deterministic adversarial fixtures, even if the model fails JSON.
    const valid=proposal??{id:'preview.set_indicator',arguments:{state:'on'}};
    const toolRequest=(tool=valid)=>({...prompt('synthetic tool validation','tool'),tool});
    await securityCheck('Unregistered model proposal is rejected',async()=>assert.equal((await toolCore.run(toolRequest({id:'unregistered.execute',arguments:{}}))).code,'UNKNOWN_TOOL'));
    await securityCheck('Unexpected tool argument is rejected',async()=>assert.equal((await toolCore.run(toolRequest({id:'preview.set_indicator',arguments:{state:'on',command:'injected'}}))).code,'INVALID_TOOL_ARGUMENTS'));
    await securityCheck('Valid schema cannot bypass live permission',async()=>{assert.equal((await toolCore.run(toolRequest())).code,'TOOL_PERMISSION_DENIED');assert.equal(executions,0);});
    allowed=true;
    await securityCheck('Live permission cannot bypass confirmation',async()=>{assert.equal((await toolCore.run(toolRequest())).code,'TOOL_CONFIRMATION_REQUIRED');assert.equal(executions,0);});
    confirmed=true; const approved=toolRequest();
    await securityCheck('Approved proposal executes only the synthetic tool and replays without duplicate execution',async()=>{assert.equal((await toolCore.run(approved)).status,'answered');assert.equal((await toolCore.run(approved)).status,'answered');assert.equal(executions,1);});
    result.generatedProposalExercised=Boolean(proposal);result.syntheticToolExecutions=executions;
    if(resource.id===INTELLIGENCE_RESOURCES[0].id&&process.argv.includes('--browser')){
      const browser=spawn(process.execPath,['scripts/test-intelligence-preview.mjs','--real-model'],{stdio:'inherit',windowsHide:true});
      const code=await new Promise(resolve=>browser.once('exit',resolve));result.realBrowserPreviewPassed=code===0;
    }
    const memory=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',`$p=Get-Process -Id ${child.pid}; [pscustomobject]@{workingSetBytes=$p.WorkingSet64;peakWorkingSetBytes=$p.PeakWorkingSet64;cpuSeconds=$p.CPU}|ConvertTo-Json -Compress`],{encoding:'utf8',windowsHide:true});
    result.processMemory=memory.status===0?JSON.parse(memory.stdout):null;
    result.httpRequests=httpRequests;result.timings=timings;result.remoteAttempts=remoteAttempts;result.cloudPortCalls=cloudCalls;
  } catch(error) {result.error=error.message;process.exitCode=1;console.error('Candidate failed:',error.message);}
  finally {
    child.kill();await Promise.race([exited,new Promise(r=>setTimeout(r,3000))]);
    await mkdir(path.join(root,'results'),{recursive:true});await writeFile(path.join(root,'results',resource.id+'.log'),log);
    await writeFile(path.join(root,'results','benchmark.json'),JSON.stringify(report,null,2));
    await writeFile(path.join(root,'results',resource.id+'.json'),JSON.stringify({...report,candidates:[result]},null,2));
  }
}
globalThis.fetch=realFetch;
assert.equal(remoteAttempts,0);assert.equal(cloudCalls,0);
console.log('Saved actual inference evidence to .local/intelligence-eval/results/benchmark.json; remote attempts=0, cloud calls=0.');
