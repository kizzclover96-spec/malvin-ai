import { validIntelligenceManifest } from '../../../supabase/functions/_shared/intelligence-manifest.ts';
import { validNeuralFrame, type NeuralFramePreferences } from '../../../supabase/functions/_shared/neuralframe.ts';

/** Derived configurationSync v2 payload, not a new AIM or ANTP version. No audio/package body. */
export const MAX_PROJECTION_BYTES = 65536;
export const ASSISTANT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CAPABILITIES = ['biometric', 'haptics', 'radar', 'led', 'navigation', 'emergency'];
export const COMMAND_FIELDS = ['id', 'label', 'enabled', 'phrases', 'requires', 'action', 'capability'] as const;
export const RULE_FIELDS = ['id', 'name', 'enabled', 'sensor', 'op', 'value', 'action', 'cooldownSec'] as const;
export const PROJECTION_PATHS = [
  'packageVersion', 'assistantId',
  'aleXIdentity/aleXId', 'aleXIdentity/ownerAccount/id', 'aleXIdentity/ownerAccount/environment',
  'aleXIdentity/neuralSpine/deviceId', 'aleXIdentity/configurationVersion', 'aleXIdentity/packageSchemaVersion',
  'aleXIdentity/createdAt', 'aleXIdentity/lastConfigurationUpdateAt',
  'assistant/name', 'assistant/wakeWord', 'assistant/personality', 'assistant/style', 'assistant/speed', 'assistant/language',
  'assistant/voice', 'assistant/role/id', 'assistant/role/version', 'assistant/role/proactivity',
  'assistant/role/enabledTriggers', 'assistant/role/offlineInstructions', 'assistant/intelligenceModeId',
  'assistant/intelligenceModeVersion', 'assistant/capabilities', 'voiceManifest',
  'extensions/configurationVersion', 'extensions/intelligenceManifest', 'extensions/memoryActivation',
  'extensions/configurationSync/version', 'extensions/operationalPolicy/version', 'extensions/operationalPolicy/smartphoneResources',
  'extensions/neuralFrame',
] as const;
type Obj = Record<string, unknown>;
function need(ok: unknown): asserts ok { if (!ok) throw Error('AIM_PROJECTION_INVALID'); }
function obj(v: unknown): Obj { need(v !== null && typeof v === 'object' && !Array.isArray(v)); return v as Obj; }
function keys(v: unknown, required: readonly string[], optional: readonly string[] = []) {
  const o = obj(v); need(required.every(k => Object.hasOwn(o, k)) && Object.keys(o).every(k => [...required, ...optional].includes(k))); return o;
}
function str(v: unknown, max = 256): string { need(typeof v === 'string' && v.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v)); return v; }
function num(v: unknown, low: number, high: number): number { need(typeof v === 'number' && Number.isFinite(v) && v >= low && v <= high); return v; }
function integer(v: unknown, low = 1, high = Number.MAX_SAFE_INTEGER): number { need(Number.isSafeInteger(num(v, low, high))); return v as number; }
function list(v: unknown, max: number): unknown[] { need(Array.isArray(v) && v.length <= max); return v; }
function one(v: unknown, values: readonly unknown[]) { need(values.includes(v)); }
function token(v: unknown) { need(/^[A-Za-z0-9_.:-]{1,100}$/.test(str(v, 100))); }
function semver(v: unknown) { need(/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(str(v, 30))); }
function copyPath(source: Obj, target: Obj, path: string) {
  const parts = path.split('/'); let read: unknown = source, write = target;
  for (const [i, part] of parts.entries()) {
    read = obj(read)[part]; need(read !== undefined);
    if (i === parts.length - 1) write[part] = structuredClone(read);
    else { write[part] ??= {}; write = obj(write[part]); }
  }
}
function privacy(value: unknown, depth = 0) {
  need(depth < 16);
  if (typeof value === 'string') {
    // Defense in depth for the small retained text fields; owner/profile/response bodies are absent.
    need(!/(?:-----BEGIN [^-]*PRIVATE KEY|AIza[\w-]{25,}|(?:sk|pk)-[\w-]{24,}|Bearer\s+[\w.~+-]{24,}|eyJ[\w-]{12,}\.[\w-]{12,}\.[\w-]{8,}|(?:password|passphrase|api[ _-]*key|secret|access[ _-]*token)\s*[:=]\s*\S|\+\d[\d ()-]{8,}\d)/i.test(value));
  } else if (Array.isArray(value)) value.forEach(v => privacy(v, depth + 1));
  else if (value !== null && typeof value === 'object') for (const [key, child] of Object.entries(value)) {
    need(!/^(?:password|passphrase|apiKey|secret|accessToken|refreshToken|privateKey|credentials|contacts|emergencyContacts|conversationHistory|chatHistory|mss|totp|captcha)$/i.test(key));
    privacy(child, depth + 1);
  }
}

/** Use only after the installed ANTP has passed its existing native/package validation. */
export function projectInstalledManifest(input: unknown): PhoneConfiguration {
  const m = obj(input); need(m.format === 'anthony-package' && m.formatVersion === 1);
  if (!m.extensions || obj(m.extensions).intelligenceManifest === undefined) throw Error('AIM_LEGACY_UNAVAILABLE');
  const p: Obj = {schema: 'malvin.ale-x-phone-configuration', schemaVersion: 1};
  for (const path of PROJECTION_PATHS) {
    if(path==='extensions/neuralFrame'&&!Object.hasOwn(obj(m.extensions),'neuralFrame'))continue;
    copyPath(m, p, path);
  }
  if(obj(p.voiceManifest).external)delete obj(p.voiceManifest).external; // Device verifies the library pin. Phone receives identity/preferences only.
  const a = obj(m.assistant), target = obj(p.assistant);
  // Profile-derived commands contain saved owner values in their responses; never synchronize them.
  target.intents = list(a.intents, 512).filter(v => obj(v).group !== 'profile').map(v => {
    const i = obj(v), clean: Obj = {};
    for (const key of COMMAND_FIELDS) if (Object.hasOwn(i, key)) clean[key] = structuredClone(i[key]);
    return clean; // No response text, unavailable text, owner settings or cached conversation.
  });
  target.rules = list(a.rules, 64).map(v => {
    const r = obj(v), clean: Obj = {};
    for (const key of RULE_FIELDS) clean[key] = structuredClone(r[key]);
    if (r.action !== 'say') clean.param = structuredClone(r.param); // Spoken personal text stays on Spine.
    return clean;
  });
  return validatePhoneConfiguration(p);
}

export function validatePhoneConfiguration(input: unknown): PhoneConfiguration {
  const p = keys(input, ['schema', 'schemaVersion', 'packageVersion', 'assistantId', 'aleXIdentity', 'assistant', 'voiceManifest', 'extensions']);
  need(p.schema === 'malvin.ale-x-phone-configuration' && p.schemaVersion === 1); semver(p.packageVersion);
  need(ASSISTANT_ID.test(str(p.assistantId, 36)));
  const id = keys(p.aleXIdentity, ['aleXId', 'ownerAccount', 'neuralSpine', 'configurationVersion', 'packageSchemaVersion', 'createdAt', 'lastConfigurationUpdateAt']);
  need(id.aleXId === p.assistantId && id.packageSchemaVersion === 1); integer(id.configurationVersion);
  const owner = keys(id.ownerAccount, ['id', 'environment']); str(owner.id, 128); need(str(owner.id).length > 0); one(owner.environment, ['development', 'production']);
  const device = keys(id.neuralSpine, ['deviceId']); if (device.deviceId !== null) token(device.deviceId);
  for (const date of [id.createdAt, id.lastConfigurationUpdateAt]) need(Number.isFinite(Date.parse(str(date, 40))));
  const a = keys(p.assistant, ['name', 'wakeWord', 'personality', 'style', 'speed', 'language', 'voice', 'role', 'intelligenceModeId', 'intelligenceModeVersion', 'capabilities', 'intents', 'rules']);
  need(str(a.name, 80).trim().length > 0); str(a.wakeWord, 80); str(a.language, 80); num(a.speed, .75, 1.5);
  one(a.personality, ['calm', 'friendly', 'professional', 'playful', 'direct']); one(a.style, ['concise', 'balanced', 'detailed']);
  one(a.intelligenceModeId, ['basic', 'spindle_0_2', 'spindle_0_3']); semver(a.intelligenceModeVersion);
  const voice = keys(a.voice, ['gender', 'type', 'packId', 'packVersion']); token(voice.packId); semver(voice.packVersion);
  one(voice.gender, ['feminine', 'masculine', 'neutral']); one(voice.type, ['calm', 'bright', 'deep', 'warm', 'crisp']);
  const role = keys(a.role, ['id', 'version', 'proactivity', 'enabledTriggers', 'offlineInstructions']);
  if (role.id !== '') { token(role.id); semver(role.version); } else need(role.version === '');
  one(role.proactivity, ['disabled', 'minimal', 'balanced', 'active']); list(role.enabledTriggers, 64).forEach(token);
  if (role.offlineInstructions !== null) {
    const d = keys(role.offlineInstructions, ['focus', 'principles', 'boundaries', 'knowledgeSummary']);
    str(d.focus, 2048); str(d.knowledgeSummary, 8192); for (const k of ['principles', 'boundaries']) list(d[k], 32).forEach(v => str(v, 1024));
  }
  const capabilities = list(a.capabilities, 6); capabilities.forEach(v => one(v, CAPABILITIES)); need(new Set(capabilities).size === capabilities.length);
  let phrases = 0; const commandIds = new Set<string>();
  for (const value of list(a.intents, 256)) {
    const c = keys(value, ['id', 'label', 'enabled', 'phrases'], ['requires', 'action', 'capability']); token(c.id); need(!commandIds.has(c.id as string)); commandIds.add(c.id as string);
    str(c.label, 160); need(typeof c.enabled === 'boolean'); const lines = list(c.phrases, 32); phrases += lines.length; lines.forEach(v => str(v, 256));
    if (c.requires !== undefined) list(c.requires, 32).forEach(token);
    if (c.capability !== undefined) one(c.capability, CAPABILITIES);
    if (c.action !== undefined) { const action = keys(c.action, ['type'], ['value']); one(action.type, ['haptics', 'led', 'status', 'sensors']); if (action.value !== undefined) one(action.value, ['on', 'off']); }
  }
  need(phrases <= 200);
  const ruleIds = new Set<string>();
  for (const value of list(a.rules, 64)) {
    const r = keys(value, ['id', 'name', 'enabled', 'sensor', 'op', 'value', 'action', 'cooldownSec'], ['param']); token(r.id); need(!ruleIds.has(r.id as string)); ruleIds.add(r.id as string);
    str(r.name, 160); need(typeof r.enabled === 'boolean'); one(r.sensor, ['heart_rate', 'spo2']); one(r.op, ['>', '<']); num(r.value, 0, 1000); num(r.cooldownSec, 0, 86400);
    one(r.action, ['haptic', 'led', 'say']); if (r.action === 'say') need(r.param === undefined); else str(r.param, 64);
  }
  const vm = keys(p.voiceManifest, ['version', 'responses']); integer(vm.version); const responses = new Set<string>();
  for (const value of list(vm.responses, 2048)) { const r = keys(value, ['id', 'file', 'format']); token(r.id); need(!responses.has(r.id as string)); responses.add(r.id as string); one(r.format, ['mp3', 'pcm_s16le', 'adpcm_ima_wav']); need(r.file === `${r.id}.${r.format === 'mp3' ? 'mp3' : r.format === 'adpcm_ima_wav' ? 'wav' : 'pcm'}`); }
  const e = keys(p.extensions, ['configurationVersion', 'intelligenceManifest', 'memoryActivation', 'configurationSync', 'operationalPolicy',...(Object.hasOwn(obj(p.extensions),'neuralFrame')?['neuralFrame']:[])]);
  if(Object.hasOwn(e,'neuralFrame'))need(validNeuralFrame(e.neuralFrame));
  need(e.configurationVersion === 2 && validIntelligenceManifest(e.intelligenceManifest, a.intelligenceModeId)); need(keys(e.configurationSync, ['version']).version === 2);
  const memory = keys(e.memoryActivation, ['conversationMemoryIncluded', 'state', 'requiredGates']);
  need(memory.conversationMemoryIncluded === false && memory.state === 'inactive_until_all_gates' && JSON.stringify(memory.requiredGates) === JSON.stringify(['configuration_transfer_confirmed', 'verified_authorized_smartphone', 'configuration_validated', 'local_memory_initialized']));
  const op = keys(e.operationalPolicy, ['version', 'smartphoneResources']); need(op.version === 2);
  const resourceIds = new Set<string>();
  for (const value of list(op.smartphoneResources, 64)) { const r = keys(value, ['id', 'provider', 'schemaVersion', 'minimumAppVersion', 'supportedModes', 'integrity']); token(r.id); need(!resourceIds.has(r.id as string)); resourceIds.add(r.id as string); need(r.provider === 'Smartphone app' && r.schemaVersion === 1 && r.integrity === 'sha256_required'); semver(r.minimumAppVersion); need(JSON.stringify(r.supportedModes) === '["spindle_0_2","spindle_0_3"]'); }
  privacy(p); need(new TextEncoder().encode(JSON.stringify(p)).length <= MAX_PROJECTION_BYTES);
  return structuredClone(p) as unknown as PhoneConfiguration;
}

// Shape is inferred from the existing typed ANTP fields; runtime validation above is mandatory.
import type { AleXIntelligenceManifest, AimMode } from '../../../supabase/functions/_shared/intelligence-manifest.ts';
export interface PhoneConfiguration {
  schema: 'malvin.ale-x-phone-configuration'; schemaVersion: 1; packageVersion: string; assistantId: string;
  aleXIdentity: {aleXId: string; configurationVersion: number; packageSchemaVersion: 1; createdAt: string; lastConfigurationUpdateAt: string;
    ownerAccount: {id: string; environment: 'development' | 'production'}; neuralSpine: {deviceId: string | null};
  };
  assistant: {name: string; wakeWord: string; personality: string; style: string; speed: number; language: string;
    voice: {gender: string; type: string; packId: string; packVersion: string}; intelligenceModeId: AimMode; intelligenceModeVersion: string; capabilities: string[];
    role: {id: string; version: string; proactivity: string; enabledTriggers: string[]; offlineInstructions: {focus: string; principles: string[]; boundaries: string[]; knowledgeSummary: string} | null};
    intents: {id: string; label: string; enabled: boolean; phrases: string[]; requires?: string[]; action?: {type: string; value?: string}; capability?: string}[];
    rules: {id: string; name: string; enabled: boolean; sensor: string; op: string; value: number; action: string; cooldownSec: number; param?: string}[];
  };
  voiceManifest: {version: number; responses: {id: string; file: string; format: 'mp3' | 'pcm_s16le' | 'adpcm_ima_wav'}[]};
  extensions: { neuralFrame?:NeuralFramePreferences; configurationVersion: 2; intelligenceManifest: AleXIntelligenceManifest;
    memoryActivation: {conversationMemoryIncluded: false; state: 'inactive_until_all_gates'; requiredGates: string[]}; configurationSync: {version: 2};
    operationalPolicy: {version: 2; smartphoneResources: {id: string; provider: 'Smartphone app'; schemaVersion: 1; minimumAppVersion: string; supportedModes: AimMode[]; integrity: 'sha256_required'}[]} };
}
export async function projectionDigest(bytes: Uint8Array): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes).buffer))].map(b => b.toString(16).padStart(2, '0')).join('');
}
export function projectionBytes(config: PhoneConfiguration) { return new TextEncoder().encode(JSON.stringify(validatePhoneConfiguration(config))); }
