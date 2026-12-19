import { createClient } from 'npm:@supabase/supabase-js@2';
import { fail, isRecord, json, readJson, requirePost } from '../_shared/http.ts';
import { generateGeminiContent } from '../_shared/gemini.ts';
import {
  canonicalJson,
  signCanonicalDocument,
  verifyAbpPackage,
  verifyDetachedSignature,
  type AbpTrustKey,
} from '../../../src/studio/abp-contract.ts';
import {
  actionResultProofDocument,
  actionTransitionSigningDocument,
  assertCloudReasoningAllowed,
  executeCloudReasoning,
  GEMINI_REASONING_RESPONSE_SCHEMA,
  parseReasoningRequest,
  validateIntegrationPolicy,
  type CloudVinPolicy,
  type ReasoningAction,
  type ReasoningAuthorization,
  type ReasoningRequest,
  type ReasoningServices,
  type ReasoningTurn,
} from '../../../src/studio/malvinReasoning.ts';

const MODEL = Deno.env.get('GEMINI_MODEL') ?? 'gemini-2.5-flash';
const MAX_OUTPUT_TOKENS = 1_024;

function serviceAdmin() {
  const url = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '');
  const key = Deno.env.get('SUPABASE_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!url || !key) throw Object.assign(new Error('Reasoning service is not configured.'), { status: 503, code: 'REASONING_NOT_CONFIGURED' });
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function bearerToken(request: Request) {
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get('authorization') ?? '');
  if (!match) throw Object.assign(new Error('A valid installation session is required.'), { status: 401, code: 'SESSION_REQUIRED' });
  return match[1];
}

async function sha256(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function decodeBase64Url(value: string) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

function backendError(error: { code?: string } | null, fallback: string) {
  if (error?.code === '23505') {
    return Object.assign(new Error('This request or action has already been processed.'), { status: 409, code: 'IDEMPOTENT_REPLAY' });
  }
  if (error?.code === '53300') {
    return Object.assign(new Error('The installation is sending requests too quickly.'), { status: 429, code: 'RATE_LIMITED' });
  }
  if (error?.code === '42501') {
    return Object.assign(new Error('The installation is not authorized for this operation.'), { status: 403, code: 'INSTALLATION_NOT_AUTHORIZED' });
  }
  if (error?.code === 'P0002') {
    return Object.assign(new Error('Required reasoning configuration is unavailable.'), { status: 503, code: fallback });
  }
  return Object.assign(new Error('The reasoning service could not validate this installation.'), { status: 503, code: fallback });
}

function parseAuthorization(data: unknown, request: ReasoningRequest): ReasoningAuthorization {
  if (!isRecord(data) || typeof data.userId !== 'string' || typeof data.alexId !== 'string'
    || typeof data.connectionId !== 'string' || typeof data.installationId !== 'string'
    || data.installationId !== request.installationId
    || typeof data.applicationId !== 'string' || typeof data.policyVersion !== 'string'
    || typeof data.intelligenceModeId !== 'string' || !Array.isArray(data.permissions)
    || data.permissions.some((permission) => typeof permission !== 'string')) {
    throw Object.assign(new Error('The installation authorization record is invalid.'), { status: 503, code: 'INSTALLATION_AUTHORIZATION_INVALID' });
  }
  const authorization: ReasoningAuthorization = {
    userId: data.userId,
    alexId: data.alexId,
    connectionId: data.connectionId,
    installationId: data.installationId,
    applicationId: data.applicationId,
    policyVersion: data.policyVersion,
    intelligenceModeId: data.intelligenceModeId,
    activePermissions: data.permissions,
  };
  if (data.replayed === true) {
    if (!isRecord(data.response)) {
      throw Object.assign(new Error('The saved request response is invalid.'), { status: 503, code: 'REQUEST_REPLAY_INVALID' });
    }
    authorization.replayResponse = data.response;
  }
  return authorization;
}

function createReasoningServices(token: string): ReasoningServices {
  const admin = serviceAdmin();
  const sessionSha256Promise = sha256(token);
  return {
    async authorize(reasoningRequest, requestSha256) {
      const { data, error } = await admin.rpc('malvin_begin_reasoning_request', {
        p_session_sha256: await sessionSha256Promise,
        p_installation_id: reasoningRequest.installationId,
        p_request_id: reasoningRequest.requestId,
        p_request_sha256: requestSha256,
        p_interaction_kind: reasoningRequest.interaction.kind,
      });
      if (error || !data) throw backendError(error, 'INSTALLATION_AUTHORIZATION_UNAVAILABLE');
      return parseAuthorization(data, reasoningRequest);
    },
    async integrationPolicy(authorization) {
      const { data, error } = await admin.from('malvin_application_policies')
        .select('application_id,policy_version,private_system_instructions,supported_intelligence_modes,required_permissions,optional_permissions,approved_capabilities,integration_policy_document,enabled')
        .eq('application_id', authorization.applicationId)
        .eq('policy_version', authorization.policyVersion)
        .eq('enabled', true)
        .maybeSingle();
      if (error || !data) throw Object.assign(new Error('The application integration policy is unavailable.'), { status: 503, code: 'APPLICATION_POLICY_UNAVAILABLE' });
      const document = data.integration_policy_document;
      if (!isRecord(document)) throw Object.assign(new Error('The application integration policy is invalid.'), { status: 503, code: 'APPLICATION_POLICY_INVALID' });
      const policy = validateIntegrationPolicy({
        applicationId: data.application_id,
        policyVersion: data.policy_version,
        privateSystemInstructions: data.private_system_instructions,
        supportedModes: data.supported_intelligence_modes,
        requiredPermissions: data.required_permissions,
        optionalPermissions: data.optional_permissions,
        approvedCapabilities: data.approved_capabilities,
        ...document,
      });
      assertCloudReasoningAllowed(
        authorization.intelligenceModeId,
        policy,
        authorization.activePermissions,
      );
      return policy;
    },
    async assistantPackage(authorization) {
      const { data: installation, error: installationError } = await admin.from('malvin_installations')
        .select('runtime_version,status')
        .eq('installation_id', authorization.installationId)
        .eq('connection_id', authorization.connectionId)
        .maybeSingle();
      if (installationError || !installation || installation.status !== 'installed' || !installation.runtime_version) {
        throw Object.assign(new Error('The installed runtime is unavailable.'), { status: 403, code: 'INSTALLATION_UNAVAILABLE' });
      }
      const { data: connection, error: connectionError } = await admin.from('malvin_app_connections')
        .select('reference_id,status,last_installed_package_version')
        .eq('connection_id', authorization.connectionId)
        .eq('user_id', authorization.userId)
        .maybeSingle();
      if (connectionError || !connection || connection.status !== 'active') {
        throw Object.assign(new Error('The application connection is unavailable.'), { status: 403, code: 'CONNECTION_UNAVAILABLE' });
      }
      const { data: rows, error } = await admin.from('malvin_abp_packages')
        .select('package_json,package_sha256')
        .eq('connection_id', authorization.connectionId)
        .eq('application_id', authorization.applicationId)
        .eq('generation_status', 'ready')
        .order('generated_at', { ascending: false })
        .limit(1);
      if (error || !rows?.length || !isRecord(rows[0].package_json)) {
        throw Object.assign(new Error('A current signed Ale-X package is unavailable.'), { status: 409, code: 'ABP_NOT_READY' });
      }
      const { data: keys, error: keyError } = await admin.rpc('malvin_registry_abp_trust');
      if (keyError || !Array.isArray(keys)) {
        throw Object.assign(new Error('The package trust registry is unavailable.'), { status: 503, code: 'ABP_TRUST_UNAVAILABLE' });
      }
      const bytes = new TextEncoder().encode(canonicalJson(rows[0].package_json));
      if (await sha256(new TextDecoder().decode(bytes)) !== rows[0].package_sha256) {
        throw Object.assign(new Error('The stored Ale-X package failed integrity validation.'), { status: 503, code: 'ABP_STORAGE_INTEGRITY_FAILED' });
      }
      try {
        const verified = await verifyAbpPackage(bytes, keys as AbpTrustKey[], {
          applicationId: authorization.applicationId,
          connectionId: authorization.connectionId,
          referenceId: connection.reference_id,
          runtimeVersion: installation.runtime_version,
        });
        if (verified.application.policyVersion !== authorization.policyVersion
          || verified.packageVersion !== connection.last_installed_package_version) {
          throw new Error('Package policy or installation status mismatch.');
        }
        return verified;
      } catch {
        throw Object.assign(new Error('The stored Ale-X package failed signature or binding validation.'), { status: 503, code: 'ABP_VERIFICATION_FAILED' });
      }
    },
    async conversation(authorization, conversationId) {
      const sessionSha256 = await sessionSha256Promise;
      const { data: conversation, error: conversationError } = await admin.rpc('malvin_ensure_reasoning_conversation', {
        p_session_sha256: sessionSha256,
        p_installation_id: authorization.installationId,
        p_conversation_id: conversationId,
      });
      if (conversationError || !isRecord(conversation) || conversation.conversationId !== conversationId
        || typeof conversation.historyEnabled !== 'boolean') {
        throw backendError(conversationError, 'CONVERSATION_UNAVAILABLE');
      }
      if (!conversation.historyEnabled) return { historyEnabled: false, history: [] };
      const { data, error } = await admin.rpc('malvin_read_reasoning_history', {
        p_session_sha256: sessionSha256,
        p_installation_id: authorization.installationId,
        p_conversation_id: conversationId,
      });
      if (error || !Array.isArray(data)) throw backendError(error, 'CONVERSATION_HISTORY_UNAVAILABLE');
      const history: ReasoningTurn[] = data.map((item) => {
        if (!isRecord(item) || (item.role !== 'user' && item.role !== 'assistant')
          || typeof item.text !== 'string' || item.text.length > 12_000) {
          throw Object.assign(new Error('Stored conversation history is invalid.'), { status: 503, code: 'CONVERSATION_HISTORY_INVALID' });
        }
        if (item.role === 'assistant') return { role: 'assistant', text: item.text };
        return { role: 'user', text: item.text };
      });
      return { historyEnabled: true, history };
    },
    async completedActionResults(authorization, conversationId) {
      const { data, error } = await admin.from('malvin_reasoning_actions')
        .select('action_id,capability_id,result,error_code,status')
        .eq('installation_id', authorization.installationId)
        .eq('connection_id', authorization.connectionId)
        .eq('conversation_id', conversationId)
        .eq('status', 'completed')
        .order('updated_at', { ascending: false })
        .limit(8);
      if (error) throw Object.assign(new Error('Application action results are unavailable.'), { status: 503, code: 'ACTION_RESULTS_UNAVAILABLE' });
      return (data ?? []).map((item) => ({
        actionId: item.action_id,
        capability: item.capability_id,
        status: item.status,
        result: item.result,
        errorCode: item.error_code,
      }));
    },
    async cloudVinPolicy(authorization): Promise<CloudVinPolicy> {
      if (!Deno.env.get('GEMINI_API_KEY')?.trim()) {
        throw Object.assign(new Error('Cloud reasoning is not configured.'), { status: 503, code: 'CLOUD_PROVIDER_UNAVAILABLE' });
      }
      const { data, error } = await admin.from('alex_vin_policies')
        .select('policy_version,category,mode_id,model_id,base_vins,input_vins_per_1k,output_vins_per_1k,input_usd_per_million,output_usd_per_million')
        .eq('operation_id', 'cloud_conversation')
        .eq('mode_id', authorization.intelligenceModeId)
        .eq('model_id', MODEL)
        .eq('category', 'cloud')
        .eq('active', true)
        .order('policy_version', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error || !data || data.mode_id !== 'spindle_0_3') {
        throw Object.assign(new Error('No active Cloud Vin policy is configured for this mode and provider.'), { status: 503, code: 'CLOUD_POLICY_UNAVAILABLE' });
      }
      return {
        policyVersion: Number(data.policy_version),
        modelId: data.model_id,
        baseVins: Number(data.base_vins),
        inputVinsPer1k: Number(data.input_vins_per_1k),
        outputVinsPer1k: Number(data.output_vins_per_1k),
        inputUsdPerMillion: data.input_usd_per_million === null ? null : Number(data.input_usd_per_million),
        outputUsdPerMillion: data.output_usd_per_million === null ? null : Number(data.output_usd_per_million),
      };
    },
    async reserveCloudVins(authorization, requestId, estimateInputTokens, maxOutputTokens, policy) {
      const reservedVins = Math.max(0, Math.ceil(
        policy.baseVins
        + Math.ceil(estimateInputTokens / 1_000) * policy.inputVinsPer1k
        + Math.ceil(maxOutputTokens / 1_000) * policy.outputVinsPer1k,
      ));
      if (reservedVins < 1 || reservedVins > 60_000) {
        throw Object.assign(new Error('The Cloud Vin estimate exceeds the configured request limit.'), { status: 402, code: 'CLOUD_ALLOWANCE_EXHAUSTED' });
      }
      const { data, error } = await admin.rpc('alex_reserve_connect_cloud_vins', {
        p_session_sha256: await sessionSha256Promise,
        p_installation_id: authorization.installationId,
        p_connection_id: authorization.connectionId,
        p_request_id: requestId,
        p_estimated_vins: reservedVins,
        p_policy_version: policy.policyVersion,
        p_model_id: policy.modelId,
      });
      if (error || !isRecord(data)) throw backendError(error, 'CLOUD_RESERVATION_UNAVAILABLE');
      if (data.ok !== true) {
        const code = data.code === 'IDEMPOTENT_REPLAY' ? 'IDEMPOTENT_REPLAY' : 'CLOUD_ALLOWANCE_EXHAUSTED';
        throw Object.assign(new Error(code === 'IDEMPOTENT_REPLAY'
          ? 'This cloud request was already accepted or is being processed.'
          : 'The monthly Cloud Vin allowance is exhausted.'), { status: code === 'IDEMPOTENT_REPLAY' ? 409 : 402, code });
      }
      return {
        ...policy,
        reservedVins,
        remaining: Number(data.remaining ?? 0),
      };
    },
    async verifyCloudAuthorization(authorization, requestId) {
      const { data, error } = await admin.rpc('malvin_assert_cloud_reasoning_live', {
        p_session_sha256: await sessionSha256Promise,
        p_installation_id: authorization.installationId,
        p_connection_id: authorization.connectionId,
        p_request_id: requestId,
      });
      if (error || data !== true) throw backendError(error, 'CLOUD_AUTHORIZATION_REVOKED');
    },
    async generate({ model, systemInstruction, contents, signal }) {
      const result = await generateGeminiContent({
        apiKey: Deno.env.get('GEMINI_API_KEY') ?? '',
        model,
        systemInstruction,
        contents,
        generationConfig: {
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          temperature: 0.3,
          responseMimeType: 'application/json',
          responseSchema: GEMINI_REASONING_RESPONSE_SCHEMA,
        },
        signal,
      });
      const candidates = result.candidates;
      if (!Array.isArray(candidates) || !isRecord(candidates[0]) || !isRecord(candidates[0].content)
        || !Array.isArray(candidates[0].content.parts)) {
        throw Object.assign(new Error('Cloud reasoning returned no structured response.'), { status: 502, code: 'EMPTY_CLOUD_REPLY' });
      }
      const structuredText = candidates[0].content.parts
        .filter((part: unknown): part is Record<string, unknown> => isRecord(part) && typeof part.text === 'string')
        .map((part: Record<string, unknown>) => part.text as string).join('');
      if (!structuredText.trim()) throw Object.assign(new Error('Cloud reasoning returned no structured response.'), { status: 502, code: 'EMPTY_CLOUD_REPLY' });
      const usage = isRecord(result.usageMetadata) ? result.usageMetadata : {};
      return {
        structuredText,
        inputTokens: Number.isSafeInteger(usage.promptTokenCount) ? Number(usage.promptTokenCount) : null,
        outputTokens: Number.isSafeInteger(usage.candidatesTokenCount) ? Number(usage.candidatesTokenCount) : null,
      };
    },
    async createActions(authorization, requestId, conversationId, drafts) {
      if (!drafts.length) return [];
      const keyId = Deno.env.get('ABP_SIGNING_KEY_ID') ?? '';
      const privateKeyBase64 = Deno.env.get('ABP_SIGNING_KEY_PKCS8_B64URL') ?? '';
      const publicKey = Deno.env.get('ABP_SIGNING_KEY_PUBLIC_B64URL') ?? '';
      if (!/^[A-Za-z0-9._-]{8,128}$/.test(keyId) || !privateKeyBase64
        || !/^[A-Za-z0-9_-]{43}$/.test(publicKey)) {
        throw Object.assign(new Error('Signed application actions are not configured.'), { status: 503, code: 'ACTION_SIGNING_UNAVAILABLE' });
      }
      const signer = await admin.from('malvin_abp_signing_keys')
        .select('public_key,status,not_before,not_after').eq('key_id', keyId).maybeSingle();
      const now = Date.now();
      if (signer.error || !signer.data || signer.data.status !== 'active' || signer.data.public_key !== publicKey
        || Date.parse(signer.data.not_before) > now
        || (signer.data.not_after !== null && Date.parse(signer.data.not_after) <= now)) {
        throw Object.assign(new Error('The action signing key is not trusted.'), { status: 503, code: 'ACTION_SIGNING_KEY_UNTRUSTED' });
      }
      const privateKey = decodeBase64Url(privateKeyBase64);
      const challenge = new TextEncoder().encode(`malvin-abp-signing-check:${keyId}`);
      const privateCryptoKey = await crypto.subtle.importKey('pkcs8', arrayBuffer(privateKey), { name: 'Ed25519' }, false, ['sign']);
      const signature = await crypto.subtle.sign({ name: 'Ed25519' }, privateCryptoKey, challenge);
      const publicCryptoKey = await crypto.subtle.importKey('raw', arrayBuffer(decodeBase64Url(publicKey)), { name: 'Ed25519' }, false, ['verify']);
      if (!await crypto.subtle.verify({ name: 'Ed25519' }, publicCryptoKey, signature, challenge)) {
        throw Object.assign(new Error('The action signing key pair does not match.'), { status: 503, code: 'ACTION_SIGNING_KEY_MISMATCH' });
      }
      const expiresAt = new Date(Date.now() + 2 * 60 * 1000).toISOString();
      const actionsToStore: Array<Record<string, unknown>> = [];
      const signedActions: ReasoningAction[] = [];
      for (const draft of drafts) {
        const payload = {
          schemaVersion: 1 as const,
          actionId: crypto.randomUUID(),
          capability: draft.capability,
          parameters: draft.parameters,
          applicationId: authorization.applicationId,
          connectionId: authorization.connectionId,
          installationId: authorization.installationId,
          conversationId,
          confirmationRequired: draft.confirmationRequired,
          status: (draft.confirmationRequired ? 'awaiting_confirmation' : 'proposed') as ReasoningAction['status'],
          expiresAt,
        };
        const signatureFields = await signCanonicalDocument(payload, keyId, privateKey);
        signedActions.push({ ...payload, ...signatureFields });
        actionsToStore.push({
          actionId: payload.actionId,
          capability: draft.capability,
          requiredPermission: draft.requiredPermission,
          parameters: draft.parameters,
          confirmationRequired: draft.confirmationRequired,
          status: payload.status,
          expiresAt,
        });
      }
      const { data, error } = await admin.rpc('malvin_create_reasoning_actions', {
        p_session_sha256: await sessionSha256Promise,
        p_installation_id: authorization.installationId,
        p_request_id: requestId,
        p_conversation_id: conversationId,
        p_actions: actionsToStore,
      });
      if (error || data !== true) throw backendError(error, 'ACTION_STORE_FAILED');
      return signedActions;
    },
    async settleCloudVins(authorization, requestId, policy, actualVins, inputTokens, outputTokens, costUsd, costStatus) {
      const { data, error } = await admin.rpc('alex_finalize_cloud_vins', {
        p_request_id: requestId,
        p_user_id: authorization.userId,
        p_actual_vins: actualVins,
        p_policy_version: policy.policyVersion,
        p_model_id: policy.modelId,
        p_input_tokens: inputTokens,
        p_output_tokens: outputTokens,
        p_cost_usd: costUsd,
        p_cost_status: costStatus,
      });
      if (error || !isRecord(data) || data.ok !== true) {
        throw Object.assign(new Error('Cloud usage could not be settled in the Malvin ledger.'), { status: 503, code: 'CLOUD_SETTLEMENT_FAILED' });
      }
      return { remaining: Number(data.remaining ?? 0) };
    },
    async saveConversationTurn(authorization, conversationId, userText, assistantText) {
      const { error } = await admin.rpc('malvin_save_reasoning_turn', {
        p_session_sha256: await sessionSha256Promise,
        p_installation_id: authorization.installationId,
        p_conversation_id: conversationId,
        p_user_text: userText,
        p_assistant_text: assistantText,
      });
      if (error) throw backendError(error, 'CONVERSATION_HISTORY_STORE_FAILED');
    },
    async finishRequest(authorization, requestId, status, response) {
      const { error } = await admin.rpc('malvin_finish_reasoning_request', {
        p_session_sha256: await sessionSha256Promise,
        p_installation_id: authorization.installationId,
        p_request_id: requestId,
        p_status: status,
        p_response: response ?? null,
      });
      if (error) throw Object.assign(new Error('The request lifecycle could not be finalized.'), { status: 503, code: 'REQUEST_FINALIZATION_FAILED' });
    },
  };
}

function arrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

async function installationPublicKey(admin: ReturnType<typeof serviceAdmin>, installationId: string) {
  const { data, error } = await admin.from('malvin_installations')
    .select('client_public_key,status').eq('installation_id', installationId).maybeSingle();
  if (error || !data || data.status !== 'installed' || !data.client_public_key) {
    throw Object.assign(new Error('The installed application key is unavailable.'), { status: 403, code: 'INSTALLATION_KEY_UNAVAILABLE' });
  }
  return decodeBase64Url(data.client_public_key);
}

async function actionLifecycle(request: Request, body: Record<string, unknown>, operation: 'confirm' | 'start' | 'cancel' | 'result') {
  const allowedFields = new Set([
    'action', 'installationId', 'actionId', 'requestId', 'sentAt', 'installationSignature',
    ...(operation === 'confirm' ? ['confirmed'] : []),
    ...(operation === 'result' ? ['status', 'result', 'errorCode'] : []),
  ]);
  if (Object.keys(body).some((key) => !allowedFields.has(key))) {
    throw Object.assign(new Error('Unexpected fields in application action request.'), { status: 400, code: 'INVALID_ACTION_PROOF' });
  }
  const installationId = typeof body.installationId === 'string' ? body.installationId : '';
  const actionId = typeof body.actionId === 'string' ? body.actionId : '';
  const requestId = typeof body.requestId === 'string' ? body.requestId : '';
  const sentAt = body.sentAt;
  const proof = typeof body.installationSignature === 'string' ? body.installationSignature : '';
  if (!/^[0-9a-f-]{36}$/i.test(installationId) || !/^[0-9a-f-]{36}$/i.test(actionId)
    || !/^[0-9a-f-]{36}$/i.test(requestId) || typeof sentAt !== 'number'
    || !Number.isSafeInteger(sentAt) || Math.abs(Date.now() - sentAt) > 120_000) {
    throw Object.assign(new Error('Invalid application action proof.'), { status: 400, code: 'INVALID_ACTION_PROOF' });
  }
  const admin = serviceAdmin();
  const publicKey = await installationPublicKey(admin, installationId);
  let result: unknown = null;
  let resultSha256: string | null = null;
  let errorCode: string | null = null;
  let confirmed: boolean | null = null;
  let proofPayload: string;
  if (operation === 'result') {
    if (!['completed', 'failed', 'cancelled'].includes(String(body.status))
      || !Object.hasOwn(body, 'result') || !isRecord(body.result)
      || new TextEncoder().encode(canonicalJson(body.result)).byteLength > 8_000) {
      throw Object.assign(new Error('The application action result is invalid.'), { status: 400, code: 'INVALID_ACTION_RESULT' });
    }
    const status = body.status as 'completed' | 'failed' | 'cancelled';
    result = body.result;
    errorCode = typeof body.errorCode === 'string' && /^[A-Z0-9_.-]{1,80}$/.test(body.errorCode)
      ? body.errorCode : status === 'completed' ? null : status === 'cancelled' ? 'CANCELLED' : 'APPLICATION_ACTION_FAILED';
    const resultDocument = { status, result, errorCode };
    resultSha256 = await sha256(canonicalJson(resultDocument));
    proofPayload = actionResultProofDocument(actionId, status, resultSha256, requestId, sentAt, errorCode);
    confirmed = status === 'completed';
  } else {
    if (operation === 'confirm' && typeof body.confirmed !== 'boolean') {
      throw Object.assign(new Error('An explicit confirmation decision is required.'), { status: 400, code: 'ACTION_CONFIRMATION_REQUIRED' });
    }
    confirmed = operation === 'confirm' ? body.confirmed as boolean : null;
    proofPayload = actionTransitionSigningDocument(actionId, operation, requestId, sentAt, await sha256(String(confirmed)));
  }
  if (!await verifyDetachedSignature(publicKey, proofPayload, proof)) {
    throw Object.assign(new Error('The action request was not signed by its installed application.'), { status: 401, code: 'ACTION_INSTALLATION_PROOF_INVALID' });
  }
  const { data, error } = await admin.rpc('malvin_transition_reasoning_action', {
    p_session_sha256: await sha256(bearerToken(request)),
    p_installation_id: installationId,
    p_action_id: actionId,
    p_operation: operation,
    p_confirmed: confirmed,
    p_result: result,
    p_result_sha256: resultSha256,
    p_error_code: errorCode,
  });
  if (error || !isRecord(data)) throw backendError(error, 'ACTION_TRANSITION_REJECTED');
  return json(request, data);
}

Deno.serve(async (request) => {
  try {
    const early = requirePost(request);
    if (early) return early;
    const body = await readJson(request, 32_000);
    const action = typeof body.action === 'string' ? body.action : '';
    if (action === 'conversation-delete') {
      const installationId = typeof body.installationId === 'string' ? body.installationId : '';
      const conversationId = typeof body.conversationId === 'string' ? body.conversationId : '';
      if (Object.keys(body).some((key) => !['action', 'installationId', 'conversationId'].includes(key))
        || !/^[0-9a-f-]{36}$/i.test(installationId) || !/^[0-9a-f-]{36}$/i.test(conversationId)) {
        throw Object.assign(new Error('Invalid conversation deletion request.'), { status: 400, code: 'INVALID_CONVERSATION_DELETE' });
      }
      const { data, error } = await serviceAdmin().rpc('malvin_delete_reasoning_conversation', {
        p_session_sha256: await sha256(bearerToken(request)),
        p_installation_id: installationId,
        p_conversation_id: conversationId,
      });
      if (error || data !== true) throw backendError(error, 'CONVERSATION_DELETE_REJECTED');
      return json(request, { deleted: true, conversationId });
    }
    if (action === 'action-confirm') return actionLifecycle(request, body, 'confirm');
    if (action === 'action-start') return actionLifecycle(request, body, 'start');
    if (action === 'action-cancel') return actionLifecycle(request, body, 'cancel');
    if (action === 'action-result') return actionLifecycle(request, body, 'result');
    if (action) throw Object.assign(new Error('Unknown reasoning operation.'), { status: 400, code: 'UNKNOWN_REASONING_OPERATION' });

    const reasoningRequest = parseReasoningRequest(body);
    const token = bearerToken(request);
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(25_000)]);
    const result = await executeCloudReasoning(
      reasoningRequest,
      createReasoningServices(token),
      signal,
    );
    return json(request, result);
  } catch (error) {
    return fail(request, error);
  }
});
