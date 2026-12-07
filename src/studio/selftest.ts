// Run with:  npx tsx src/studio/selftest.ts
// Exercises the engine, package format, validation and the full device install
// flow (including faults) against the simulated device. No hardware needed.

import assert from 'node:assert/strict';
import { toPcm16Mono, importAudio } from './audio';
import { defaultConfig } from './defaults';
import { buildChatBody } from './api';
import { respond, evaluateRules, matchIntent } from './engine';
import { buildPackage, checkCompatibility, toDeviceAssistant, validateConfig, validatePackageBytes } from './package';
import { loadConfig, recordInstallation, reviseConfig } from './storage';
import { classifyLocalInteraction } from './usage';
import { numberKeys, requiredPhrases } from './phrases';
import { voiceClipKey } from '../voice-scripts/clipKey';
import { crc16, encodeFrame, FrameParser, MSG } from './transfer/protocol';
import { MockDevice, simulatedInfo } from './transfer/mockDevice';
import { DeviceSession, DeployError } from './transfer/session';
import type { AssistantConfig, DeviceStatus, SensorState, VoiceClip } from './types';
import { AleXIntelligenceCore } from './aic/core';

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  ok  ${name}`);
  } catch (e) {
    console.error(`FAIL  ${name}\n`, e instanceof Error ? e.message : e);
    process.exitCode = 1;
  }
}

const OK: DeviceStatus = { sensorsOk: true, heartRateSensorOk: true };
const NONE: SensorState = { heart_rate: null, spo2: null };

function config(): AssistantConfig {
  const c = defaultConfig();
  c.identity.voicePackId = 'test-voice';
  c.identity.voicePackVersion = '1.0.0';
  c.profile.preferredName = 'Kizz';
  c.profile.occupation = 'developer';
  return c;
}
const sim = (c = config()) => toDeviceAssistant(c);

await test('AIC reuses real offline calculations without a model, internet or cloud', async () => {
  const c = config();
  let cloud = 0;
  const a = sim(c);
  const core = new AleXIntelligenceCore({
    ownerId: 'fixture-owner', assistantId: c.id, modeId: 'spindle_0_2', capabilities: a.capabilities,
    online: false, cloudConsent: false,
    memoryGates: { transferConfirmed: false, authorizedPhone: false, configurationValidated: false, localMemoryInitialized: false },
  }, {
    deterministic: request => respond(a, request.input),
    ports: { cloud: async () => { cloud++; return null; } },
  });
  const answer = await core.run({ requestId: 'real-local-calculation', source: 'text',
    input: { text: 'calculate 12 * 3', sensors: NONE, status: OK } });
  assert.equal(answer.layer, 'logic');
  assert.equal(answer.engineOutput?.matched, 'offline.calculate');
  assert.match(answer.reply, /36/);
  assert.equal(cloud, 0);
});

function clip(id: string, ms = 120): VoiceClip {
  const samples = new Int16Array(Math.floor((16000 * ms) / 1000)).map((_, i) => Math.round(Math.sin(i / 8) * 8000));
  return { id, name: id + '.wav', rate: 16000, channels: 1, pcm: samples.buffer };
}

const CORE_VOICE_IDS = ['hello', 'understood', 'battery_low', 'device_connected', 'command_failed', 'goodbye', 'sys_unknown', 'sys_unsupported', 'sys_unavailable', 'sys_not_saved'];
function coreVoice(packId: string): Map<string, VoiceClip> {
  return new Map(CORE_VOICE_IDS.map((id) => [voiceClipKey(packId, id), clip(id)]));
}

await test('Ale-X identity persists across preference updates and remains development-only', () => {
  const c = config();
  const initialId = c.id;
  const ownerId = c.ownership.ownerAccountId;
  const createdAt = c.ownership.createdAt;
  const revised = reviseConfig(c, (current) => ({
    ...current,
    identity: { ...current.identity, name: 'New display name', voicePackId: 'another-pack' },
    role: { ...current.role, id: 'body-coach' },
    intelligenceModeId: 'spindle_0_2', intelligence: 'advanced',
  }), '2026-12-03T10:00:00.000Z');
  assert.equal(revised.id, initialId);
  assert.equal(revised.ownership.ownerAccountId, ownerId);
  assert.equal(revised.ownership.createdAt, createdAt);
  assert.equal(revised.ownership.configurationVersion, c.ownership.configurationVersion + 1);
  assert.equal(revised.ownership.lastConfigurationUpdateAt, '2026-12-03T10:00:00.000Z');
  assert.equal(revised.ownership.ownerAccountType, 'development');
  assert.equal(revised.ownership.ownerAssociationStatus, 'development_unverified');
  const installedWithoutFirmwareId = recordInstallation(revised, undefined, '2026-12-03T11:00:00.000Z');
  assert.equal(installedWithoutFirmwareId.ownership.installationStatus, 'installed');
  assert.equal(installedWithoutFirmwareId.ownership.deviceId, null);
  assert.equal(installedWithoutFirmwareId.ownership.deviceAssociationStatus, 'awaiting_device_association');
  const rawDeviceId = recordInstallation(revised, '123e4567-e89b-42d3-a456-426614174000', '2026-12-03T11:00:00.000Z');
  assert.equal(rawDeviceId.ownership.deviceId, null, 'a reported device ID alone is not ownership proof');
  assert.equal(rawDeviceId.ownership.deviceAssociationStatus, 'awaiting_device_association');
  const verifiedDeviceInstall = recordInstallation(revised, '123e4567-e89b-42d3-a456-426614174000', '2026-12-03T11:00:00.000Z', true);
  assert.equal(verifiedDeviceInstall.ownership.deviceAssociationStatus, 'associated');
  assert.equal(verifiedDeviceInstall.ownership.lifecycleStatus, 'installed_on_neuralspine');
  const promoted = { ...revised, ownership: { ...revised.ownership, ownerAccountType: 'production' as const, ownerAssociationStatus: 'verified' as const } };
  assert.ok(validateConfig(promoted).some((issue) => issue.where === 'Ownership'));
});

await test('legacy saved contacts are removed without changing Ale-X identity or preferences', () => {
  const original = config();
  const legacy = { ...original, schema: 1, emergencyContacts: [{ id: 'legacy-id', name: 'Private Person', phoneNumber: '+15551234567' }] };
  const previousStorage = globalThis.localStorage;
  let migratedJson = '';
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => JSON.stringify(legacy), setItem: (_key: string, value: string) => { migratedJson = value; } } });
  try {
    const migrated = loadConfig();
    assert.equal(migrated.schema, 2);
    assert.equal(migrated.id, original.id);
    assert.equal(migrated.identity.name, original.identity.name);
    assert.equal(migrated.role.id, original.role.id);
    assert.equal(migrated.intelligenceModeId, original.intelligenceModeId);
    assert.equal('emergencyContacts' in migrated, false);
    assert.ok(migratedJson.length > 0);
    assert.equal('emergencyContacts' in JSON.parse(migratedJson), false);
  } finally {
    if (previousStorage === undefined) delete (globalThis as { localStorage?: Storage }).localStorage;
    else Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: previousStorage });
  }
});

console.log('engine');
await test('number composition', () => {
  assert.deepEqual(numberKeys(76), ['n_70', 'n_6']);
  assert.deepEqual(numberKeys(120), ['n_1', 'n_100', 'n_20']);
  assert.deepEqual(numberKeys(100), ['n_1', 'n_100']);
  assert.deepEqual(numberKeys(0), ['n_0']);
  assert.deepEqual(numberKeys(15), ['n_15']);
  assert.throws(() => numberKeys(300));
});

await test('conversation + personal info', () => {
  const a = sim();
  assert.equal(respond(a, { text: 'Hello', sensors: NONE, status: OK }).reply, 'Hello Kizz.');
  assert.equal(respond(a, { text: 'what is your name?', sensors: NONE, status: OK }).reply, 'I’m Ale-X.');
  assert.equal(respond(a, { text: 'Who am I?', sensors: NONE, status: OK }).reply, 'You’re Kizz.');
  assert.equal(respond(a, { text: 'what is my job', sensors: NONE, status: OK }).reply, 'You work as developer.');
  assert.equal(respond(a, { text: 'what are my interests', sensors: NONE, status: OK }).reply, 'I don’t have that saved yet.');
  assert.equal(respond(a, { text: 'good morning', sensors: NONE, status: OK }).matched, 'chat.morning');
  assert.equal(respond(a, { text: 'goodbye', sensors: NONE, status: OK }).matched, 'chat.goodbye');
  assert.equal(respond(a, { text: 'tell me a joke', sensors: NONE, status: OK }).matched, 'chat.joke');
  assert.equal(respond(a, { text: 'could you please tell me my heart rate', sensors: NONE, status: OK }).reason, 'unavailable');
  assert.equal(respond(a, { text: 'thanks a lot', sensors: NONE, status: OK }).matched, 'chat.thanks');
});

await test('basic arithmetic works locally with no backend', () => {
  const a = sim();
  assert.equal(respond(a, { text: 'what is 24 times 7', sensors: NONE, status: OK }).reply, 'The answer is 168.');
  assert.equal(respond(a, { text: 'calculate (12 + 8) divided by 4', sensors: NONE, status: OK }).reply, 'The answer is 5.');
  assert.equal(respond(a, { text: '7 divided by 0', sensors: NONE, status: OK }).matched, null);
  assert.equal(respond(a, { text: 'calculate 300 plus 20', sensors: NONE, status: OK }).matched, null);
});

await test('wake word is stripped', () => {
  const r = respond(sim(), { text: 'Hey Anthony, what is my name', sensors: NONE, status: OK });
  assert.equal(r.matched, 'profile.who_am_i');
});

await test('biometrics use real readings only', () => {
  const a = sim();
  const none = respond(a, { text: 'what is my heart rate', sensors: NONE, status: OK });
  assert.equal(none.reason, 'unavailable');
  assert.ok(!/\d/.test(none.reply), 'no number may appear without a reading');

  const real = respond(a, { text: "what's my heart rate", sensors: { heart_rate: 76, spo2: null }, status: OK });
  assert.equal(real.reply, 'Your heart rate is 76 beats per minute.');
  assert.deepEqual(real.speech.map((p) => p.key).filter((k) => k.startsWith('n_')), ['n_70', 'n_6']);

  // out-of-range sensor value is treated as no reading, not spoken
  const bad = respond(a, { text: 'heart rate', sensors: { heart_rate: 9999, spo2: null }, status: OK });
  assert.equal(bad.reason, 'unavailable');
  const spo = respond(a, { text: 'what is my blood oxygen', sensors: { heart_rate: 70, spo2: null }, status: OK });
  assert.equal(spo.reason, 'unavailable');
});

await test('stamina and wellness are never calculated', () => {
  const a = sim();
  for (const text of ['what is my stamina level', 'give me my wellness summary']) {
    const r = respond(a, { text, sensors: { heart_rate: 80, spo2: 98 }, status: OK });
    assert.equal(r.reason, 'locked');
    assert.ok(!/\d/.test(r.reply));
  }
});

await test('capability off -> unsupported; unknown input handled', () => {
  const c = config();
  c.capabilities.haptics = false;
  const r = respond(sim(c), { text: 'turn on haptics', sensors: NONE, status: OK });
  assert.equal(r.reason, 'unsupported');
  assert.equal(respond(sim(), { text: 'blorp flarg', sensors: NONE, status: OK }).reason, 'unknown');
});

await test('hardware commands carry actions + status text', () => {
  const a = sim();
  assert.deepEqual(respond(a, { text: 'turn on haptics', sensors: NONE, status: OK }).actions, [{ type: 'haptics', value: 'on' }]);
  assert.deepEqual(respond(a, { text: 'lights off', sensors: NONE, status: OK }).actions, [{ type: 'led', value: 'off' }]);
  assert.equal(respond(a, { text: 'device status', sensors: NONE, status: OK }).reply, 'Device status: all systems are running.');
  assert.equal(
    respond(a, { text: 'check sensors', sensors: NONE, status: { sensorsOk: false, heartRateSensorOk: false } }).reply,
    'Sensor check: the heart rate sensor is not responding.',
  );
});

await test('follow-ups only outside basic mode', () => {
  const c = config();
  const asked = { text: 'what is my heart rate', sensors: { heart_rate: 70, spo2: null }, status: OK };
  assert.equal(respond(sim(c), { ...asked, text: 'again', lastIntent: 'bio.heart_rate' }).reason, 'unknown');
  c.intelligence = 'advanced';
  assert.equal(respond(sim(c), { ...asked, text: 'again', lastIntent: 'bio.heart_rate' }).matched, 'bio.heart_rate');
});

await test('rules need a real reading and respect cooldown', () => {
  const c = config();
  c.intelligence = 'advanced';
  c.rules[0].enabled = true;
  const a = sim(c);
  const fired: Record<string, number> = {};
  assert.equal(evaluateRules(a, NONE, OK, 0, fired).length, 0);
  assert.equal(evaluateRules(a, { heart_rate: 150, spo2: null }, OK, 1000, fired).length, 1);
  assert.equal(evaluateRules(a, { heart_rate: 150, spo2: null }, OK, 2000, fired).length, 0);
  assert.equal(evaluateRules(a, { heart_rate: 150, spo2: null }, OK, 400_000, fired).length, 1);
  c.intelligence = 'basic';
  assert.equal(evaluateRules(sim(c), { heart_rate: 150, spo2: null }, OK, 0, {}).length, 0);
});

await test('matching is not fooled by near misses', () => {
  const a = sim();
  assert.equal(matchIntent(a, 'how am i')?.intent.id, 'bio.how_am_i');
  assert.notEqual(matchIntent(a, 'how are you')?.intent.id, 'bio.how_am_i');
});

console.log('validation');
await test('default config is valid', () => {
  const errors = validateConfig(config()).filter((i) => i.level === 'error');
  assert.deepEqual(errors, []);
});

await test('Spine phrase limit and stock wake word are surfaced', () => {
  const c = config();
  assert.ok(validateConfig(c).some((i) => i.level === 'warning' && /Hey Alex/.test(i.message)));
  c.intents[0].phrases = Array.from({ length: 201 }, (_, i) => `command ${i}`);
  assert.ok(validateConfig(c).some((i) => i.level === 'error' && /200 configured phrases/.test(i.message)));
});

await test('bad configs are rejected', () => {
  const c = config();
  c.intelligenceModeId = 'spindle_0_3';
  c.intelligence = 'connected';
  assert.deepEqual(validateConfig(c).filter((i) => i.level === 'error'), []);

  const d = config();
  d.identity.name = '';
  d.identity.speakingSpeed = 3;
  d.intents[0].responses = ['Hi {nope}'];
  const msgs = validateConfig(d).filter((i) => i.level === 'error').map((i) => i.message).join('|');
  assert.match(msgs, /name/);
  assert.match(msgs, /speed/i);
  assert.match(msgs, /Unknown placeholder/);

  const e = config();
  const stamina = e.intents.find((i) => i.id === 'bio.stamina')!;
  stamina.responses = ['Your stamina is {heart_rate}'];
  assert.ok(validateConfig(e).some((i) => i.level === 'error' && /no validated algorithm/.test(i.message)));
});

console.log('package');
await test('build -> validate round trip with voice', async () => {
  const c = config();
  const phrases = requiredPhrases(sim(c));
  const clips = coreVoice(c.identity.voicePackId);
  for (const p of phrases.slice(0, 6)) clips.set(voiceClipKey(c.identity.voicePackId, p.id), clip(p.id));
  const built = await buildPackage(c, clips, new Date('2026-11-05T00:00:00Z'));
  assert.equal(built.included, 16);
  assert.ok(built.missing.length > 0);
  const check = await validatePackageBytes(built.bytes);
  assert.ok(check.ok, check.errors.join());
  assert.equal(check.sha256, built.sha256);
  assert.equal(check.manifest?.assistant.owner.preferredName, 'Kizz');
  assert.equal(check.manifest?.aleXIdentity.aleXId, c.id);
  assert.equal(check.manifest?.aleXIdentity.ownerAccount.id, c.ownership.ownerAccountId);
  assert.equal(check.manifest?.aleXIdentity.ownerAccount.associationStatus, 'development_unverified');
  assert.equal(check.manifest?.aleXIdentity.smartphoneAuthorizationStatus, 'not_authorized');
  assert.equal(check.manifest?.aleXIdentity.configurationVersion, c.ownership.configurationVersion);
  assert.equal(check.manifest?.aleXIdentity.installationStatus, 'not_installed');
  assert.equal(check.manifest?.aleXIdentity.installedAt, null);
  assert.ok(check.manifest?.extensions?.configurationSync.configurationFields.includes('emergencyOperationalPolicy'));
  assert.ok(!check.manifest?.extensions?.configurationSync.configurationFields.includes('emergencyRoutingConfiguration'));
  assert.ok(check.manifest?.extensions?.configurationSync.configurationFields.includes('ownerAssociationStatus'));
  assert.equal(check.manifest?.extensions?.configurationSync.updateBehavior, 'preserve_existing_memory');
  assert.equal(check.manifest?.extensions?.configurationSync.ownershipChange.neverExposePreviousOwnerMemory, true);
  assert.equal(check.manifest?.extensions?.configurationSync.ownershipChange.revokePreviousSmartphoneAuthorization, true);
  assert.equal('smartphoneBundle' in built.manifest, false);
  assert.ok(built.manifest.extensions?.operationalPolicy.operations.every((op) => op.destination === 'Smartphone app' && op.acknowledgementRequired));
  assert.deepEqual(built.manifest.extensions?.operationalPolicy.operationEnvelope.requestRequired, ['requestId', 'assistantId', 'ownerId', 'operation', 'requiredPermissions', 'destination', 'payload']);
  assert.equal(built.manifest.extensions?.configurationSync.bondingAloneProvesOwnership, false);
  assert.equal(built.manifest.extensions?.configurationSync.interruption.applyAtomically, true);
  assert.ok(built.manifest.extensions?.operationalPolicy.smartphoneResources.some((resource) => resource.id === 'dictionary' && resource.integrity === 'sha256_required'));
  assert.ok(built.manifest.extensions?.operationalPolicy.smartphoneResources.some((resource) => resource.id === 'role_intelligence_library'));
  assert.equal(built.manifest.extensions?.operationalPolicy.modeRouting.find((mode) => mode.modeId === 'basic')?.allowSmartphoneOffline, false);
  assert.equal(built.manifest.extensions?.operationalPolicy.modeRouting.find((mode) => mode.modeId === 'spindle_0_3')?.allowMalvinCloud, true);
  assert.deepEqual(built.manifest.extensions?.operationalPolicy.modeIndependentSmartphoneServices.availableModes, ['basic', 'spindle_0_2', 'spindle_0_3']);
  assert.equal(built.manifest.extensions?.operationalPolicy.modeIndependentSmartphoneServices.vinsRequired, false);
  assert.ok(built.manifest.resourceAudit.some((item) => item.id === 'operational-policy' && item.destination === 'NeuralSpine' && item.status === 'included'));
  assert.ok(built.manifest.resourceAudit.some((item) => item.id === 'offline-dictionary' && item.destination === 'Smartphone app' && item.status === 'missing'));
  assert.ok(built.manifest.resourceAudit.some((item) => item.id === 'device-owner-association' && item.status === 'missing'));
  assert.ok(built.manifest.resourceAudit.some((item) => item.id === 'offline-dictionary' && item.status === 'missing'));
  assert.ok(built.manifest.resourceAudit.some((item) => item.id === 'emergency-operational-policy' && item.status === 'included'));
  assert.ok(built.manifest.resourceAudit.some((item) => item.id === 'smartphone-emergency-services' && item.status === 'planned'));
  assert.equal(built.manifest.extensions?.memoryActivation.state, 'inactive_until_all_gates');
  assert.equal(built.manifest.extensions?.vinAccounting.localEnforcement, 'report_only');
  assert.ok(built.manifest.extensions?.requiredVoiceResponseIds.includes('hello'));
  assert.ok(!built.manifest.extensions?.requiredVoiceResponseIds.includes('usb_connected'));
  assert.equal(built.manifest.extensions?.emergency.vinExempt, true);
  assert.equal(built.manifest.extensions?.emergency.enabled, true);
  assert.equal(built.manifest.extensions?.emergency.schemaVersion, 2);
  assert.deepEqual(built.manifest.extensions?.emergency.logicalDestinations, ['primary', 'secondary', 'all_assigned_contacts']);
  console.log(`  measured synthetic unified ANTP fixture: ${built.bytes.byteLength} bytes (includes operational policy and sync contract)`);
});

await test('selected voice pack controls which recordings enter the package', async () => {
  const c = config();
  c.identity.voicePackId = 'english-us-masculine';
  c.identity.voiceGender = 'masculine';
  const selectedClips = coreVoice(c.identity.voicePackId);
  selectedClips.set(voiceClipKey('english-us-masculine', 'n_1'), clip('n_1'));
  selectedClips.set(voiceClipKey('english-us-feminine', 'n_1'), clip('n_1'));
  const built = await buildPackage(c, selectedClips);
  assert.equal(built.manifest.assistant.voice.packId, 'english-us-masculine');
  assert.equal(built.included, 11);
});

await test('universal SOS policy uses logical destinations, all modes and no Vins or personal contacts', async () => {
  const c = config();
  const built = await buildPackage(c, coreVoice(c.identity.voicePackId));
  const emergency = built.manifest.extensions!.emergency;
  assert.equal(emergency.enabled, true);
  assert.equal(emergency.vinExempt, true);
  assert.deepEqual(emergency.modeIndependent.supportedModes, ['basic', 'spindle_0_2', 'spindle_0_3']);
  assert.equal(emergency.modeIndependent.localVinsRequired, false);
  assert.equal(emergency.modeIndependent.cloudVinsRequired, false);
  assert.deepEqual(emergency.logicalDestinations, ['primary', 'secondary', 'all_assigned_contacts']);
  assert.deepEqual(emergency.operationEnvelope.requestRequired, ['requestId', 'alexId', 'ownerId', 'authorizedSessionContext', 'operationType', 'logicalDestination', 'requiredPermissions', 'destination']);
  assert.equal(emergency.operationEnvelope.duplicateRequestsRepeatOperation, false);
  assert.equal(emergency.safeguards.physicalSosHoldMilliseconds, 2000);
  assert.equal(emergency.safeguards.cancellationWindowMilliseconds, 5000);
  assert.equal(emergency.safeguards.noBiometricOrRadarAutoActivation, true);
  assert.equal(emergency.connectivityPolicy.disconnectedPhoneBehavior, 'record_local_request_and_report_no_contact_notified');
  const packageText = new TextDecoder().decode(built.bytes);
  assert.ok(!packageText.includes('emergencyContacts'));
  assert.ok(!packageText.includes('Private Contact Example'));
  assert.ok(!packageText.includes('+4915112345678'));
  assert.ok(!packageText.includes('phoneNumber'));
  const emergencyVins = classifyLocalInteraction({ matched: 'emergency.manual_sos', score: 1, reason: 'matched', reply: 'Requesting help.', speech: [], actions: [] }, sim(c));
  assert.deepEqual(emergencyVins && { category: emergencyVins.category, vins: emergencyVins.vins }, { category: 'zero-essential', vins: 0 });
  assert.ok(built.manifest.resourceAudit.some((item) => item.id === 'emergency-operational-policy' && item.status === 'included'));
  assert.ok(!built.manifest.resourceAudit.some((item) => item.id === 'emergency-contact-records'));
});

await test('corruption anywhere is detected', async () => {
  const c = config();
  const clips = coreVoice(c.identity.voicePackId);
  clips.set(voiceClipKey(c.identity.voicePackId, 'n_1'), clip('n_1'));
  const built = await buildPackage(c, clips);
  for (const at of [0, 5, 20, Math.floor(built.bytes.length / 2), built.bytes.length - 1]) {
    const bad = built.bytes.slice();
    bad[at] ^= 0x01;
    assert.equal((await validatePackageBytes(bad)).ok, false, `flip at ${at}`);
  }
  assert.equal((await validatePackageBytes(built.bytes.subarray(0, built.bytes.length - 3))).ok, false);
});

await test('saved owner profile is included for offline use', async () => {
  const c = config();
  c.profile.routines = 'wake at 5, secret routine';
  c.profile.onDevice.routines = false;
  c.profile.interests = 'climbing';
  c.profile.onDevice.interests = false;
  c.profile.shareWithCloud = false;
  c.profile.custom.push({ id: 'custom.birthday', label: 'Birthday', value: 'May 4', onDevice: false });
  const built = await buildPackage(c, coreVoice(c.identity.voicePackId));
  const text = new TextDecoder().decode(built.bytes);
  assert.ok(text.includes('secret routine'));
  assert.ok(text.includes('climbing'));
  assert.ok(text.includes('May 4'));
  const online = buildChatBody({ ...c, intelligence: 'connected' }, [{ role: 'user', text: 'When is my birthday?' }], NONE);
  assert.equal(online.profile?.routines, 'wake at 5, secret routine');
  assert.deepEqual(online.profile?.custom, [{ label: 'Birthday', value: 'May 4' }]);
  assert.equal(built.manifest.assistant.connected, null);
  assert.ok(!text.includes('GEMINI'));
});

await test('package excludes cloud URLs/credentials and preserves disabled command state', async () => {
  const c = config();
  c.connected.backendUrl = 'https://private.example/path?api_key=never-export';
  c.intents[0].enabled = false;
  const built = await buildPackage(c, coreVoice(c.identity.voicePackId));
  assert.equal(built.manifest.assistant.connected, null);
  assert.equal(built.manifest.assistant.intents.find((intent) => intent.id === c.intents[0].id)?.enabled, false);
  assert.ok(!new TextDecoder().decode(built.bytes).includes('private.example'));
  assert.ok(!new TextDecoder().decode(built.bytes).includes('private.example'));
  c.profile.custom.push({ id: 'secret', label: 'API key', value: 'sk-test', onDevice: true });
  await assert.rejects(buildPackage(c, coreVoice(c.identity.voicePackId)), /credential-related/);
});

await test('selected role instructions are present on Spine and universal role content stays app-provided', async () => {
  const c = config();
  c.role.id = 'daily-life-assistant';
  c.role.version = '1.0.0';
  const built = await buildPackage(c, coreVoice(c.identity.voicePackId));
  assert.equal(built.manifest.assistant.role.offlineInstructions?.focus, 'Everyday organization and practical routines');
  assert.equal(built.manifest.assistant.role.id, 'daily-life-assistant');
  assert.equal(built.manifest.resourceAudit.find((item) => item.id === 'selected-role-module')?.destination, 'Smartphone app');
  assert.equal(built.manifest.resourceAudit.find((item) => item.id === 'selected-role-module')?.status, 'planned');
  assert.ok(!new TextDecoder().decode(built.bytes).includes('rolePackage'));
});

await test('role packages stay interchangeable and respect per-field destinations', () => {
  const c = config();
  c.role.id = 'body-coach';
  c.role.version = '1.0.0';
  c.role.settingsByRole['body-coach'] = {
    coach_goal: { value: 'Walk every day', onDevice: true, shareWithCloud: false },
    coach_limits: { value: 'Avoid running', onDevice: false, shareWithCloud: true },
  };
  const device = sim(c);
  assert.equal(device.role.id, 'body-coach');
  assert.deepEqual(device.role.settings, { coach_goal: 'Walk every day' });
  assert.equal(respond(device, { text: 'what is my wellbeing goal', sensors: NONE, status: OK }).reply, 'Your saved wellbeing goal is Walk every day.');
  const online = buildChatBody({ ...c, intelligence: 'connected' }, [{ role: 'user', text: 'Help me plan' }], NONE);
  assert.equal(online.role?.id, 'body-coach');
  assert.deepEqual(online.role?.settings, { coach_limits: 'Avoid running' });
  c.role.id = 'daily-life-assistant';
  assert.equal(c.role.settingsByRole['body-coach'].coach_goal.value, 'Walk every day');
});

await test('compatibility blockers', async () => {
  const c = config();
  const built = await buildPackage(c, coreVoice(c.identity.voicePackId));
  const m = built.manifest;
  const n = built.bytes.length;
  assert.ok(checkCompatibility(m, simulatedInfo(), n).ok);
  assert.ok(!checkCompatibility(m, simulatedInfo({ caps: ['biometric'] }), n).ok);
  assert.ok(!checkCompatibility(m, simulatedInfo({ fw: '0.1.0' }), n).ok);
  assert.ok(!checkCompatibility(m, simulatedInfo({ hw: 'other-board' }), n).ok);
  assert.ok(!checkCompatibility(m, simulatedInfo({ proto: 2 }), n).ok);
  assert.ok(!checkCompatibility(m, simulatedInfo({ storage: { free: 100, max: 8_000_000 } }), n).ok);
  const clipMap = coreVoice(c.identity.voicePackId);
  clipMap.set(voiceClipKey(c.identity.voicePackId, 'n_1'), clip('n_1'));
  const withClip = await buildPackage(c, clipMap);
  assert.ok(checkCompatibility(withClip.manifest, simulatedInfo(), withClip.bytes.length).warnings.some((w) => /speaker/i.test(w)));
  const compressed = clip('n_1');
  compressed.mp3 = new Uint8Array([1, 2, 3]).buffer;
  const mp3Clips = coreVoice(c.identity.voicePackId);
  mp3Clips.set(voiceClipKey(c.identity.voicePackId, 'n_1'), compressed);
  const mp3Package = await buildPackage(c, mp3Clips);
  assert.ok(!checkCompatibility(mp3Package.manifest, simulatedInfo({ audio: { out: true, in: false, codecs: [] } }), mp3Package.bytes.length).ok);
});

console.log('protocol');
await test('crc16 check value and resync', () => {
  assert.equal(crc16(new TextEncoder().encode('123456789')), 0x29b1);
  const p = new FrameParser();
  const f = encodeFrame(MSG.STATUS, 7, new Uint8Array([1, 2, 3]));
  const noisy = new Uint8Array([0x00, 0xa5, 0x01, 0xff, ...f, 0x55, ...f]);
  const frames = [...p.push(noisy.subarray(0, 9)), ...p.push(noisy.subarray(9))];
  assert.equal(frames.length, 2);
  assert.deepEqual(Array.from(frames[0].payload), [1, 2, 3]);
});

console.log('install flow');
const bigPackage = async (version = '0.2.0') => {
  const c = config();
  c.packageVersion = version;
  const clips = coreVoice(c.identity.voicePackId);
  for (const p of requiredPhrases(sim(c)).slice(0, 40)) clips.set(voiceClipKey(c.identity.voicePackId, p.id), clip(p.id, 400));
  return buildPackage(c, clips);
};

await test('installs and is confirmed by the device', async () => {
  const pkg = await bigPackage();
  assert.ok(pkg.bytes.length > 100_000, `package should span many frames (${pkg.bytes.length})`);
  const dev = new MockDevice();
  const session = await DeviceSession.connect(dev);
  assert.equal(session.info.hw, 'neuralspine-s3-n16r8');
  const steps: string[] = [];
  const installed = await session.install(pkg, { onProgress: (p) => { if (!steps.includes(p.stage)) steps.push(p.stage); } });
  assert.equal(installed.sha256, pkg.sha256);
  assert.deepEqual(steps, ['check', 'send', 'verify', 'commit', 'confirm', 'done']);
  assert.deepEqual(Array.from(dev.active!), Array.from(pkg.bytes));
});

await test('corrupted local package is blocked before any transfer begins', async () => {
  const pkg = await bigPackage();
  pkg.bytes[Math.floor(pkg.bytes.length / 2)] ^= 1;
  const dev = new MockDevice();
  const session = await DeviceSession.connect(dev);
  await assert.rejects(session.install(pkg), (error: unknown) => error instanceof DeployError && error.code === 'INVALID_PACKAGE');
  assert.equal(dev.active, null);
});

await test('survives a dropped frame and a corrupted frame', async () => {
  const pkg = await bigPackage();
  const dev = new MockDevice(simulatedInfo(), { dropDataFrame: 12, corruptDataFrame: 40 });
  const session = await DeviceSession.connect(dev);
  await session.install(pkg, { ackTimeoutMs: 200 });
  assert.deepEqual(Array.from(dev.active!), Array.from(pkg.bytes));
  assert.ok(dev.rejectedFrames >= 1, 'corrupted frame was rejected by CRC');
});

await test('failed verification keeps the previous assistant', async () => {
  const dev = new MockDevice();
  const s1 = await DeviceSession.connect(dev);
  const v1 = await bigPackage('0.2.0');
  await s1.install(v1);
  const before = Array.from(dev.active!);

  dev.faults = { failVerify: true };
  const s2 = await DeviceSession.connect(dev);
  const v2 = await bigPackage('0.3.0');
  await assert.rejects(s2.install(v2), (e: unknown) => e instanceof DeployError && e.code === 'VERIFY_FAILED');
  assert.deepEqual(Array.from(dev.active!), before, 'active assistant must be untouched');
  assert.equal(dev.info.installed?.packageVersion, '0.2.0');
});

await test('a lost link mid-transfer fails cleanly and changes nothing', async () => {
  const dev = new MockDevice(simulatedInfo(), { stopAfterBytes: 20_000 });
  const session = await DeviceSession.connect(dev);
  await assert.rejects(
    session.install(await bigPackage(), { ackTimeoutMs: 30 }),
    (e: unknown) => e instanceof DeployError && e.code === 'TIMEOUT',
  );
  assert.equal(dev.active, null);
});

await test('incompatible package is refused before any data is sent', async () => {
  const dev = new MockDevice(simulatedInfo({ caps: ['biometric'] }));
  const session = await DeviceSession.connect(dev);
  const err = await session.install(await bigPackage()).catch((e) => e);
  assert.ok(err instanceof DeployError && err.code === 'INCOMPATIBLE');
  assert.ok(err.details.some((d: string) => /haptics/.test(d)));
  assert.equal(dev.active, null);
});

await test('cancelling stops the install', async () => {
  const dev = new MockDevice();
  const session = await DeviceSession.connect(dev);
  const ac = new AbortController();
  const p = session.install(await bigPackage(), { signal: ac.signal, onProgress: (x) => { if (x.stage === 'send' && x.sent > 10_000) ac.abort(); } });
  await assert.rejects(p, (e: unknown) => e instanceof DeployError && e.code === 'CANCELLED');
  assert.equal(dev.active, null);
});

console.log('audio');
await test('wav import downmixes and resamples to 16 kHz mono', async () => {
  const rate = 44100;
  const frames = rate / 2;
  const buf = new ArrayBuffer(44 + frames * 4);
  const v = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + frames * 4, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, frames * 4, true);
  for (let i = 0; i < frames; i++) { v.setInt16(44 + i * 4, 10000, true); v.setInt16(46 + i * 4, 10000, true); }
  const c = await importAudio('x.wav', buf, 'n_1');
  assert.equal(c.rate, 16000);
  assert.equal(c.pcm.byteLength / 2, 8000);
  assert.ok(Math.abs(new Int16Array(c.pcm)[100] - 10000) <= 2);
  await assert.rejects(importAudio('junk.bin', new ArrayBuffer(100), 'x'));
  assert.equal(toPcm16Mono({ rate: 16000, channels: [new Float32Array(10)] }).byteLength, 20);
});

console.log(`\n${passed} checks passed`);
