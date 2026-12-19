import { VARIABLES } from './defaults';
import { voiceClipKey } from '../voice-scripts/clipKey';
import responseManifest from '../voices/response-manifest.json';
import {validNeuralFrame} from '../../supabase/functions/_shared/neuralframe';
import {buildVoiceLibrary,validVoiceReference,type VoiceLibrary} from '../voice-scripts/sharedVoice';
import { rolePack } from '../roles/registry';
import { modeDefinition, VIN_POLICY_VERSION } from './intelligence';
import { DEFAULT_LOCAL_VIN_POLICY } from './usage';
import { CONFIGURATION_SYNC_CONTRACT, CORE_OPERATIONAL_POLICY } from './operations';
import { EMERGENCY_OPERATION_CONTRACT } from './emergency';
import { createIntelligenceManifest, validIntelligenceManifest } from '../../supabase/functions/_shared/intelligence-manifest';
import { parseTemplate, requiredPhrases, type PhraseSpec } from './phrases';
import type {
  AssistantConfig,
  CapabilityId,
  DeviceAssistant,
  DeviceInfo,
  EmergencyOperationalContract,
  Issue,
  PackageManifest,
  PackageResourceAudit,
  ProfileKey,
  ResourceEntry,
  VoiceClip,
} from './types';

export const HARDWARE_ID = 'neuralspine-s3-n16r8';
export const MIN_FIRMWARE = '0.3.0';
export const PROTOCOL_VERSION = 1;
export const VOICE_RATE = 16000;
export const MAX_SPINE_COMMAND_PHRASES = 200;

const MAGIC = [0x41, 0x4e, 0x54, 0x50]; // "ANTP"
const HEADER = 16;
const TRAILER = 32;
const SEMVER = /^\d+\.\d+\.\d+$/;
const PROFILE_KEYS: ProfileKey[] = [
  'preferredName', 'language', 'interests', 'preferences', 'occupation', 'routines',
];
const CREDENTIAL_LABEL = /\b(password|passphrase|api[\s_-]*key|secret|access[\s_-]*token|refresh[\s_-]*token|private[\s_-]*key|credential|service[\s_-]*role)\b/i;
const CREDENTIAL_VALUE = /(?:AIza[0-9A-Za-z_-]{25,}|(?:sk|pk)-[A-Za-z0-9_-]{24,}|Bearer\s+[A-Za-z0-9._~-]{24,}|eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{8,})/i;

function credentialIssues(c: AssistantConfig): string[] {
  const issues: string[] = [];
  const checkValue = (where: string, value: string) => { if (CREDENTIAL_VALUE.test(value)) issues.push(`${where} looks like a credential or access token; remove it before building the package.`); };
  for (const key of PROFILE_KEYS) checkValue(`Owner profile ${key}`, c.profile[key]);
  for (const field of c.profile.custom) {
    if (CREDENTIAL_LABEL.test(field.label)) issues.push(`Owner profile field “${field.label}” looks credential-related and cannot be packaged.`);
    checkValue(`Owner profile ${field.label || 'custom field'}`, field.value);
  }
  for (const [roleId, settings] of Object.entries(c.role.settingsByRole)) for (const [key, setting] of Object.entries(settings)) {
    if (CREDENTIAL_LABEL.test(key)) issues.push(`Role setting “${key}” looks credential-related and cannot be packaged.`);
    checkValue(`Role setting ${roleId}.${key}`, setting.value);
  }
  for (const intent of c.intents) for (const value of [...intent.phrases, ...intent.responses, intent.unavailable ?? '']) checkValue(`Command ${intent.id}`, value);
  for (const rule of c.rules) checkValue(`Rule ${rule.id}`, rule.param);
  return [...new Set(issues)];
}

/* ----------------------------------------------------------------------------
   Config -> what the device receives
---------------------------------------------------------------------------- */

export function toDeviceAssistant(c: AssistantConfig): DeviceAssistant {
  const owner: DeviceAssistant['owner'] = { custom: [] };
  for (const key of PROFILE_KEYS) {
    const value = c.profile[key].trim();
    if (value) owner[key] = value;
  }
  for (const f of c.profile.custom) {
    if (f.label.trim() && f.value.trim()) {
      owner.custom.push({ label: f.label.trim(), value: f.value.trim() });
    }
  }
  const customProfileIntents = owner.custom.map((field, index) => ({
    id: `profile.saved.${index}`,
    group: 'profile' as const,
    label: `Saved ${field.label}`,
    enabled: true,
    phrases: [`what is my ${field.label}`, `what did i tell you about ${field.label}`, `do you remember my ${field.label}`],
    responses: [`You told me your ${field.label} is ${field.value}.`],
  }));

  const selectedRole = rolePack(c.role.id);
  const roleSettings = c.role.settingsByRole[c.role.id] ?? {};
  const onDeviceRoleSettings: Record<string, string> = {};
  const roleIntents = selectedRole?.commands.settingQueries.map((command) => {
    const saved = roleSettings[command.settingKey];
    const value = saved?.onDevice && saved.value.trim() ? saved.value.trim() : '';
    if (value) onDeviceRoleSettings[command.settingKey] = value;
    const field = selectedRole.onboarding.fields.find((item) => item.key === command.settingKey);
    const label = field?.label ?? command.label;
    return {
      id: command.id,
      group: 'profile' as const,
      label: command.label,
      enabled: true,
      phrases: command.phrases,
      responses: value ? [`Your saved ${label.toLowerCase()} is ${value}.`] : [responseManifest.responses.find((response) => response.id === command.unavailableResponseId)?.text ?? 'I do not have that saved yet.'],
    };
  }) ?? [];

  return {
    name: c.identity.name.trim(),
    wakeWord: c.identity.wakeWord.trim(),
    personality: c.identity.personality,
    style: c.identity.communicationStyle,
    speed: c.identity.speakingSpeed,
    voice: { gender: c.identity.voiceGender, type: c.identity.voiceType, packId: c.identity.voicePackId, packVersion: c.identity.voicePackVersion },
    language: c.profile.language.trim() || 'English',
    owner,
    role: {
      id: selectedRole?.manifest.id ?? '',
      version: selectedRole?.manifest.version ?? '',
      settings: onDeviceRoleSettings,
      proactivity: c.role.proactivity,
      enabledTriggers: c.role.enabledTriggers.filter((id) => selectedRole?.triggers.categories.some((trigger) => trigger.id === id)),
      offlineInstructions: selectedRole ? {
        focus: selectedRole.instructions.focus,
        principles: selectedRole.instructions.principles,
        boundaries: selectedRole.instructions.boundaries,
        knowledgeSummary: selectedRole.knowledge.offlineSummary,
      } : null,
    },
    intelligence: c.intelligence,
    intelligenceModeId: c.intelligenceModeId,
    intelligenceModeVersion: c.intelligenceModeVersion,
    capabilities: (Object.keys(c.capabilities) as CapabilityId[]).filter((k) => c.capabilities[k]),
    intents: [...c.intents.map((i) => ({ ...i })), ...customProfileIntents, ...roleIntents],
    rules: c.rules.map((rule) => ({ ...rule, enabled: c.intelligence === 'basic' ? false : rule.enabled })),
    // Cloud endpoints and credentials are account/app concerns, never device package fields.
    connected: null,
  };
}

/* ----------------------------------------------------------------------------
   Validation
---------------------------------------------------------------------------- */

export function validateConfig(c: AssistantConfig): Issue[] {
  const issues: Issue[] = [];
  const err = (where: string, message: string) => issues.push({ level: 'error', where, message });
  const warn = (where: string, message: string) => issues.push({ level: 'warning', where, message });
  for (const message of credentialIssues(c)) err('Package security', message);

  if (!/^[0-9a-f-]{36}$/i.test(c.id)) err('Ale-X identity', 'Ale-X ID must be a stable UUID and cannot use a name, email or Bluetooth address.');
  if (!c.ownership || !/^dev-[0-9a-f-]{36}$/i.test(c.ownership.ownerAccountId) || c.ownership.ownerAccountType !== 'development' || c.ownership.ownerAssociationStatus !== 'development_unverified') err('Ownership', 'This Studio build only supports explicitly unverified development identities until production ownership linking is implemented.');
  if (!Number.isSafeInteger(c.ownership.configurationVersion) || c.ownership.configurationVersion < 1 || c.ownership.packageSchemaVersion !== 1) err('Ownership', 'Configuration or package schema version is invalid.');
  if (!Number.isFinite(Date.parse(c.ownership.createdAt)) || !Number.isFinite(Date.parse(c.ownership.lastConfigurationUpdateAt))) err('Ownership', 'Creation and last-update timestamps must be valid dates.');
  if (!['created_not_installed', 'awaiting_device_association', 'installed_on_neuralspine', 'awaiting_smartphone_verification', 'associated_authorized_smartphone', 'ownership_revoked', 'ownership_transferred'].includes(c.ownership.lifecycleStatus)) err('Ownership', 'Choose a supported Ale-X lifecycle state.');
  if (!['not_installed', 'installed', 'unknown'].includes(c.ownership.installationStatus) || (c.ownership.installationStatus === 'installed' && !c.ownership.installedAt)) err('Ownership', 'Installation state and install timestamp do not match.');
  if (c.ownership.deviceId !== null && (!/^[0-9a-f-]{36}$/i.test(c.ownership.deviceId) || c.ownership.deviceAssociationStatus !== 'associated')) err('Ownership', 'A NeuralSpine association needs a verified UUID device ID.');
  if (c.ownership.smartphoneAuthorizationStatus !== 'not_authorized') err('Ownership', 'This development Studio cannot assert smartphone authorization without the future owner-verification service.');

  const name = c.identity.name.trim();
  if (!name) err('Identity', 'Give your assistant a name.');
  else if (name.length > 24) err('Identity', 'The assistant name must be 24 characters or fewer.');

  const wake = c.identity.wakeWord.trim();
  if (wake.length < 2 || wake.length > 32) err('Identity', 'The wake word must be 2 to 32 characters.');
  else if (wake.split(/\s+/).length > 3) warn('Identity', 'Wake words work best at one to three words.');

  const speed = c.identity.speakingSpeed;
  if (!(speed >= 0.75 && speed <= 1.5)) err('Identity', 'Speaking speed must be between 0.75 and 1.5.');
  if (wake.toLowerCase() !== 'Hey Alex') {
    warn('Identity', 'The current Spine firmware wakes on “Hey Alex”. A custom wake word needs a matching WakeNet model.');
  }
  const selectedMode = modeDefinition(c.intelligenceModeId);
  if (c.intelligence !== selectedMode.legacyEngine) err('Intelligence', 'The selected Spindle mode and its execution mode do not match. Re-select the intelligence mode.');
  if (!SEMVER.test(c.intelligenceModeVersion)) err('Intelligence', 'The intelligence mode version must use semantic versioning.');
  if (!Number.isInteger(c.vinPolicyVersion) || c.vinPolicyVersion < 1) err('Vins', 'A valid consumption policy version is required.');
  if (!Number.isInteger(c.deviceControl.sessionTimeoutMinutes) || c.deviceControl.sessionTimeoutMinutes < 1 || c.deviceControl.sessionTimeoutMinutes > 60) err('Device Control', 'Session timeout must be between 1 and 60 minutes.');
  if (c.deviceControl.enabled && c.deviceControl.operatingSystem === 'unselected') err('Device Control', 'Choose the connected computer or device profile before enabling Device Control.');
  if (c.deviceControl.enabled) warn('Device Control', 'These preferences are saved in the package, but this website build does not execute USB HID actions.');
  const rolePhraseCount = rolePack(c.role.id)?.commands.settingQueries.reduce((count, command) => count + command.phrases.length, 0) ?? 0;
  const phraseCount = c.intents.reduce((n, intent) => n + intent.phrases.length, 0) + c.profile.custom.filter((f) => f.label.trim() && f.value.trim()).length * 3 + rolePhraseCount + (c.intelligence === 'basic' ? 0 : 4);
  if (phraseCount > MAX_SPINE_COMMAND_PHRASES) err('Commands', `The Spine speech model supports up to ${MAX_SPINE_COMMAND_PHRASES} configured phrases; this assistant has ${phraseCount}.`);
  if (!c.intents.some((intent) => intent.enabled) && !rolePack(c.role.id)?.commands.settingQueries.length) err('Commands', 'Enable at least one offline command so the Spine can start its speech recognizer.');
  for (const intent of c.intents) {
    for (const phrase of intent.phrases) {
      if (/[^a-zA-Z\s'’\-]/.test(phrase.replace(/spo2/gi, 'oxygen'))) {
        err(`Command “${intent.label}”`, 'Spine voice phrases must use English letters and spaces (the built-in “spo2” phrase is converted to “oxygen”).');
        break;
      }
    }
  }
  for (const field of c.profile.custom) {
    if (field.label && /[^a-zA-Z\s'’\-]/.test(field.label)) {
      err(`Profile field “${field.label}”`, 'For voice lookup on the Spine, custom field names must use English letters and spaces.');
    }
  }

  if (!SEMVER.test(c.packageVersion)) err('Package', 'Package version must look like 1.2.3.');
  if (!c.identity.voicePackId || !SEMVER.test(c.identity.voicePackVersion)) {
    err('Voice', 'Choose a complete developer voice pack before transferring Ale-X.');
  }

  if (c.role.id) {
    const selectedRole = rolePack(c.role.id);
    if (!selectedRole) err('Role', 'The selected role package is unavailable or invalid. Choose another role.');
    else if (c.role.version !== selectedRole.manifest.version) warn('Role', 'This role package has been updated. Save the current role selection to use the latest version.');
    if (!['disabled', 'minimal', 'balanced', 'active'].includes(c.role.proactivity)) err('Role', 'Choose a valid proactivity preference.');
    const fields = selectedRole?.onboarding.fields ?? [];
    const saved = c.role.settingsByRole[c.role.id] ?? {};
    for (const [key, value] of Object.entries(saved)) {
      const field = fields.find((item) => item.key === key);
      if (!field) err('Role', `The selected role no longer defines the saved field “${key}”.`);
      if (value.value.length > (field?.maxLength ?? 160)) err('Role', `The saved role field “${field?.label ?? key}” is too long.`);
    }
  }

  if (!c.profile.preferredName.trim()) {
    warn('Profile', 'No preferred name saved, so greetings will not use your name.');
  }
  const personal = PROFILE_KEYS.some((k) => c.profile[k].trim()) ||
    c.profile.custom.some((f) => f.value.trim());
  if (personal) {
    warn('Profile', 'Personal details are copied onto the device. Turn on ESP32 flash encryption before sharing the device.');
  }

  if (c.intelligence === 'connected') {
    if (c.connected.timeoutMs < 2000 || c.connected.timeoutMs > 30000) warn('Intelligence', 'Backend timeout should be between 2 and 30 seconds.');
  }

  const ids = new Set<string>();
  const seenPhrase = new Map<string, string>();
  for (const intent of c.intents) {
    const where = `Command “${intent.label}”`;
    if (ids.has(intent.id)) err(where, 'Duplicate command id.');
    ids.add(intent.id);
    if (!intent.enabled) continue;

    if (intent.phrases.length === 0) err(where, 'Add at least one example phrase.');
    if (intent.responses.length === 0) err(where, 'Add at least one response.');

    const all = [...intent.responses, ...(intent.unavailable ? [intent.unavailable] : [])];
    for (const r of all) {
      if (r.length > 160) err(where, 'Responses must be 160 characters or fewer.');
      for (const seg of parseTemplate(r)) {
        if (seg.type === 'var' && !VARIABLES[seg.name]) err(where, `Unknown placeholder {${seg.name}}.`);
      }
    }

    for (const r of intent.responses) {
      const used = parseTemplate(r).filter((s) => s.type === 'var').map((s) => (s as { name: string }).name);
      if (intent.locked && used.some((v) => v === 'heart_rate' || v === 'spo2')) {
        err(where, 'This feature has no validated algorithm, so its answer cannot contain readings.');
      }
      for (const v of used) {
        if (!(intent.requires ?? []).includes(v) && VARIABLES[v]?.kind !== 'enum' && v !== 'assistant_name') {
          warn(where, `{${v}} is used but not listed as required, so a missing value would use the generic fallback.`);
        }
      }
    }
    for (const v of intent.requires ?? []) {
      if (!VARIABLES[v]) err(where, `Unknown required value “${v}”.`);
    }

    if (intent.capability && !c.capabilities[intent.capability]) {
      warn(where, `The ${intent.capability} capability is off, so this command answers “not available”.`);
    }
    for (const p of intent.phrases) {
      const key = p.trim().toLowerCase();
      const other = seenPhrase.get(key);
      if (other && other !== intent.id) warn(where, `The phrase “${p}” is also used by another command.`);
      seenPhrase.set(key, intent.id);
    }
  }

  for (const rule of c.rules) {
    if (!rule.enabled) continue;
    const where = `Rule “${rule.name}”`;
    if (!Number.isFinite(rule.value)) err(where, 'Threshold must be a number.');
    if (rule.cooldownSec < 5) warn(where, 'A cooldown under 5 seconds can trigger repeatedly.');
    if (c.intelligence === 'basic') warn(where, 'Rules only run in Advanced or Connected mode.');
    if (rule.action === 'say') {
      for (const seg of parseTemplate(rule.param)) {
        if (seg.type === 'var' && !VARIABLES[seg.name]) err(where, `Unknown placeholder {${seg.name}}.`);
      }
    }
  }

  return issues;
}

/* ----------------------------------------------------------------------------
   Binary container ("ANTP")
   header(16): "ANTP" u16 version u16 flags u32 manifestLen u32 dataLen
   manifest JSON (padded to 4) | resource data | sha256 trailer (32)
---------------------------------------------------------------------------- */

const pad4 = (n: number) => (n + 3) & ~3;

export const toHex = (b: Uint8Array): string =>
  Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

export async function sha256Hex(data: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data as BufferSource);
  return toHex(new Uint8Array(digest));
}

export interface BuiltPackage {
  bytes: Uint8Array;
  manifest: PackageManifest;
  sha256: string;
  missing: PhraseSpec[];
  included: number;
  sharedVoice?:VoiceLibrary;
}

export async function buildPackage(
  config: AssistantConfig,
  clips: Map<string, VoiceClip>,
  now: Date = new Date(),
): Promise<BuiltPackage> {
  const unsafe = credentialIssues(config);
  if(config.neuralFrame!==undefined&&!validNeuralFrame(config.neuralFrame))throw Error('Invalid NeuralFrame preferences.');
  if (unsafe.length) throw new Error(unsafe.join(' '));
  const voicePrefix = `${config.identity.voicePackId}::`;
  const coreMissing = responseManifest.responses.filter((response) => response.required !== false && !clips.has(`${voicePrefix}${response.id}`));
  if (coreMissing.length) {
    throw new Error(`The selected voice pack did not load all shared responses: ${coreMissing.map((response) => response.file).join(', ')}.`);
  }
  const assistant = toDeviceAssistant(config);
  const intelligenceManifest = createIntelligenceManifest(config.intelligenceModeId);
  const need = requiredPhrases(assistant);

  const resources: ResourceEntry[] = [];
  const blobs: Uint8Array[] = [];
  const missing: PhraseSpec[] = [];
  let offset = 0;

  const sharedVoice = config.identity.voicePackId==='sophie' ? await buildVoiceLibrary(config.identity.voicePackId,config.identity.voicePackVersion,clips) : undefined;
  for (const phrase of (sharedVoice ? [] : need).slice().sort((a, b) => a.id.localeCompare(b.id))) {
    const clip = clips.get(voiceClipKey(config.identity.voicePackId, phrase.id));
    if (!clip) {
      missing.push(phrase);
      continue;
    }
    const format = clip.adpcm ? 'adpcm_ima_wav' as const : clip.mp3 ? 'mp3' as const : 'pcm_s16le' as const;
    const audio = new Uint8Array(clip.adpcm ?? clip.mp3 ?? clip.pcm);
    resources.push({
      id: phrase.id, kind: 'voice', voicePackId: config.identity.voicePackId, offset, size: audio.length,
      sha256: await sha256Hex(audio), rate: clip.mp3 ? responseManifest.sampleRate : clip.rate, channels: 1, bits: 16, format,
    });
    blobs.push(audio);
    offset += pad4(audio.length);
  }

  // Carry every response in the selected developer pack and no other pack.
  const packPrefix = `${config.identity.voicePackId}::`;
  const includedIds = new Set(resources.map((resource) => resource.id));
  for (const [clipKey, clip] of clips) {
    if(sharedVoice)break;
    if (!clipKey.startsWith(packPrefix)) continue;
    const id = clipKey.slice(packPrefix.length);
    if (includedIds.has(id)) continue;
    const format = clip.adpcm ? 'adpcm_ima_wav' as const : clip.mp3 ? 'mp3' as const : 'pcm_s16le' as const;
    const audio = new Uint8Array(clip.adpcm ?? clip.mp3 ?? clip.pcm);
    resources.push({ id, kind: 'voice', voicePackId: config.identity.voicePackId, offset, size: audio.length, sha256: await sha256Hex(audio), rate: clip.mp3 ? responseManifest.sampleRate : clip.rate, channels: 1, bits: 16, format });
    blobs.push(audio);
    includedIds.add(id);
    offset += pad4(audio.length);
  }

  const selectedRole = rolePack(config.role.id) ?? null;
  const assistantJsonBytes = new TextEncoder().encode(JSON.stringify(assistant));
  const voiceBytes = resources.reduce((sum, resource) => sum + pad4(resource.size), 0);
  const operationalPolicyBytes = new TextEncoder().encode(JSON.stringify(CORE_OPERATIONAL_POLICY)).byteLength;
  const syncContractBytes = new TextEncoder().encode(JSON.stringify(CONFIGURATION_SYNC_CONTRACT)).byteLength;
  const emergency = EMERGENCY_OPERATION_CONTRACT;
  const emergencyBytes = new TextEncoder().encode(JSON.stringify(emergency)).byteLength;
  const audit: PackageResourceAudit[] = [
    { id: 'assistant-configuration', destination: 'NeuralSpine', status: 'included', container: 'ANTP manifest', sizeBytes: assistantJsonBytes.byteLength, detail: 'Identity, wake phrase string, communication preferences, personality, owner profile, enabled offline commands, mode, role selection/settings, behavioural rules, proactivity and capability selections.' },
    { id: 'selected-role-offline-guidance', destination: 'NeuralSpine', status: selectedRole ? 'included' : 'missing', container: selectedRole ? 'ANTP manifest' : 'none', sizeBytes: selectedRole ? new TextEncoder().encode(JSON.stringify(assistant.role.offlineInstructions)).byteLength : 0, detail: selectedRole ? 'Compact focus, principles, boundaries and offline knowledge summary. Firmware must consume this field for it to affect replies.' : 'No role selected.' },
    { id: 'selected-voice-pack', destination: 'NeuralSpine', status: sharedVoice ? 'gated' : resources.length ? (missing.length ? 'partial' : 'included') : 'missing', container: sharedVoice ? 'ANTP manifest' : 'ANTP audio data', sizeBytes: sharedVoice ? sharedVoice.bytes.length : voiceBytes, detail: sharedVoice ? `Independent voice library ${sharedVoice.reference.id} v${sharedVoice.reference.version}, SHA-256 ${sharedVoice.sha256}. Install and verify once before activation. Personalized ANTP contains only its reference.` : `Selected pack ${config.identity.voicePackId || '(none)'} v${config.identity.voicePackVersion || '(none)'}; ${resources.length} response resources; ${missing.length} configured spoken phrases do not have a recording.` },
    { id: 'local-vin-policy', destination: 'NeuralSpine', status: 'included', container: 'ANTP manifest', sizeBytes: new TextEncoder().encode(JSON.stringify(DEFAULT_LOCAL_VIN_POLICY)).byteLength, detail: 'Versioned local operation weights and selected mode benchmark; reporting only, never an offline feature lock.' },
    { id: 'operational-policy', destination: 'NeuralSpine', status: 'included', container: 'ANTP manifest', sizeBytes: operationalPolicyBytes, detail: 'Versioned machine-readable storage, retrieval, processing, privacy, fallback, memory gates and acknowledged operation contracts; enforcement requires compatible future firmware and phone app.' },
    { id: 'configuration-sync-contract', destination: 'NeuralSpine', status: 'included', container: 'ANTP manifest', sizeBytes: syncContractBytes, detail: 'Versioned BLE retrieval schema, ownership proof, integrity/compatibility, resumable transfer and atomic apply requirements; current website install remains USB.' },
    { id: 'device-owner-association', destination: 'Smartphone app', status: 'missing', container: 'none', sizeBytes: 0, detail: 'The sync contract requires device ID and verified owner association, but current AssistantConfig and firmware handshake do not expose an owner-bound device identity.' },
    { id: 'selected-role-module', destination: 'Smartphone app', status: selectedRole ? 'planned' : 'missing', container: selectedRole ? 'app-provided resource' : 'none', sizeBytes: null, detail: 'Universal role library must be shipped or separately installed by the future smartphone app. ANTP carries selected role ID/version and compact offline guidance only.' },
    { id: 'offline-dictionary', destination: 'Smartphone app', status: 'missing', container: 'none', sizeBytes: null, detail: 'No validated dictionary dataset or lookup index exists in this project; must be supplied separately by the phone app.' },
    { id: 'vocabulary-and-grammar', destination: 'Smartphone app', status: 'missing', container: 'none', sizeBytes: null, detail: 'No validated vocabulary or grammar resource exists in this project.' },
    { id: 'general-everyday-practical-knowledge', destination: 'Smartphone app', status: 'missing', container: 'none', sizeBytes: null, detail: 'No validated universal knowledge dataset exists in this project; role knowledge metadata is not a dataset.' },
    { id: 'role-intelligence-library', destination: 'Smartphone app', status: selectedRole ? 'planned' : 'missing', container: selectedRole ? 'app-provided resource' : 'none', sizeBytes: null, detail: 'Universal role library is not personalized into ANTP; the selected role identifier is included in the config.' },
    { id: 'mathematical-processing', destination: 'Smartphone app', status: 'missing', container: 'none', sizeBytes: null, detail: 'No separate validated phone mathematical engine is present; only bounded Spine calculations are implemented.' },
    { id: 'extended-memory-engine', destination: 'Smartphone app', status: 'missing', container: 'none', sizeBytes: null, detail: 'No phone memory engine/database exists in this repository. Memory stays inactive until verified pairing, config validation and local initialization.' },
    { id: 'routine-engine', destination: 'Smartphone app', status: 'missing', container: 'none', sizeBytes: null, detail: 'No executable routine scheduler exists; routine templates or profile text are configuration only.' },
    { id: 'speech-processing', destination: 'Smartphone app', status: 'missing', container: 'none', sizeBytes: null, detail: 'No validated phone speech processing engine is present; NeuralSpine prerecorded voice playback remains separately packaged.' },
    { id: 'device-control-engine', destination: 'Smartphone app', status: 'missing', container: 'none', sizeBytes: null, detail: 'Device Control preferences are included but do not grant authorization. No phone-side execution engine is included.' },
    { id: 'local-vin-accounting-engine', destination: 'Smartphone app', status: 'missing', container: 'none', sizeBytes: null, detail: 'Local policy weights are in ANTP; no phone runtime accounting engine exists. Cloud Vin accounting remains Malvin-backend authoritative.' },
    { id: 'owner-daily-routine', destination: 'NeuralSpine', status: config.profile.routines.trim() ? 'included' : 'missing', container: config.profile.routines.trim() ? 'ANTP manifest' : 'none', sizeBytes: config.profile.routines.trim() ? new TextEncoder().encode(config.profile.routines).byteLength : 0, detail: config.profile.routines.trim() ? 'Saved as profile context for lookup; this is not a scheduler or active reminder.' : 'No routine text configured.' },
    { id: 'structured-routine-engine', destination: 'Smartphone app', status: 'missing', container: 'none', sizeBytes: null, detail: 'Smartphone routine execution is not implemented in this repository.' },
    { id: 'emergency-operational-policy', destination: 'NeuralSpine', status: 'included', container: 'ANTP manifest', sizeBytes: emergencyBytes, detail: 'Version 2 universal SOS policy: logical primary/secondary destinations, authenticated idempotent requests, readiness/status states, 2-second hold, 5-second cancel and Vin/cloud independence. No personalized contact assignment or identifier is included.' },
    { id: 'smartphone-emergency-services', destination: 'Smartphone app', status: 'planned', container: 'app-provided resource', sizeBytes: null, detail: 'Future app work: resolve logical destinations from its native contact list, verify usable numbers and OS permissions, execute telephone/SMS/location operations, and return truthful acknowledged status. No Studio or backend provisioning.' },
    { id: 'conversation-memory', destination: 'Smartphone app', status: 'gated', container: 'none', sizeBytes: 0, detail: 'No conversation memory is included. Activation requires successful install, verified authorized smartphone, configuration validation and local memory initialization; no history is created in Malvin Studio.' },
    { id: 'analytics-activity-records', destination: 'Malvin backend', status: 'planned', container: 'none', sizeBytes: null, detail: 'Analytics consent/configuration exists; operational analytics event infrastructure is not part of this package or currently available as a personal-memory store.' },
    { id: 'cloud-credentials', destination: 'None', status: 'excluded', container: 'none', sizeBytes: 0, detail: 'No API keys, passwords, Firebase tokens, Supabase keys, service-role credentials or cloud endpoint configuration are included.' },
  ];

  audit.push({
    id: 'ale-x-intelligence-manifest', destination: 'NeuralSpine', status: 'included', container: 'ANTP manifest',
    sizeBytes: new TextEncoder().encode(JSON.stringify(intelligenceManifest)).byteLength,
    detail: 'Compact AIM v1 references existing identity/configuration and phone-owned resources. Runtime activation and authenticated phone retrieval require compatible future implementations.',
  });
  const manifest: PackageManifest = {
    format: 'anthony-package',
    formatVersion: 1,
    packageVersion: config.packageVersion,
    createdAt: now.toISOString(),
    assistantId: config.id,
    aleXIdentity: {
      aleXId: config.id,
      ownerAccount: { id: config.ownership.ownerAccountId, environment: config.ownership.ownerAccountType, associationStatus: config.ownership.ownerAssociationStatus },
      neuralSpine: { deviceId: config.ownership.deviceId, associationStatus: config.ownership.deviceAssociationStatus },
      smartphoneAuthorizationStatus: config.ownership.smartphoneAuthorizationStatus,
      configurationVersion: config.ownership.configurationVersion,
      packageSchemaVersion: config.ownership.packageSchemaVersion,
      createdAt: config.ownership.createdAt,
      lastConfigurationUpdateAt: config.ownership.lastConfigurationUpdateAt,
      installationStatus: config.ownership.installationStatus,
      installedAt: config.ownership.installedAt,
      lifecycleStatus: config.ownership.lifecycleStatus,
    },
    requires: {
      protocol: PROTOCOL_VERSION,
      minFirmware: MIN_FIRMWARE,
      hardware: [HARDWARE_ID],
      capabilities: assistant.capabilities,
    },
    optional: { audioOut: resources.length > 0 || !!sharedVoice },
    voiceManifest: {
      version: responseManifest.version,
      ...(sharedVoice?{external:sharedVoice.reference}:{}),
      responses: resources.map(({ id, format }) => ({ id, file: `${id}.${format === 'mp3' ? 'mp3' : format === 'adpcm_ima_wav' ? 'wav' : 'pcm'}`, format })),
    },
    assistant,
    extensions: {
      ...(config.neuralFrame?{neuralFrame:config.neuralFrame}:{}),
      configurationVersion: 2,
      intelligenceManifest,
      vinPolicyVersion: config.vinPolicyVersion || VIN_POLICY_VERSION,
      vinAccounting: { policyVersion: config.vinPolicyVersion || VIN_POLICY_VERSION, modeId: config.intelligenceModeId, localBenchmarkVins: modeDefinition(config.intelligenceModeId).localBenchmark, localEnforcement: 'report_only', localOperationVins: DEFAULT_LOCAL_VIN_POLICY, cloudAllowanceIncluded: false },
      deviceControl: config.deviceControl,
      requiredVoiceResponseIds: responseManifest.responses.filter((response) => response.required !== false).map((response) => response.id),
      privacy: { analyticsConsent: config.analyticsConsent.status },
      memoryActivation: { conversationMemoryIncluded: false, state: 'inactive_until_all_gates', requiredGates: ['configuration_transfer_confirmed', 'verified_authorized_smartphone', 'configuration_validated', 'local_memory_initialized'] },
      operationalPolicy: CORE_OPERATIONAL_POLICY,
      configurationSync: CONFIGURATION_SYNC_CONTRACT,
      emergency,
    },
    resources,
    resourceAudit: audit,
  };

  const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest));
  const dataLen = offset;
  const manifestPadded = pad4(manifestBytes.length);
  const total = HEADER + manifestPadded + dataLen + TRAILER;

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  out.set(MAGIC, 0);
  view.setUint16(4, 1, true);
  view.setUint16(6, 0, true);
  view.setUint32(8, manifestBytes.length, true);
  view.setUint32(12, dataLen, true);
  out.set(manifestBytes, HEADER);

  const dataStart = HEADER + manifestPadded;
  blobs.forEach((blob, i) => out.set(blob, dataStart + resources[i].offset));

  const body = out.subarray(0, total - TRAILER);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', body as BufferSource));
  out.set(digest, total - TRAILER);

  const validated = await validatePackageBytes(out);
  if (!validated.ok) throw new Error(`Generated Ale-X package failed self-verification: ${validated.errors.join(' ')}`);
  return { bytes: out, manifest, sha256: toHex(digest), missing, included: resources.length, sharedVoice };
}

export interface PackageCheck {
  ok: boolean;
  errors: string[];
  manifest?: PackageManifest;
  sha256?: string;
}

function extensionsEmergencyValid(value: EmergencyOperationalContract | undefined): boolean {
  if (!value || typeof value !== 'object') return false;
  const contract = value;
  const serialized = JSON.stringify(contract);
  if (/contactId|phoneNumber|relationship|contactName|contactPriority|contactPermissions|routingId/i.test(serialized)) return false;
  return contract.schemaVersion === 2 && contract.enabled === true && contract.vinExempt === true &&
    contract.modeIndependent.supportedModes.join(',') === 'basic,spindle_0_2,spindle_0_3' &&
    contract.modeIndependent.extendedIntelligenceRequired === false && contract.modeIndependent.subscriptionRequired === false &&
    contract.modeIndependent.localVinsRequired === false && contract.modeIndependent.cloudVinsRequired === false &&
    contract.connectivityPolicy.cloudIntelligenceRequired === false && contract.connectivityPolicy.noCloudFallback === true &&
    contract.connectivityPolicy.smartphoneRequiredForExternalContact === true &&
    contract.executionDestination === 'Smartphone app' &&
    contract.logicalDestinations.join(',') === 'primary,secondary,all_assigned_contacts' &&
    contract.operationEnvelope.idempotency === 'request_id' && contract.operationEnvelope.duplicateRequestsRepeatOperation === false &&
    contract.operationEnvelope.acknowledgeBeforeSuccess === true &&
    contract.operationEnvelope.requestRequired.includes('authorizedSessionContext') &&
    contract.operationEnvelope.requestRequired.includes('logicalDestination') &&
    contract.safeguards.physicalSosHoldMilliseconds === 2000 && contract.safeguards.cancellationWindowMilliseconds === 5000 &&
    contract.safeguards.noBiometricOrRadarAutoActivation === true &&
    contract.safeguards.noSuccessClaimBeforeServiceAcknowledgement === true &&
    contract.safeguards.manualConfirmationRequired === true && contract.safeguards.verbalSosConfirmationRequired === true &&
    contract.safeguards.callConnectedRequiresVerifiableState === true &&
    contract.safeguards.smsDeliveredRequiresDeliveryReceipt === true &&
    contract.safeguards.diagnosticsExposeContactDetails === false &&
    contract.safeguards.requiresAuthorizedSmartphoneSession === true &&
    contract.operationStatuses.smsDeliveredRequires === 'delivery_receipt' &&
    contract.readinessStates.includes('smartphone_disconnected') && contract.readinessStates.includes('smartphone_connected_unauthorized') &&
    contract.readinessStates.includes('no_contact_assigned') && contract.readinessStates.includes('assigned_contact_unavailable') &&
    contract.statusValues.includes('call_initiated') && contract.statusValues.includes('sms_submitted') &&
    contract.statusValues.includes('sms_sent') && contract.statusValues.includes('sms_delivered') &&
    contract.phraseRecognitionGuaranteed === false && contract.localFallback.neverRedirectToCloud === true &&
    JSON.stringify(contract.operationTypes) === JSON.stringify(['manual_assistance', 'verbal_sos', 'physical_sos', 'call_primary_contact', 'call_secondary_contact', 'send_emergency_sms', 'share_authorized_location', 'get_emergency_readiness', 'cancel_emergency_operation', 'report_emergency_status']);
}

/** What the device must also do: re-check everything before committing. */
export async function validatePackageBytes(bytes: Uint8Array): Promise<PackageCheck> {
  const errors: string[] = [];
  const fail = (m: string): PackageCheck => ({ ok: false, errors: [...errors, m] });

  if (bytes.length < HEADER + TRAILER) return fail('File is too small to be an assistant package.');
  for (let i = 0; i < 4; i++) if (bytes[i] !== MAGIC[i]) return fail('Not an Anthony package (bad magic).');

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint16(4, true) !== 1) return fail('Unsupported package format version.');
  const manifestLen = view.getUint32(8, true);
  const dataLen = view.getUint32(12, true);
  const expected = HEADER + pad4(manifestLen) + dataLen + TRAILER;
  if (expected !== bytes.length) return fail('Package length does not match its header.');

  const body = bytes.subarray(0, bytes.length - TRAILER);
  const trailer = bytes.subarray(bytes.length - TRAILER);
  const actual = await sha256Hex(body);
  if (actual !== toHex(trailer)) return fail('Package checksum mismatch (corrupted or incomplete).');

  let manifest: PackageManifest;
  try {
    manifest = JSON.parse(new TextDecoder().decode(bytes.subarray(HEADER, HEADER + manifestLen)));
  } catch {
    return fail('Package manifest is not valid JSON.');
  }
  if (manifest.format !== 'anthony-package' || manifest.formatVersion !== 1) return fail('Unrecognised package manifest.');
  if (!manifest.assistant || !Array.isArray(manifest.resources) || !manifest.requires) return fail('Package manifest is incomplete.');
  const ownerIdentity = manifest.aleXIdentity;
  if (!ownerIdentity || !ownerIdentity.ownerAccount || !ownerIdentity.neuralSpine || ownerIdentity.aleXId !== manifest.assistantId || !/^[0-9a-f-]{36}$/i.test(ownerIdentity.aleXId) || !/^dev-[0-9a-f-]{36}$/i.test(ownerIdentity.ownerAccount.id) || ownerIdentity.ownerAccount.environment !== 'development' || ownerIdentity.ownerAccount.associationStatus !== 'development_unverified' || !Number.isSafeInteger(ownerIdentity.configurationVersion) || ownerIdentity.configurationVersion < 1 || ownerIdentity.packageSchemaVersion !== 1 || !Number.isFinite(Date.parse(ownerIdentity.createdAt)) || !Number.isFinite(Date.parse(ownerIdentity.lastConfigurationUpdateAt))) return fail('Package Ale-X identity or development ownership association is invalid.');
  if (ownerIdentity.neuralSpine.deviceId !== null && (!/^[0-9a-f-]{36}$/i.test(ownerIdentity.neuralSpine.deviceId) || ownerIdentity.neuralSpine.associationStatus !== 'associated')) return fail('Package contains an invalid NeuralSpine device association.');
  if (ownerIdentity.smartphoneAuthorizationStatus !== 'not_authorized' || !['not_installed', 'installed', 'unknown'].includes(ownerIdentity.installationStatus) || (ownerIdentity.installationStatus === 'installed' && !ownerIdentity.installedAt) || !['created_not_installed', 'awaiting_device_association', 'installed_on_neuralspine', 'awaiting_smartphone_verification', 'associated_authorized_smartphone', 'ownership_revoked', 'ownership_transferred'].includes(ownerIdentity.lifecycleStatus)) return fail('Package installation or smartphone authorization lifecycle status is invalid.');
  if (manifest.assistant.connected !== null) return fail('Device packages cannot contain cloud endpoints, tokens, or provider credentials.');
  if (CREDENTIAL_VALUE.test(JSON.stringify(manifest))) return fail('Package contains credential-shaped material.');
  const extensions = manifest.extensions;
  if(extensions?.neuralFrame!==undefined&&!validNeuralFrame(extensions.neuralFrame))return fail('Invalid NeuralFrame preferences.');
  if (extensions?.intelligenceManifest !== undefined
    && !validIntelligenceManifest(extensions.intelligenceManifest, manifest.assistant?.intelligenceModeId)) {
    return fail('Package AIM is invalid, unsupported or inconsistent with the selected mode.');
  }
  if (!extensions || extensions.configurationVersion !== 2 || !extensions.vinAccounting || extensions.vinAccounting.localEnforcement !== 'report_only' || extensions.vinAccounting.cloudAllowanceIncluded !== false) return fail('Package is missing the safe local Vin policy contract.');
  const memoryGates = ['configuration_transfer_confirmed', 'verified_authorized_smartphone', 'configuration_validated', 'local_memory_initialized'];
  if (!extensions.memoryActivation || extensions.memoryActivation.conversationMemoryIncluded !== false || JSON.stringify(extensions.memoryActivation.requiredGates) !== JSON.stringify(memoryGates)) return fail('Package is missing the inactive conversation-memory gate contract.');
  if (!Array.isArray(manifest.resourceAudit) || 'smartphoneBundle' in manifest) return fail('Package must contain a resource audit and must not require a personalised smartphone sidecar.');
  if (!extensions.operationalPolicy || extensions.operationalPolicy.version !== 2 || extensions.operationalPolicy.memory.destination !== 'Smartphone app' || extensions.operationalPolicy.memory.conversationHistoryOnNeuralSpine !== false || extensions.operationalPolicy.operations.length !== 11 || extensions.operationalPolicy.modeRouting.length !== 3 || extensions.operationalPolicy.modeRouting.some((mode) => mode.modeId === 'basic' && (mode.allowSmartphoneOffline || mode.allowMalvinCloud)) || extensions.operationalPolicy.modeRouting.some((mode) => mode.modeId === 'spindle_0_2' && mode.allowMalvinCloud) || extensions.operationalPolicy.smartphoneResources.length !== 13 || extensions.operationalPolicy.smartphoneResources.some((resource) => resource.provider !== 'Smartphone app' || resource.schemaVersion !== 1 || !SEMVER.test(resource.minimumAppVersion) || resource.integrity !== 'sha256_required') || JSON.stringify(extensions.operationalPolicy.modeIndependentSmartphoneServices.availableModes) !== JSON.stringify(['basic', 'spindle_0_2', 'spindle_0_3']) || extensions.operationalPolicy.modeIndependentSmartphoneServices.extendedIntelligenceRequired || extensions.operationalPolicy.modeIndependentSmartphoneServices.subscriptionRequired || extensions.operationalPolicy.modeIndependentSmartphoneServices.vinsRequired || !extensions.configurationSync || extensions.configurationSync.version !== 2 || extensions.configurationSync.bondingAloneProvesOwnership !== false || !extensions.configurationSync.encryptedAuthenticatedChannelRequired || extensions.configurationSync.configurationFields.includes('emergencyRoutingConfiguration') || !extensions.configurationSync.configurationFields.includes('emergencyOperationalPolicy')) return fail('Package operational policy or configuration synchronization contract is missing or invalid.');
  if (!extensions.configurationSync.identityLifecycle || !extensions.configurationSync.ownershipChange || !extensions.configurationSync.emergencyAssignments || !extensions.configurationSync.identityLifecycle.aleXIdImmutableAcrossPreferenceUpdates || extensions.configurationSync.identityLifecycle.developmentIdentitiesAreProductionVerified !== false || !extensions.configurationSync.identityLifecycle.configurationOwnershipSeparateFromDeviceAssociation || !extensions.configurationSync.identityLifecycle.deviceAssociationSeparateFromSmartphoneAuthorization || extensions.configurationSync.identityLifecycle.supportedLifecycleStates.length !== 7 || !extensions.configurationSync.ownershipChange.neverExposePreviousOwnerMemory || !extensions.configurationSync.ownershipChange.revokePreviousSmartphoneAuthorization || !extensions.configurationSync.ownershipChange.requireExplicitTransferApproval || extensions.configurationSync.emergencyAssignments.assignmentsIncludedInAntp || extensions.configurationSync.emergencyAssignments.personalizedAssignmentsIncludedInAntp || extensions.configurationSync.emergencyAssignments.serverStorageRequired || extensions.configurationSync.emergencyAssignments.diagnosticsExposeAssignments) return fail('Package identity ownership or emergency privacy synchronization requirements are invalid.');
  if (!extensionsEmergencyValid(extensions.emergency)) return fail('Package emergency routing contract is missing or unsafe.');
  if (new Set(manifest.resourceAudit.map((item) => item.id)).size !== manifest.resourceAudit.length || manifest.resourceAudit.some((item) => !['NeuralSpine', 'Smartphone app', 'Malvin backend', 'None'].includes(item.destination) || !['included', 'partial', 'missing', 'planned', 'gated', 'excluded'].includes(item.status) || (item.sizeBytes !== null && (!Number.isSafeInteger(item.sizeBytes) || item.sizeBytes < 0)))) return fail('Package resource audit contains invalid entries.');
  const expectedRequiredVoiceIds = responseManifest.responses.filter((response) => response.required !== false).map((response) => response.id).sort();
  if (!Array.isArray(extensions.requiredVoiceResponseIds) || JSON.stringify([...extensions.requiredVoiceResponseIds].sort()) !== JSON.stringify(expectedRequiredVoiceIds)) return fail('Package required voice response identifiers differ from the shared manifest.');
  if (!manifest.voiceManifest || manifest.voiceManifest.version !== responseManifest.version || !manifest.assistant.voice.packId || !manifest.assistant.voice.packVersion) return fail('Package voice manifest is missing or incompatible.');
  const responseEntries = new Map(manifest.voiceManifest.responses.map((response) => [response.id, response]));
  if (responseEntries.size !== manifest.voiceManifest.responses.length || responseEntries.size !== manifest.resources.length) return fail('Voice response manifest contains duplicates or does not match the selected pack.');
  const resourceIds = new Set<string>();
  for (const r of manifest.resources) {
    if (resourceIds.has(r.id)) return fail(`Duplicate voice response id ${r.id}.`);
    resourceIds.add(r.id);
    if (r.format !== 'mp3' && r.format !== 'pcm_s16le' && r.format !== 'adpcm_ima_wav') return fail(`Unsupported voice format for ${r.id}.`);
    if (!r.size || r.channels !== 1 || r.bits !== 16 || (r.format === 'mp3' ? r.rate !== responseManifest.sampleRate : r.rate !== VOICE_RATE)) return fail(`Incompatible sample format for ${r.id}.`);
    if (r.voicePackId !== manifest.assistant.voice.packId || responseEntries.get(r.id)?.format !== r.format) return fail(`Voice resource ${r.id} does not match the selected pack manifest.`);
  }
  if(manifest.voiceManifest.external){
    const v=manifest.voiceManifest.external;
    if(!validVoiceReference(v)||v.id!==manifest.assistant.voice.packId||v.version!==manifest.assistant.voice.packVersion||manifest.resources.length) return fail('Invalid external voice reference.');
  }else if (responseManifest.responses.some((response) => response.required !== false && !resourceIds.has(response.id))) return fail('Package omits responses required by the shared voice manifest.');

  const dataStart = HEADER + pad4(manifestLen);
  for (const r of manifest.resources) {
    if (r.offset < 0 || r.size < 0 || r.offset + r.size > dataLen) return fail(`Resource ${r.id} is outside the data area.`);
    const h = await sha256Hex(bytes.subarray(dataStart + r.offset, dataStart + r.offset + r.size));
    if (h !== r.sha256) return fail(`Resource ${r.id} is corrupted.`);
  }

  return { ok: true, errors, manifest, sha256: actual };
}

/* ----------------------------------------------------------------------------
   Compatibility (runs on the website before sending, and again on the device)
---------------------------------------------------------------------------- */

export function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

export interface Compatibility {
  ok: boolean;
  blockers: string[];
  warnings: string[];
}

export function checkCompatibility(
  manifest: PackageManifest,
  info: DeviceInfo,
  sizeBytes: number,
  packageSha?: string,
): Compatibility {
  const blockers: string[] = [];
  const warnings: string[] = [];
  if(manifest.voiceManifest.external&&!info.audio.codecs?.includes('shared_voice_v1'))
    blockers.push('Firmware support for independent voice storage is required.');

  if (info.proto !== manifest.requires.protocol) {
    blockers.push(`The device speaks protocol ${info.proto}, but this package needs ${manifest.requires.protocol}.`);
  }
  if (manifest.requires.hardware.length && !manifest.requires.hardware.includes(info.hw)) {
    blockers.push(`This package is built for ${manifest.requires.hardware.join(', ')}, not “${info.hw}”.`);
  }
  if (compareSemver(info.fw, manifest.requires.minFirmware) < 0) {
    blockers.push(`Firmware ${info.fw} is older than the required ${manifest.requires.minFirmware}.`);
  }
  const missing = manifest.requires.capabilities.filter((c) => !info.caps.includes(c));
  if (missing.length) {
    blockers.push(`The device does not support: ${missing.join(', ')}. Turn those off in Hardware.`);
  }
  if (sizeBytes > info.storage.max) {
    blockers.push(`The package (${sizeBytes} bytes) is larger than the device allows (${info.storage.max} bytes).`);
  } else if (sizeBytes > info.storage.free) {
    blockers.push(`Not enough free space on the device (${info.storage.free} bytes free, ${sizeBytes} needed).`);
  }

  if (manifest.resources.length > 0 && !info.audio.out) {
    warnings.push('No speaker detected. The voice clips are stored but will not play until audio hardware is installed.');
  }
  if (manifest.resources.some((r) => r.format === 'mp3') && !info.audio.codecs?.includes('mp3')) {
    blockers.push('This firmware does not report software MP3 playback support, so the selected voice pack cannot be installed.');
  }
  if (manifest.resources.some((r) => r.format === 'adpcm_ima_wav') && !info.audio.codecs?.includes('adpcm_ima_wav')) {
    blockers.push('This firmware does not report IMA ADPCM WAV playback support.');
  }
  if (info.installed) {
    if (packageSha && info.installed.sha256 === packageSha) warnings.push('This exact package is already installed.');
    else if (compareSemver(info.installed.packageVersion, manifest.packageVersion) > 0) {
      warnings.push(`Installed version ${info.installed.packageVersion} is newer than ${manifest.packageVersion}.`);
    }
  }

  return { ok: blockers.length === 0, blockers, warnings };
}
