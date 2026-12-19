export const ABP_MAX_BYTES = 256 * 1024;
export const ABP_FORMAT = 'Malvin.AleX.BotPackage';
export const ABP_VERSION = '1.0.0';

export type AbpRoleGuidance = {
  id: string;
  version: string;
  focus: string;
  principles: string[];
  boundaries: string[];
};

export type AbpPackage = {
  format: typeof ABP_FORMAT;
  version: typeof ABP_VERSION;
  extension: 'abp';
  packageVersion: string;
  identity: { alexId: string; ownerBindingId: string };
  personalisation: {
    configurationVersion: number;
    name: string;
    personality: string;
    communicationStyle: string;
    language: string;
    role: AbpRoleGuidance;
  };
  speech: {
    recognition: 'not_included';
    synthesis: 'not_included';
    runtimeReference: { id: string; version: string; assetManifestVersion: string };
    voiceReference: string;
    voice: { id: string; version: string; gender: string; type: string; speed: number };
    offlineDictionary: Array<{ id: string; term: string; text: string }>;
    supportedResponses: Array<{ id: string; phrases: string[]; responses: string[] }>;
  };
  application: {
    applicationId: string;
    policyVersion: string;
    publicCapabilities: string[];
  };
  connection: {
    connectionId: string;
    referenceId: string;
    installationStatus: 'not_installed' | 'pending' | 'installed' | 'revoked';
    credentialContract: 'delivery_authorization_v1';
  };
  runtime: {
    minimumVersion: string;
    maximumVersion: string;
    text: true;
    speech: false;
  };
  integrity: { algorithm: 'SHA-256'; sha256: string };
  signature: { algorithm: 'Ed25519'; keyId: string; value: string };
};

export type AbpBinding = {
  applicationId: string;
  connectionId: string;
  referenceId: string;
  runtimeVersion: string;
};

export type AbpTrustKey = { keyId: string; publicKey: string; status: 'active' | 'retired' | 'revoked' };

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid base64url value.');
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

function arrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

export async function signCanonicalDocument(
  value: unknown,
  keyId: string,
  privateKeyPkcs8: Uint8Array,
): Promise<{ keyId: string; signature: string }> {
  if (!/^[A-Za-z0-9._-]{8,128}$/.test(keyId)) throw new Error('Invalid signing key identifier.');
  const key = await crypto.subtle.importKey('pkcs8', arrayBuffer(privateKeyPkcs8), { name: 'Ed25519' }, false, ['sign']);
  const signature = await crypto.subtle.sign(
    { name: 'Ed25519' }, key, new TextEncoder().encode(canonicalJson(value)),
  );
  return { keyId, signature: bytesToBase64Url(new Uint8Array(signature)) };
}

export async function verifyCanonicalDocument(
  value: unknown,
  keyId: string,
  signature: string,
  trustedKeys: readonly AbpTrustKey[],
): Promise<boolean> {
  if (!/^[A-Za-z0-9._-]{8,128}$/.test(keyId) || !/^[A-Za-z0-9_-]{86}$/.test(signature)) return false;
  const key = trustedKeys.find((item) => item.keyId === keyId && item.status !== 'revoked');
  if (!key || !/^[A-Za-z0-9_-]{43}$/.test(key.publicKey)) return false;
  try {
    const publicKey = await crypto.subtle.importKey('raw', arrayBuffer(base64UrlToBytes(key.publicKey)), { name: 'Ed25519' }, false, ['verify']);
    return await crypto.subtle.verify(
      { name: 'Ed25519' }, publicKey, arrayBuffer(base64UrlToBytes(signature)),
      new TextEncoder().encode(canonicalJson(value)),
    );
  } catch {
    return false;
  }
}

export async function verifyDetachedSignature(
  rawPublicKey: Uint8Array,
  message: string,
  signature: string,
): Promise<boolean> {
  if (rawPublicKey.byteLength !== 32 || !/^[A-Za-z0-9_-]{86}$/.test(signature)) return false;
  try {
    const key = await crypto.subtle.importKey('raw', arrayBuffer(rawPublicKey), { name: 'Ed25519' }, false, ['verify']);
    return await crypto.subtle.verify(
      { name: 'Ed25519' }, key, arrayBuffer(base64UrlToBytes(signature)),
      new TextEncoder().encode(message),
    );
  } catch {
    return false;
  }
}

async function sha256(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function semver(value: unknown): value is string {
  return typeof value === 'string' && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value);
}

function exactKeys(value: unknown, keys: string[]): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.keys(value).sort().join('\0') === [...keys].sort().join('\0');
}

function text(value: unknown, maximum: number, minimum = 0): value is string {
  return typeof value === 'string' && value.length >= minimum && value.length <= maximum
    && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value);
}

function validStringArray(value: unknown, maxItems: number, maxLength: number): value is string[] {
  return Array.isArray(value) && value.length <= maxItems
    && value.every((item) => text(item, maxLength, 1));
}

export function validateAbpShape(value: unknown): asserts value is AbpPackage {
  if (!exactKeys(value, [
    'format', 'version', 'extension', 'packageVersion', 'identity', 'personalisation',
    'speech', 'application', 'connection', 'runtime', 'integrity', 'signature',
  ])) throw new Error('Invalid ABP package envelope.');
  const p = value;
  if (p.format !== ABP_FORMAT || p.version !== ABP_VERSION || p.extension !== 'abp' || !semver(p.packageVersion)) {
    throw new Error('Unsupported ABP package version.');
  }
  if (!exactKeys(p.identity, ['alexId', 'ownerBindingId'])
    || !text(p.identity.alexId, 36, 36) || !/^[0-9a-f-]{36}$/i.test(p.identity.alexId)
    || !text(p.identity.ownerBindingId, 128, 8)) throw new Error('Invalid ABP Ale-X identity.');
  if (!exactKeys(p.personalisation, ['configurationVersion', 'name', 'personality', 'communicationStyle', 'language', 'role'])
    || !Number.isSafeInteger(p.personalisation.configurationVersion) || Number(p.personalisation.configurationVersion) < 1
    || !text(p.personalisation.name, 24, 1) || !text(p.personalisation.personality, 32, 1)
    || !text(p.personalisation.communicationStyle, 32, 1) || !text(p.personalisation.language, 80, 1)) {
    throw new Error('Invalid ABP personalisation.');
  }
  const role = p.personalisation.role;
  if (!exactKeys(role, ['id', 'version', 'focus', 'principles', 'boundaries'])
    || !text(role.id, 64, 1) || !semver(role.version) || !text(role.focus, 500, 1)
    || !validStringArray(role.principles, 16, 300) || !validStringArray(role.boundaries, 16, 300)) {
    throw new Error('Invalid ABP role guidance.');
  }
  const speech = p.speech;
  if (!exactKeys(speech, ['recognition', 'synthesis', 'runtimeReference', 'voiceReference', 'voice', 'offlineDictionary', 'supportedResponses'])
    || speech.recognition !== 'not_included' || speech.synthesis !== 'not_included'
    || !exactKeys(speech.runtimeReference, ['id', 'version', 'assetManifestVersion'])
    || !text(speech.runtimeReference.id, 64, 1) || !semver(speech.runtimeReference.version)
    || !semver(speech.runtimeReference.assetManifestVersion)
    || !text(speech.voiceReference, 160, 1)
    || !exactKeys(speech.voice, ['id', 'version', 'gender', 'type', 'speed'])
    || !/^[a-z0-9-]{1,48}$/.test(String(speech.voice.id)) || !semver(speech.voice.version)
    || !text(speech.voice.gender, 16, 1) || !text(speech.voice.type, 16, 1)
    || typeof speech.voice.speed !== 'number' || !Number.isFinite(speech.voice.speed)
    || speech.voice.speed < 0.75 || speech.voice.speed > 1.5
    || !Array.isArray(speech.offlineDictionary) || speech.offlineDictionary.length > 128
    || !speech.offlineDictionary.every((item) => exactKeys(item, ['id', 'term', 'text'])
      && /^[a-z0-9-]{1,64}$/.test(String(item.id)) && text(item.term, 120, 1) && text(item.text, 500, 1))
    || !Array.isArray(speech.supportedResponses) || speech.supportedResponses.length > 64
    || !speech.supportedResponses.every((item) => exactKeys(item, ['id', 'phrases', 'responses'])
      && /^[a-z0-9._-]{1,80}$/.test(String(item.id))
      && validStringArray(item.phrases, 12, 160) && validStringArray(item.responses, 12, 500))) {
    throw new Error('Invalid ABP speech references or offline content.');
  }
  if (!exactKeys(p.application, ['applicationId', 'policyVersion', 'publicCapabilities'])
    || !/^[a-z][a-z0-9]*(\.[a-z0-9][a-z0-9_-]*)+$/.test(String(p.application.applicationId))
    || !semver(p.application.policyVersion) || !validStringArray(p.application.publicCapabilities, 64, 96)) {
    throw new Error('Invalid ABP application binding.');
  }
  if (!exactKeys(p.connection, ['connectionId', 'referenceId', 'installationStatus', 'credentialContract'])
    || !/^[0-9a-f-]{36}$/i.test(String(p.connection.connectionId))
    || !/^[a-f0-9]{32}$/.test(String(p.connection.referenceId))
    || !['not_installed', 'pending', 'installed', 'revoked'].includes(String(p.connection.installationStatus))
    || p.connection.credentialContract !== 'delivery_authorization_v1') {
    throw new Error('Invalid ABP connection binding.');
  }
  if (!exactKeys(p.runtime, ['minimumVersion', 'maximumVersion', 'text', 'speech'])
    || !semver(p.runtime.minimumVersion) || !semver(p.runtime.maximumVersion)
    || p.runtime.text !== true || p.runtime.speech !== false) throw new Error('Invalid ABP runtime compatibility.');
  if (!exactKeys(p.integrity, ['algorithm', 'sha256']) || p.integrity.algorithm !== 'SHA-256'
    || !/^[a-f0-9]{64}$/.test(String(p.integrity.sha256))) throw new Error('Invalid ABP integrity metadata.');
  if (!exactKeys(p.signature, ['algorithm', 'keyId', 'value']) || p.signature.algorithm !== 'Ed25519'
    || !/^[A-Za-z0-9._-]{8,128}$/.test(String(p.signature.keyId))
    || !/^[A-Za-z0-9_-]{86}$/.test(String(p.signature.value))) throw new Error('Invalid ABP signature metadata.');
}

function withoutIntegrityAndSignature(pkg: AbpPackage) {
  const { integrity: _integrity, signature: _signature, ...content } = pkg;
  return content;
}

function withoutSignature(pkg: AbpPackage) {
  const { signature: _signature, ...content } = pkg;
  return content;
}

export async function signAbpPackage(
  content: Omit<AbpPackage, 'integrity' | 'signature'>,
  keyId: string,
  privateKeyPkcs8: Uint8Array,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('pkcs8', arrayBuffer(privateKeyPkcs8), { name: 'Ed25519' }, false, ['sign']);
  const base = { ...content, integrity: { algorithm: 'SHA-256' as const, sha256: '' }, signature: { algorithm: 'Ed25519' as const, keyId, value: '' } };
  const digest = await sha256(canonicalJson(withoutIntegrityAndSignature(base)));
  const signed = { ...base, integrity: { algorithm: 'SHA-256' as const, sha256: digest } };
  const signature = new Uint8Array(await crypto.subtle.sign(
    { name: 'Ed25519' }, key, new TextEncoder().encode(canonicalJson(withoutSignature(signed))),
  ));
  const complete: AbpPackage = {
    ...signed,
    signature: { algorithm: 'Ed25519', keyId, value: bytesToBase64Url(signature) },
  };
  validateAbpShape(complete);
  const bytes = new TextEncoder().encode(canonicalJson(complete));
  if (bytes.byteLength > ABP_MAX_BYTES) throw new Error('ABP package exceeds the size limit.');
  return bytes;
}

export function validateAbpDraftShape(value: unknown): asserts value is Omit<AbpPackage, 'integrity' | 'signature'> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid ABP draft.');
  const candidate = value as Record<string, unknown>;
  validateAbpShape({
    ...candidate,
    integrity: { algorithm: 'SHA-256', sha256: '0'.repeat(64) },
    signature: { algorithm: 'Ed25519', keyId: 'draft-validation-key', value: 'A'.repeat(86) },
  });
}

export async function verifyAbpPackage(
  bytes: Uint8Array,
  trustedKeys: readonly AbpTrustKey[],
  binding: AbpBinding,
): Promise<AbpPackage> {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 1 || bytes.byteLength > ABP_MAX_BYTES) {
    throw new Error('ABP package size is invalid.');
  }
  const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  let parsed: unknown;
  try { parsed = JSON.parse(source); } catch { throw new Error('ABP package is not valid JSON.'); }
  validateAbpShape(parsed);
  const pkg = parsed as AbpPackage;
  if (canonicalJson(pkg) !== source) throw new Error('ABP package is not in canonical form.');
  if (pkg.application.applicationId !== binding.applicationId
    || pkg.connection.connectionId !== binding.connectionId
    || pkg.connection.referenceId !== binding.referenceId
    || pkg.connection.installationStatus === 'revoked') throw new Error('ABP package is bound to another application or connection.');
  if (!semver(binding.runtimeVersion)
    || compareSemver(binding.runtimeVersion, pkg.runtime.minimumVersion) < 0
    || compareSemver(binding.runtimeVersion, pkg.runtime.maximumVersion) > 0) {
    throw new Error('ABP package is incompatible with this runtime.');
  }
  const key = trustedKeys.find((item) => item.keyId === pkg.signature.keyId && item.status !== 'revoked');
  if (!key) throw new Error('ABP signing key is not trusted.');
  const calculatedDigest = await sha256(canonicalJson(withoutIntegrityAndSignature(pkg)));
  if (calculatedDigest !== pkg.integrity.sha256) throw new Error('ABP package integrity check failed.');
  const imported = await crypto.subtle.importKey('raw', arrayBuffer(base64UrlToBytes(key.publicKey)), { name: 'Ed25519' }, false, ['verify']);
  const verified = await crypto.subtle.verify(
    { name: 'Ed25519' }, imported, arrayBuffer(base64UrlToBytes(pkg.signature.value)),
    new TextEncoder().encode(canonicalJson(withoutSignature(pkg))),
  );
  if (!verified) throw new Error('ABP package signature verification failed.');
  return pkg;
}

export function installationAcknowledgementMessage(requestId: string, packageSha256: string): Uint8Array {
  if (!/^[0-9a-f-]{36}$/i.test(requestId) || !/^[a-f0-9]{64}$/.test(packageSha256)) {
    throw new Error('Invalid installation acknowledgement binding.');
  }
  return new TextEncoder().encode(`malvin-abp-install-ack:v1:${requestId}:${packageSha256}`);
}

export async function signInstallationAcknowledgement(
  privateKey: CryptoKey,
  requestId: string,
  packageSha256: string,
): Promise<string> {
  const signed = await crypto.subtle.sign(
    { name: 'Ed25519' }, privateKey, arrayBuffer(installationAcknowledgementMessage(requestId, packageSha256)),
  );
  return bytesToBase64Url(new Uint8Array(signed));
}

export async function verifyInstallationAcknowledgement(
  publicKey: Uint8Array,
  signature: string,
  requestId: string,
  packageSha256: string,
): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{86}$/.test(signature)) return false;
  const key = await crypto.subtle.importKey('raw', arrayBuffer(publicKey), { name: 'Ed25519' }, false, ['verify']);
  return crypto.subtle.verify(
    { name: 'Ed25519' }, key, arrayBuffer(base64UrlToBytes(signature)),
    arrayBuffer(installationAcknowledgementMessage(requestId, packageSha256)),
  );
}

export function compareSemver(a: string, b: string): number {
  const left = a.split('.').map(Number), right = b.split('.').map(Number);
  for (let index = 0; index < 3; index++) {
    if (left[index] !== right[index]) return left[index] - right[index];
  }
  return 0;
}
