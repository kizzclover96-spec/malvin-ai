import type { AssistantConfig } from './types';
import type { ChatTurn, ConnectedReply } from './api';
import type { UsageSummary } from './usage';
import { rolePack } from '../roles/registry';
import { preferencesFor, readSnapshot } from './accountPreferences';
import { parseCloudReply } from './cloudReply';

const supabaseUrl = (import.meta.env?.VITE_SUPABASE_URL as string | undefined)?.replace(/\/+$/, '') ?? '';
const publishableKey = (import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)
  ?? (import.meta.env?.VITE_SUPABASE_ANON_KEY as string | undefined)
  ?? '';

export const SUPABASE_CONFIGURED = !!supabaseUrl && !!publishableKey;

export class SupabaseStudioError extends Error {
  constructor(public status: number, message: string, public code = 'SUPABASE_ERROR') {
    super(message);
  }
}

export type DigitalActivationStatus = {
  status: 'not_registered' | 'draft' | 'active' | 'archived';
  firstDigitalActivatedAt: string | null;
  firstActivationKind: 'digital' | 'physical_export' | null;
  digitalAccessStatus?: 'inactive' | 'pending' | 'active' | 'suspended' | 'revoked' | null;
};

export async function getDigitalActivationStatus(accountId: string, alexId: string, signal?: AbortSignal) {
  return await request('functions/v1/alex-malvin-connect', {
    method: 'POST', body: JSON.stringify({ action: 'activation_status', alexId }), signal,
  }, true, accountId) as DigitalActivationStatus;
}

export async function activateAleXDigital(accountId: string, alexId: string, modeId: string, requestId: string) {
  return await request('functions/v1/alex-malvin-connect', {
    method: 'POST', body: JSON.stringify({ action: 'activate_digital', alexId, modeId, requestId }),
  }, true, accountId) as DigitalActivationStatus;
}

async function firebaseToken(required: boolean, owner?: string): Promise<string | null> {
  const { auth } = await import('./firebase-auth');
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    if (required) throw new SupabaseStudioError(401, 'Sign in to Malvin with a real account to use cloud intelligence and account-synced usage.', 'AUTH_REQUIRED');
    return null;
  }
  if (owner && owner !== user.uid) throw new SupabaseStudioError(401, 'Account changed. Reopen Studio.', 'AUTH_CHANGED');
  if (user.isAnonymous) throw new SupabaseStudioError(401, 'Sign in to Malvin with a real account to use protected Studio services.', 'AUTH_REQUIRED');
  // Firebase refreshes an expired or near-expiry ID token automatically when
  // getIdToken(false) is called; the current user's token is never cached here.
  const token = await user.getIdToken(false);
  if (auth.currentUser !== user) throw new SupabaseStudioError(401, 'Session changed.', 'AUTH_CHANGED');
  return token;
}

async function request(path: string, init: RequestInit = {}, requireUser = true, owner?: string) {
  if (!SUPABASE_CONFIGURED) throw new SupabaseStudioError(0, 'Supabase is not configured in this deployment. Local Ale-X features remain available.', 'SUPABASE_NOT_CONFIGURED');
  const token = await firebaseToken(requireUser, owner);
  const response = await fetch(`${supabaseUrl}/${path.replace(/^\/+/, '')}`, {
    ...init,
    signal: init.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000),
    headers: {
      apikey: publishableKey,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'Content-Type': 'application/json',
      ...init.headers,
    },
  });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    throw new SupabaseStudioError(response.status, typeof payload.message === 'string' ? payload.message : typeof payload.error === 'string' ? payload.error : `Supabase request failed (${response.status}).`, String(payload.code ?? 'SUPABASE_ERROR'));
  }
  return payload;
}

export async function loadAccountPreferences(accountId: string, signal: AbortSignal) {
  const data = await request('functions/v1/alex-account-status?view=preferences', { method:'POST', body:'{}', signal }, true, accountId);
  return readSnapshot(data, accountId, id => rolePack(id)?.manifest.version);
}

export async function checkCloudConfiguration(accountId: string) {
  const info = await request('functions/v1/alex-cloud-chat', {
    method:'POST', body:JSON.stringify({ action:'configuration' }),
  }, true, accountId);
  if (info.providerConfigured !== true) return 'Cloud provider unavailable. No inference was requested.';
  if (info.policyConfigured !== true) return 'No active cloud Vin policy for this provider.';
  return 'Provider settings and Vin policy present. Inference and eligibility are untested. No Vins spent.';
}

export async function checkSupabaseConnection() {
  const payload = await request('functions/v1/alex-account-status', { method: 'POST', body: JSON.stringify({}) }, true);
  return payload;
}

export type MssRequirement = { id: string; label: string; required: boolean; complete: boolean; available: boolean; action: string; status?: string; version?: string; minimumAge?: number; limit?: number; enrolled?: boolean };
export type MssClearance = { authorized: boolean; modeId: string; policyVersion: number; requirements: MssRequirement[]; ageVerificationAvailable?: boolean; creationLimit?: number; reason?: string };
export type MavStatus = {
  methods: { methodId: string; displayName: string; category: string; available: boolean; availabilityStatus: string; assuranceLevel: string | null; supportedThresholds: number[]; unavailableReason: string }[];
  attestation: null | { status: string; verifiedThreshold: number | null; verifiedAt: string | null; expiresAt: string | null; revoked: boolean };
  privacy: { documentsEnabled: false; biometricProcessingEnabled: false; retainsFullDateOfBirth: false; retainsIdentityDocumentImages: false; retainsRawOcr: false };
};
export type MavSessionResult = { verificationId?: string; status: string; expiresAt?: string; requestedThreshold?: number; alreadyVerified: boolean; code?: string; retryAt?: string; verifiedThreshold?: number };

export async function mssAction<T = Record<string, unknown>>(action: string, values: Record<string, unknown> = {}, signal?: AbortSignal) {
  return await request('functions/v1/alex-mss', { method: 'POST', body: JSON.stringify({ action, ...values }), signal }, true) as T;
}
export async function authorizeMssMode(modeId: string, signal?: AbortSignal) {
  return mssAction<MssClearance>('authorize', { modeId }, signal);
}
export async function getMssPolicies() {
  return mssAction<{ policies: Array<Record<string, unknown>> }>('policy');
}
export type MssPolicyDocument = {
  modeId: 'spindle_0_2' | 'spindle_0_3';
  version: string;
  document: {
    title: string; overview: string; advantages: string[]; limitations: string[];
    risks: string[]; privacy: string[]; recommendedUsage: string; terms: string[];
    capabilityStatus: { available: string[]; beta: string[]; planned: string[] };
  };
};
export async function getMssPolicyDocument(modeId: 'spindle_0_2' | 'spindle_0_3') {
  return mssAction<MssPolicyDocument>('agreement_document', { modeId });
}
export async function createMssCaptcha(purpose: string, signal?: AbortSignal) {
  return mssAction<{ challengeId: string; expiresAt: string; image: string; target: string; targetPrompt: string; purpose: string; alternatives: { kind: string; positions: number[] } }>('captcha_create', { purpose }, signal);
}
export async function verifyMssCaptcha(challengeId: string, position: number, purpose: string, signal?: AbortSignal) {
  return mssAction<{ verified: boolean; code?: string }>('captcha_verify', { challengeId, position, purpose }, signal);
}
export async function requestMssEligibilityReview() {
  return mssAction<{ status: string; message: string }>('eligibility_request');
}

export async function setMalvinAccountStatus(userId: string, status: 'active' | 'restricted' | 'disabled', restrictions: string[], reasonCode: string) {
  return mssAction<{ updated: boolean; firebaseUid: string; accountStatus: string; restrictions: string[] }>('admin_account_status', { userId, status, restrictions, reasonCode });
}

export async function getMavStatus() { return mssAction<MavStatus>('mav_methods'); }
export async function startMavVerification(modeId: string, methodId: string, requestId: string) {
  return mssAction<MavSessionResult>('mav_start', { modeId, methodId, requestId });
}
export async function cancelMavVerification(verificationId: string) {
  return mssAction<{ cancelled: boolean; status?: string; code?: string }>('mav_cancel', { verificationId });
}
export async function getMavVerificationStatus(verificationId: string, signal?: AbortSignal) {
  return mssAction<MavSessionResult & { completedAt?: string }>('mav_session', { verificationId }, signal);
}
export async function acceptMssAgreement(version: string) {
  return mssAction<{ accepted: boolean; version: string }>('agreement_accept', { version });
}
export async function beginMssTotpSetup() {
  return mssAction<{ enrollmentId: string; secret: string; otpauthUri: string; expiresInSeconds: number; instructions: string }>('totp_begin');
}
export async function verifyMssTotp(code: string, enrollment = false, enrollmentId?: string, scope: 'select' | 'admin' = 'select') {
  return mssAction<{ verified?: boolean; enabled?: boolean; validUntil?: string; code?: string; recoveryCodes?: string[] }>(enrollment ? 'totp_enroll_verify' : 'totp_verify', { code, enrollmentId, scope });
}

/** Server authorizes official package export and returns the original ANTP bytes unchanged. */
export async function authorizeOfficialPackageExport(bytes: Uint8Array, modeId: string, requestId: string) {
  if (!SUPABASE_CONFIGURED) throw new SupabaseStudioError(0, 'Connect the Malvin security service before generating or exporting an official Ale-X package.', 'MSS_NOT_CONFIGURED');
  const token = await firebaseToken(true);
  const response = await fetch(`${supabaseUrl}/functions/v1/alex-mss-authorized-export`, {
    method: 'POST', body: bytes as BodyInit,
    headers: { apikey: publishableKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/octet-stream', 'x-alex-mode-id': modeId, 'x-alex-request-id': requestId },
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
    const clearance = payload.clearance as MssClearance | undefined;
    throw Object.assign(new SupabaseStudioError(response.status, typeof payload.message === 'string' ? payload.message : typeof payload.error === 'string' ? payload.error : 'Malvin did not authorize this package export.', String(payload.code ?? 'MSS_EXPORT_DENIED')), { clearance });
  }
  const returned = new Uint8Array(await response.arrayBuffer());
  if (returned.byteLength !== bytes.byteLength || returned.some((byte, index) => byte !== bytes[index])) throw new SupabaseStudioError(502, 'The authorized export did not match the locally validated ANTP package.', 'MSS_EXPORT_MISMATCH');
  return returned;
}

export async function getMyVinUsage(): Promise<{ usage: UsageSummary & { cloudAllowance: number; cloudRemaining: number }; syncStatus: string }> {
  return await request('functions/v1/alex-vin-usage', { method: 'POST', body: JSON.stringify({}) }, true) as { usage: UsageSummary & { cloudAllowance: number; cloudRemaining: number }; syncStatus: string };
}

export async function submitProductAnalytics(accountId: string, report: Record<string, unknown>) {
  return request('functions/v1/alex-submit-analytics', { method: 'POST', body: JSON.stringify(report) }, true, accountId);
}

export async function saveAccountConfiguration(config: AssistantConfig, accountId: string, signal: AbortSignal) {
  return request('functions/v1/alex-save-config', {
    method: 'POST', signal,
    body: JSON.stringify({ ...preferencesFor(config), assistantId: config.id }),
  }, true, accountId);
}

export async function chatWithCloud(config: AssistantConfig, messages: ChatTurn[], _sensors: { heart_rate: number | null; spo2: number | null }, signal?: AbortSignal): Promise<ConnectedReply & { usage: { cloudVins: number; remaining: number; policyVersion: number; providerUsage: { model: string; inputTokens: number; outputTokens: number; estimatedCostUsd: number | null } } }> {
  const selectedRole = rolePack(config.role.id);
  const response = await request('functions/v1/alex-cloud-chat', {
    method: 'POST',
    signal,
    body: JSON.stringify({
      assistant: { name: config.identity.name, personality: config.identity.personality, style: config.identity.communicationStyle, language: config.profile.language || 'English' },
      profile: config.profile.shareWithCloud ? {
        preferredName: config.profile.preferredName,
        language: config.profile.language,
        interests: config.profile.interests,
        preferences: config.profile.preferences,
        occupation: config.profile.occupation,
        routines: config.profile.routines,
        custom: config.profile.custom.filter((item) => item.value.trim()).map(({ label, value }) => ({ label, value })),
      } : null,
      roleId: config.role.id,
      role: selectedRole ? { id: selectedRole.manifest.id, name: selectedRole.manifest.name, focus: selectedRole.manifest.focus, instructions: selectedRole.instructions } : null,
      roleSettings: Object.fromEntries(Object.entries(config.role.settingsByRole[config.role.id] ?? {}).filter(([, value]) => value.shareWithCloud && value.value.trim()).map(([key, value]) => [key, value.value.trim()])),
      messages: messages.slice(-12),
      requestId: globalThis.crypto.randomUUID(),
    }),
  }, true);
  try { return parseCloudReply(response); }
  catch { throw new SupabaseStudioError(502, 'The cloud service returned an invalid response.', 'INVALID_CLOUD_RESPONSE'); }
}

export async function getAdminAnalytics(period?: string) {
  return request('functions/v1/alex-admin-analytics', { method: 'POST', body: JSON.stringify({ period }) }, true);
}

export async function updateAdminVinPolicy(policy: { policyVersion: number; operationId: string; category: 'local' | 'cloud' | 'zero-essential'; modeId: string | null; modelId?: string; baseVins: number; inputVinsPer1k?: number; outputVinsPer1k?: number; inputUsdPerMillion?: number | null; outputUsdPerMillion?: number | null; essentialZero?: boolean }) {
  return request('functions/v1/alex-admin-update-policy', { method: 'POST', body: JSON.stringify(policy) }, true);
}

export async function updateAnalyticsConsent(status: 'granted' | 'denied', accountId: string) {
  return request('functions/v1/alex-set-analytics-consent', { method: 'POST', body: JSON.stringify({ status }) }, true, accountId);
}

export type MalvinApplication = {
  applicationId: string;
  displayName: string;
  logoReference: string;
  description: string;
  approvedOrigins: string[];
  clientRequirements: Record<string, unknown>;
  supportedRuntimeVersions: string[];
  policies: Array<{
    policyVersion: string;
    approvedCapabilities: Array<{ id: string; name: string; operational: boolean }>;
    requiredPermissions: string[];
    supportedIntelligenceModes: string[];
    offlineCapabilities: Record<string, unknown>;
    executionRestrictions: Record<string, unknown>;
    sensitiveConfirmationRequirements: Record<string, unknown>;
    integrationPolicyDocument: Record<string, unknown>;
  }>;
};

export type MalvinConnection = {
  connectionId: string;
  referenceId: string;
  referenceLink: string;
  connectionName: string;
  applicationId: string;
  applicationName: string;
  logoReference: string;
  status: string;
  installationStatus: string;
  creationDate: string;
  lastActivity: string | null;
  expiresAt: string | null;
  policyVersion: string;
  grantedPermissions: string[];
  optionalPermissions: string[];
  packageGenerationStatus: string;
  installedPackageVersion: string | null;
  packageVersion: string | null;
  packageGeneratedAt: string | null;
  installedAt: string | null;
  selectedVoice: string | null;
  installationLifecycle: string;
};

export async function getMalvinConnectRegistry(accountId: string) {
  return await request('functions/v1/alex-malvin-connect', {
    method: 'POST',
    body: JSON.stringify({ action: 'registry' }),
  }, true, accountId) as { applications: MalvinApplication[] };
}

export async function listMalvinConnections(accountId: string) {
  return await request('functions/v1/alex-malvin-connect', {
    method: 'POST',
    body: JSON.stringify({ action: 'list' }),
  }, true, accountId) as { connections: MalvinConnection[] };
}

export async function createMalvinConnection(accountId: string, values: {
  connectionName: string;
  applicationId: string;
  alexId: string;
  policyVersion: string;
}) {
  return await request('functions/v1/alex-malvin-connect', {
    method: 'POST',
    body: JSON.stringify({ action: 'create', ...values }),
  }, true, accountId) as {
    connectionId: string;
    referenceLink: string;
    apiKey: string;
    apiKeyDisplayOnce: boolean;
    expiresAt: string;
  };
}

export async function rotateMalvinConnection(accountId: string, connectionId: string) {
  return await request('functions/v1/alex-malvin-connect', {
    method: 'POST',
    body: JSON.stringify({ action: 'rotate', connectionId }),
  }, true, accountId) as {
    apiKey: string;
    apiKeyDisplayOnce: boolean;
    expiresAt: string;
    referenceLink: string;
  };
}

export async function updateMalvinConnection(accountId: string, connectionId: string, action: 'suspend' | 'resume' | 'revoke') {
  return await request('functions/v1/alex-malvin-connect', {
    method: 'POST',
    body: JSON.stringify({ action, connectionId }),
  }, true, accountId) as Record<string, unknown>;
}

export async function updateMalvinConnectionPermission(
  accountId: string,
  connectionId: string,
  permission: string,
  enabled: boolean,
) {
  return await request('functions/v1/alex-malvin-connect', {
    method: 'POST',
    body: JSON.stringify({ action: 'permission', connectionId, permission, enabled }),
  }, true, accountId) as { connectionId: string; permission: string; enabled: boolean };
}

export async function generateMalvinAbp(accountId: string, connectionId: string, packageDraft: object) {
  return await request('functions/v1/alex-malvin-connect', {
    method: 'POST',
    body: JSON.stringify({ action: 'generate-package', connectionId, packageDraft }),
  }, true, accountId) as {
    package: Record<string, unknown>;
    packageSha256: string;
    packageVersion: string;
    configurationVersion: number;
    generatedAt: string;
    speechRuntimeStatus: 'not_included';
  };
}
