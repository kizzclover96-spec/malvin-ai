import { authenticatedUser, callRpc } from '../_shared/rpc.ts';
import { validNeuralFrame } from '../_shared/neuralframe.ts';
import { corsHeaders, fail, requirePost } from '../_shared/http.ts';
import { validIntelligenceManifest } from '../_shared/intelligence-manifest.ts';

const HEADER = 16;
const TRAILER = 32;
const MAX_PACKAGE_BYTES = 12 * 1024 * 1024;
const MAX_MANIFEST_BYTES = 1024 * 1024;
const pad4 = (value: number) => (value + 3) & ~3;
const toHex = (value: Uint8Array) => [...value].map((x) => x.toString(16).padStart(2, '0')).join('');
type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj => !!value && typeof value === 'object' && !Array.isArray(value);
function exact<K extends string>(value: unknown, keys: K[]): value is Record<K, unknown> {
  return isObj(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}
const isArray = (value: unknown): value is unknown[] => Array.isArray(value);
type Resource = Obj & { offset: number; size: number; sha256: string };
type ExportManifest = Obj & {
  assistantId: string;
  resources: Resource[];
  voiceManifest: { responses: Obj[]; external?:unknown };
  optional: { audioOut: boolean };
};
function validResource(r: unknown): r is Resource {
  return exact(r,['id','kind','voicePackId','offset','size','sha256','rate','channels','bits','format']) &&
    r.kind === 'voice' && typeof r.offset === 'number' && Number.isSafeInteger(r.offset) && r.offset >= 0 &&
    typeof r.size === 'number' && Number.isSafeInteger(r.size) && r.size >= 1 &&
    typeof r.sha256 === 'string' && /^[0-9a-f]{64}$/.test(r.sha256);
}
function noMssFields(value: unknown): boolean {
  if (isArray(value)) return value.every(noMssFields);
  if (!isObj(value)) return true;
  return Object.entries(value).every(([key, child]) => !/^(?:mss|captcha|clearance|ageVerification|totpSecret|securityEntitlement)/i.test(key) && noMssFields(child));
}
function uuid(value: unknown) { return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value); }
const modeEngine: Record<string, string> = { basic: 'basic', spindle_0_2: 'advanced', spindle_0_3: 'connected' };
function validManifest(m: unknown, modeId: string): m is ExportManifest {
  if (!exact(m, ['format','formatVersion','packageVersion','createdAt','assistantId','aleXIdentity','requires','optional','voiceManifest','assistant','extensions','resources','resourceAudit'])) return false;
  if (m.format !== 'anthony-package' || m.formatVersion !== 1 || !uuid(m.assistantId) || typeof m.packageVersion !== 'string' || !/^\d+\.\d+\.\d+$/.test(m.packageVersion) || typeof m.createdAt !== 'string' || !Number.isFinite(Date.parse(m.createdAt))) return false;
  const identity = m.aleXIdentity; const assistant = m.assistant; const requires = m.requires; const optional = m.optional; const voice = m.voiceManifest; const ext = m.extensions;
  const externalVoice = isObj(voice) ? voice.external : undefined;
  if (!exact(identity,['aleXId','ownerAccount','neuralSpine','smartphoneAuthorizationStatus','configurationVersion','packageSchemaVersion','createdAt','lastConfigurationUpdateAt','installationStatus','installedAt','lifecycleStatus']) || identity.aleXId !== m.assistantId) return false;
  if (!exact(identity.ownerAccount,['id','environment','associationStatus']) || typeof identity.ownerAccount.id !== 'string' || !/^dev-[0-9a-f-]{36}$/i.test(identity.ownerAccount.id) || identity.ownerAccount.environment !== 'development' || identity.ownerAccount.associationStatus !== 'development_unverified') return false;
  if (!exact(identity.neuralSpine,['deviceId','associationStatus']) || !(identity.neuralSpine.deviceId === null || uuid(identity.neuralSpine.deviceId)) || (identity.neuralSpine.deviceId !== null && identity.neuralSpine.associationStatus !== 'associated')) return false;
  if (!exact(requires,['protocol','minFirmware','hardware','capabilities']) || requires.protocol !== 1 || typeof requires.minFirmware !== 'string' || !/^\d+\.\d+\.\d+$/.test(requires.minFirmware) || !isArray(requires.hardware) || requires.hardware.length !== 1 || requires.hardware[0] !== 'neuralspine-s3-n16r8' || !isArray(requires.capabilities) || requires.capabilities.some((v) => typeof v !== 'string')) return false;
  if (!exact(optional,['audioOut']) || typeof optional.audioOut !== 'boolean') return false;
  if (!(exact(voice,['version','responses'])||exact(voice,['version','responses','external'])) || !Number.isInteger(voice.version) || !isArray(voice.responses)) return false;
  if(externalVoice!==undefined){
    const ref=externalVoice;
    if(!exact(ref,['id','version','sha256','bytes'])||!isObj(assistant)||!isObj(assistant.voice)||ref.id!==assistant.voice.packId||ref.version!==assistant.voice.packVersion||
      typeof ref.sha256!=='string'||!/^[a-f0-9]{64}$/.test(ref.sha256)||!Number.isSafeInteger(ref.bytes)||Number(ref.bytes)<48||Number(ref.bytes)>6*1024*1024||
      !isArray(m.resources)||m.resources.length||voice.responses.length)return false;
  }
  if (!exact(assistant,['name','wakeWord','personality','style','speed','voice','language','owner','role','intelligence','intelligenceModeId','intelligenceModeVersion','capabilities','intents','rules','connected'])) return false;
  if (assistant.intelligenceModeId !== modeId || assistant.intelligence !== modeEngine[modeId] || typeof assistant.intelligenceModeVersion !== 'string' || !/^\d+\.\d+\.\d+$/.test(assistant.intelligenceModeVersion) || typeof assistant.name !== 'string' || !assistant.name.trim() || assistant.name.length > 24 || typeof assistant.wakeWord !== 'string' || !assistant.wakeWord.trim() || typeof assistant.language !== 'string' || typeof assistant.personality !== 'string' || typeof assistant.style !== 'string' || !Number.isFinite(assistant.speed)) return false;
  if (!exact(assistant.voice,['gender','type','packId','packVersion']) || typeof assistant.voice.packId !== 'string' || !assistant.voice.packId || typeof assistant.voice.packVersion !== 'string' || !/^\d+\.\d+\.\d+$/.test(assistant.voice.packVersion)) return false;
  if (!isObj(assistant.owner) || Object.keys(assistant.owner).some((k) => !['preferredName','language','interests','preferences','occupation','routines','custom'].includes(k)) || !('custom' in assistant.owner)) return false;
  if (!isArray(assistant.owner.custom) || assistant.owner.custom.some((x) => !exact(x,['label','value']) || typeof x.label !== 'string' || typeof x.value !== 'string')) return false;
  if (!exact(assistant.role,['id','version','settings','proactivity','enabledTriggers','offlineInstructions']) || !isObj(assistant.role.settings) || !isArray(assistant.role.enabledTriggers)) return false;
  if (assistant.role.offlineInstructions !== null && !exact(assistant.role.offlineInstructions,['focus','principles','boundaries','knowledgeSummary'])) return false;
  if (!['basic','advanced','connected'].includes(String(assistant.intelligence)) || !isArray(assistant.capabilities) || !isArray(assistant.intents) || !isArray(assistant.rules)) return false;
  if (assistant.intents.some((x) => !isObj(x) || !['id','group','label','enabled','phrases','responses'].every((k) => k in x) || Object.keys(x).some((k) => !['id','group','label','enabled','phrases','responses','requires','unavailable','action','capability','locked'].includes(k)) || typeof x.id !== 'string' || typeof x.group !== 'string' || typeof x.label !== 'string' || typeof x.enabled !== 'boolean' || !isArray(x.phrases) || x.phrases.some((v) => typeof v !== 'string') || !isArray(x.responses) || x.responses.some((v) => typeof v !== 'string') || ('requires' in x && (!isArray(x.requires) || x.requires.some((v) => typeof v !== 'string'))) || ('action' in x && !exact(x.action,['type']) && !exact(x.action,['type','value'])) || ('action' in x && isObj(x.action) && (!['haptics','led','status','sensors'].includes(String(x.action.type)) || ('value' in x.action && !['on','off'].includes(String(x.action.value))))))) return false;
  if (assistant.rules.some((x) => !exact(x,['id','name','enabled','sensor','op','value','action','param','cooldownSec']))) return false;
  const legacyExtensionKeys = ['configurationVersion','vinPolicyVersion','vinAccounting','deviceControl','requiredVoiceResponseIds','privacy','memoryActivation','operationalPolicy','configurationSync','emergency',...(isObj(ext)&&Object.hasOwn(ext,'neuralFrame')?['neuralFrame']:[])];
  if (!isObj(ext) || !(exact(ext, legacyExtensionKeys) || exact(ext, [...legacyExtensionKeys, 'intelligenceManifest'])) || !noMssFields(m)) return false;
  if(Object.hasOwn(ext,'neuralFrame')&&!validNeuralFrame(ext.neuralFrame))return false;
  if ('intelligenceManifest' in ext && !validIntelligenceManifest(ext.intelligenceManifest, modeId)) return false;
  if (ext.configurationVersion !== 2 || !Number.isSafeInteger(ext.vinPolicyVersion) || !exact(ext.operationalPolicy,['version','storageDestinations','informationRetrieval','processingDestinations','connectionRules','modeRouting','modeIndependentSmartphoneServices','privacy','fallback','memory','operationEnvelope','smartphoneResources','operations']) || !exact(ext.configurationSync,['version','transport','direction','encryptedAuthenticatedChannelRequired','bondingAloneProvesOwnership','ownershipProof','configurationFields','compatibility','interruption','updateBehavior','ownershipChange','identityLifecycle','emergencyAssignments']) || !exact(ext.emergency,['schemaVersion','enabled','vinExempt','modeIndependent','connectivityPolicy','logicalDestinations','executionDestination','readinessStates','statusValues','operationTypes','operationPermissions','operationEnvelope','safeguards','operationStatuses','verbalActivationExamples','phraseRecognitionGuaranteed','localFallback'])) return false;
  if (!exact(ext.vinAccounting,['policyVersion','modeId','localBenchmarkVins','localEnforcement','localOperationVins','cloudAllowanceIncluded']) || ext.vinAccounting.modeId !== modeId || ext.vinAccounting.cloudAllowanceIncluded !== false) return false;
  if (!exact(ext.deviceControl,['enabled','operatingSystem','keyboardLayout','permissions','sessionTimeoutMinutes','requireVerbalAuthorization','requireAdditionalConfirmation']) || !exact(ext.deviceControl.permissions,['keyboardTextEntry','mouseNavigation','browserSearch','applicationShortcuts','mediaPresentation','multiStepWorkflows'])) return false;
  if (!exact(ext.privacy,['analyticsConsent']) || !['unset','granted','denied'].includes(String(ext.privacy.analyticsConsent))) return false;
  if (!exact(ext.memoryActivation,['conversationMemoryIncluded','state','requiredGates']) || !isArray(ext.memoryActivation.requiredGates)) return false;
  if (!isArray(ext.requiredVoiceResponseIds) || !isObj(ext.operationalPolicy) || !isObj(ext.configurationSync) || !isObj(ext.emergency)) return false;
  if (!isArray(m.resources) || !isArray(m.resourceAudit) || m.resources.length > 512 || m.resourceAudit.length > 512) return false;
  if (!m.resources.every(validResource)) return false;
  const responses = voice.responses;
  if (!responses.every((r): r is Obj => exact(r,['id','file','format']) && typeof r.id === 'string' && typeof r.file === 'string' && (r.format === 'mp3' || r.format === 'pcm_s16le' || r.format === 'adpcm_ima_wav') && r.file === `${r.id}.${r.format === 'mp3' ? 'mp3' : r.format === 'adpcm_ima_wav' ? 'wav' : 'pcm'}`)) return false;
  if (!m.resourceAudit.every((r): r is Obj => exact(r,['id','destination','status','container','sizeBytes','detail']) && typeof r.id === 'string' && typeof r.detail === 'string')) return false;
  if (new Set(m.resourceAudit.map((r) => r.id)).size !== m.resourceAudit.length || m.resourceAudit.some((r) => !['NeuralSpine','Smartphone app','Malvin backend','None'].includes(String(r.destination)) || !['included','partial','missing','planned','gated','excluded'].includes(String(r.status)) || !['ANTP manifest','ANTP audio data','app-provided resource','none'].includes(String(r.container)) || !(r.sizeBytes === null || (Number.isSafeInteger(r.sizeBytes) && Number(r.sizeBytes) >= 0)))) return false;
  if (assistant.connected !== null || identity.smartphoneAuthorizationStatus !== 'not_authorized' || typeof identity.configurationVersion !== 'number' || identity.packageSchemaVersion !== 1) return false;
  if (identity.ownerAccount.environment === 'development' && !/^dev-[0-9a-f-]{36}$/i.test(String(identity.ownerAccount.id))) return false;
  if (!['awaiting_device_association','associated','revoked','transferred'].includes(String(identity.neuralSpine.associationStatus))) return false;
  if (identity.smartphoneAuthorizationStatus !== 'not_authorized') return false;
  if (!['created_not_installed','awaiting_device_association','installed_on_neuralspine','awaiting_smartphone_verification','associated_authorized_smartphone','ownership_revoked','ownership_transferred'].includes(String(identity.lifecycleStatus))) return false;
  if (!Number.isSafeInteger(identity.configurationVersion) || Number(identity.configurationVersion) < 1 || !['not_installed','installed','unknown'].includes(String(identity.installationStatus)) || !(identity.installedAt === null || (typeof identity.installedAt === 'string' && Number.isFinite(Date.parse(identity.installedAt))))) return false;
  const resources = m.resources;
  const packId = assistant.voice.packId;
  const responseIds = new Set(responses.map((r) => r.id)); const resourceIds = new Set(resources.map((r) => r.id));
  if (responseIds.size !== responses.length || resourceIds.size !== resources.length || responses.length !== resources.length || responses.some((r) => !resourceIds.has(r.id))) return false;
  if (resources.some((r) => r.voicePackId !== packId || !Number.isInteger(r.rate) || Number(r.rate) < 8000 || Number(r.rate) > 48000 || r.channels !== 1 || r.bits !== 16 || !responseIds.has(r.id))) return false;
  if (!isArray(ext.requiredVoiceResponseIds) || new Set(ext.requiredVoiceResponseIds).size !== ext.requiredVoiceResponseIds.length || ext.requiredVoiceResponseIds.some((id) => typeof id !== 'string' || (!externalVoice&&!responseIds.has(id)))) return false;
  if (resources.some((r) => { const response = responses.find((item) => item.id === r.id); return !response || response.format !== r.format; })) return false;
  return true;
}

async function readBounded(request: Request, maximum: number) {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > maximum) throw Object.assign(new Error('ANTP package size is outside the export limit.'), { status: 413, code: 'PACKAGE_SIZE_INVALID' });
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    size += value.byteLength;
    if (size > maximum) { await reader.cancel(); throw Object.assign(new Error('ANTP package exceeds the maximum request size.'), { status: 413, code: 'PACKAGE_SIZE_INVALID' }); }
    chunks.push(value);
  }
  const result = new Uint8Array(size); let offset = 0; for (const part of chunks) { result.set(part, offset); offset += part.length; }
  return result;
}

Deno.serve(async (request) => {
  try {
    const early = requirePost(request); if (early) return early;
    if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/octet-stream')) throw Object.assign(new Error('Expected an ANTP binary package.'), { status: 415, code: 'INVALID_CONTENT_TYPE' });
    const modeId = request.headers.get('x-alex-mode-id') ?? '';
    const requestId = request.headers.get('x-alex-request-id') ?? '';
    if (!['basic', 'spindle_0_2', 'spindle_0_3'].includes(modeId) || !/^[0-9a-f-]{36}$/i.test(requestId)) throw Object.assign(new Error('Mode or export request ID is invalid.'), { status: 400, code: 'INVALID_EXPORT_REQUEST' });
    const user = await authenticatedUser(request);
    const bytes = await readBounded(request, MAX_PACKAGE_BYTES);
    if (bytes.length < HEADER + TRAILER || bytes.length > MAX_PACKAGE_BYTES) throw Object.assign(new Error('ANTP package size is outside the export limit.'), { status: 413, code: 'PACKAGE_SIZE_INVALID' });
    if (bytes[0] !== 0x41 || bytes[1] !== 0x4e || bytes[2] !== 0x54 || bytes[3] !== 0x50) throw Object.assign(new Error('Package signature is not ANTP.'), { status: 400, code: 'INVALID_PACKAGE' });
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint16(4, true) !== 1 || view.getUint16(6, true) !== 0) throw Object.assign(new Error('Unsupported ANTP format or header flags.'), { status: 400, code: 'PACKAGE_VERSION_UNSUPPORTED' });
    const manifestLength = view.getUint32(8, true); const dataLength = view.getUint32(12, true);
    if (manifestLength < 2 || manifestLength > MAX_MANIFEST_BYTES || HEADER + pad4(manifestLength) + dataLength + TRAILER !== bytes.length) throw Object.assign(new Error('ANTP package length is invalid.'), { status: 400, code: 'PACKAGE_LENGTH_INVALID' });
    const manifestStart = HEADER; const manifestEnd = manifestStart + manifestLength;
    const paddedEnd = manifestStart + pad4(manifestLength);
    if (bytes.subarray(manifestEnd, paddedEnd).some((value) => value !== 0)) throw Object.assign(new Error('ANTP manifest padding is invalid.'), { status: 400, code: 'PACKAGE_PADDING_INVALID' });
    let manifest: unknown;
    try { manifest = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(manifestStart, manifestEnd))); }
    catch { throw Object.assign(new Error('ANTP manifest is invalid.'), { status: 400, code: 'PACKAGE_MANIFEST_INVALID' }); }
    if (!validManifest(manifest, modeId)) throw Object.assign(new Error('Package manifest does not match the supported ANTP schema or selected mode.'), { status: 400, code: 'PACKAGE_MANIFEST_REJECTED' });
    const body = bytes.subarray(0, bytes.length - TRAILER);
    const trailer = bytes.subarray(bytes.length - TRAILER);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', body));
    if (toHex(digest) !== toHex(trailer)) throw Object.assign(new Error('ANTP integrity check failed.'), { status: 400, code: 'PACKAGE_INTEGRITY_FAILED' });

    const dataStart = HEADER + pad4(manifestLength); const resources = manifest.resources;
    const ranges = resources.map((resource) => ({ start: Number(resource.offset), end: Number(resource.offset) + Number(resource.size), resource })).sort((a,b) => a.start-b.start);
    let cursor = 0;
    for (const range of ranges) {
      if (range.start !== cursor || range.end > dataLength || pad4(range.end) > dataLength || bytes.subarray(dataStart + range.end, dataStart + pad4(range.end)).some((value) => value !== 0)) throw Object.assign(new Error('Voice resource offsets overlap or leave unverified package data.'), { status: 400, code: 'RESOURCE_RANGE_INVALID' });
      const actualResourceHash = toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.subarray(dataStart + range.start, dataStart + range.end))));
      if (actualResourceHash !== range.resource.sha256) throw Object.assign(new Error('A packaged voice resource failed integrity validation.'), { status: 400, code: 'RESOURCE_INTEGRITY_FAILED' });
      cursor = pad4(range.end);
    }
    if (cursor !== dataLength || resources.length !== manifest.voiceManifest.responses.length || manifest.optional.audioOut !== (resources.length > 0||!!manifest.voiceManifest.external)) throw Object.assign(new Error('Package resources do not match the declared manifest.'), { status: 400, code: 'RESOURCE_MANIFEST_MISMATCH' });

    const session = await callRpc(request, 'mss_resolve_session') as { sessionId: string };
    const modeAuthorization = await callRpc(request, 'mss_authorize_mode', { p_mode_id: modeId, p_session_id: session.sessionId, p_scope: 'export' });
    if (!modeAuthorization?.authorized) return Response.json({ error: 'Complete the Malvin security checks before exporting this Ale-X package.', code: 'MSS_CLEARANCE_REQUIRED', clearance: modeAuthorization }, { status: 403, headers: corsHeaders(request) });
    const sha256 = toHex(digest);
    await callRpc(request, 'mss_authorize_package_export', { p_user_id: user.id, p_session_id: session.sessionId, p_assistant_id: manifest.assistantId, p_request_id: requestId, p_mode_id: modeId, p_sha256: sha256 }, true);
    await callRpc(request, 'mss_complete_package_export', { p_user_id: user.id, p_request_id: requestId }, true);
    const headers = new Headers(corsHeaders(request));
    headers.set('Content-Type', 'application/octet-stream');
    headers.set('Content-Disposition', 'attachment; filename="alex.antp"');
    headers.set('X-AleX-Package-SHA256', sha256);
    headers.set('Cache-Control', 'no-store');
    return new Response(bytes, { status: 200, headers });
  } catch (error) { return fail(request, error); }
});
