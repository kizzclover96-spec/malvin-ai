import { authenticatedUser, clientsForRequest } from '../_shared/rpc.ts';
import { digitalActivationAction } from '../_shared/digital-activation.ts';
import { fail, json, readJson, requirePost } from '../_shared/http.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  canonicalJson,
  signAbpPackage,
  validateAbpDraftShape,
  verifyAbpPackage,
  verifyInstallationAcknowledgement,
  type AbpPackage,
} from '../../../src/studio/abp-contract.ts';
import {
  assertActivationAllowed,
  assertConnectionOwner,
  assertPermissionSubset,
} from '../../../src/studio/malvinConnectSecurity.ts';

function bytesToBase64Url(bytes: Uint8Array) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function arrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function sha256Bytes(value: Uint8Array) {
  const digest = await crypto.subtle.digest('SHA-256', arrayBuffer(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function decodeBase64Url(value: string) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

function base64Url(bytes: Uint8Array) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hmacDeliveryToken(connectionId: string, requestId: string) {
  const secret = Deno.env.get('ABP_DELIVERY_HMAC_KEY') ?? '';
  if (secret.length < 32) throw Object.assign(new Error('ABP delivery is not configured.'), { status: 503, code: 'ABP_DELIVERY_NOT_CONFIGURED' });
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const token = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${connectionId}:${requestId}`));
  return base64Url(new Uint8Array(token));
}

function serviceAdmin() {
  const url = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '');
  const key = Deno.env.get('SUPABASE_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!url || !key) throw Object.assign(new Error('Activation service unavailable.'), { status: 503, code: 'ACTIVATION_UNAVAILABLE' });
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function signingConfiguration() {
  const keyId = Deno.env.get('ABP_SIGNING_KEY_ID') ?? '';
  const key = Deno.env.get('ABP_SIGNING_KEY_PKCS8_B64URL') ?? '';
  const publicKey = Deno.env.get('ABP_SIGNING_KEY_PUBLIC_B64URL') ?? '';
  if (!/^[A-Za-z0-9._-]{8,128}$/.test(keyId) || !key || !/^[A-Za-z0-9_-]{43}$/.test(publicKey)) {
    throw Object.assign(new Error('ABP signing is not configured.'), { status: 503, code: 'ABP_SIGNING_NOT_CONFIGURED' });
  }
  return { keyId, privateKey: decodeBase64Url(key), publicKey };
}

async function assertRegisteredSigner(
  admin: ReturnType<typeof serviceAdmin>,
  keyId: string,
  privateKey: Uint8Array,
  publicKey: string,
) {
  const keyRecord = await admin.from('malvin_abp_signing_keys')
    .select('public_key,status').eq('key_id', keyId).maybeSingle();
  if (keyRecord.error || !keyRecord.data || keyRecord.data.status !== 'active'
    || keyRecord.data.public_key !== publicKey) {
    throw Object.assign(new Error('Configured ABP signing key is not trusted.'), { status: 503, code: 'ABP_SIGNING_KEY_UNTRUSTED' });
  }
  const signer = await crypto.subtle.importKey('pkcs8', arrayBuffer(privateKey), { name: 'Ed25519' }, false, ['sign']);
  const verifier = await crypto.subtle.importKey('raw', arrayBuffer(decodeBase64Url(publicKey)), { name: 'Ed25519' }, false, ['verify']);
  const challenge = new TextEncoder().encode(`malvin-abp-signing-check:${keyId}`);
  const signature = await crypto.subtle.sign({ name: 'Ed25519' }, signer, challenge);
  if (!await crypto.subtle.verify({ name: 'Ed25519' }, verifier, signature, challenge)) {
    throw Object.assign(new Error('Configured ABP signing key pair does not match.'), { status: 503, code: 'ABP_SIGNING_KEY_MISMATCH' });
  }
}

function randomSecret() {
  return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

function publicConnection(
  row: Record<string, unknown>,
  app: Record<string, unknown>,
  policy: Record<string, unknown>,
  packageInfo: Record<string, unknown> = {},
  installInfo: Record<string, unknown> = {},
  grantedPermissions: string[] = [],
) {
  return {
    connectionId: row.connection_id,
    referenceId: row.reference_id,
    referenceLink: (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '')
      ? `${(Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '')}/functions/v1/alex-malvin-connect/activate/${row.reference_id}`
      : '',
    connectionName: row.connection_name,
    applicationId: row.application_id,
    applicationName: app.display_name,
    logoReference: app.logo_reference,
    status: row.status,
    installationStatus: row.installation_status,
    creationDate: row.created_at,
    lastActivity: row.last_activity_at,
    expiresAt: row.expires_at,
    policyVersion: row.policy_version,
    grantedPermissions,
    optionalPermissions: Array.isArray(policy.optional_permissions) ? policy.optional_permissions : [],
    packageGenerationStatus: packageInfo.generation_status ?? 'not_generated',
    installedPackageVersion: row.last_installed_package_version ?? null,
    packageVersion: packageInfo.package_version ?? null,
    packageGeneratedAt: packageInfo.generated_at ?? null,
    installedAt: row.last_installed_at ?? null,
    selectedVoice: packageInfo.voice_reference ?? null,
    installationLifecycle: installInfo.status ?? row.installation_status,
  };
}

Deno.serve(async (request) => {
  try {
    const early = requirePost(request);
    if (early) return early;
    const body = await readJson(request, 16_000);
    const action = typeof body.action === 'string' ? body.action : '';
    const supabaseUrl = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '');

    if (action === 'activate') {
      const referenceId = typeof body.referenceId === 'string' ? body.referenceId : '';
      const applicationId = typeof body.applicationId === 'string' ? body.applicationId : '';
      const apiKey = typeof body.apiKey === 'string' ? body.apiKey : '';
      const requestId = typeof body.requestId === 'string' ? body.requestId : '';
      const installationPublicKey = typeof body.installationPublicKey === 'string' ? body.installationPublicKey : '';
      if (!/^[a-f0-9]{32}$/.test(referenceId)
        || !/^[a-z][a-z0-9]*(\.[a-z0-9][a-z0-9_-]*)+$/.test(applicationId)
        || !/^[A-Za-z0-9_-]{43}$/.test(apiKey)
        || !/^[0-9a-f-]{36}$/i.test(requestId)
        || !/^[A-Za-z0-9_-]{43}$/.test(installationPublicKey)) {
        throw Object.assign(new Error('Invalid activation credentials.'), { status: 401, code: 'INVALID_ACTIVATION_CREDENTIALS' });
      }
      const admin = serviceAdmin();
      const connectionResult = await admin.from('malvin_app_connections')
        .select('connection_id,user_id,alex_id,application_id,policy_version,status,expires_at')
        .eq('reference_id', referenceId).maybeSingle();
      if (connectionResult.error || !connectionResult.data
        || connectionResult.data.application_id !== applicationId
        || connectionResult.data.status === 'revoked'
        || connectionResult.data.status === 'expired'
        || (connectionResult.data.expires_at && Date.parse(connectionResult.data.expires_at) <= Date.now())) {
        throw Object.assign(new Error('Invalid activation credentials.'), { status: 401, code: 'INVALID_ACTIVATION_CREDENTIALS' });
      }
      const appResult = await admin.from('malvin_registered_apps')
        .select('application_id,enabled,approved_origins,supported_runtime_versions')
        .eq('application_id', applicationId).maybeSingle();
      if (appResult.error || !appResult.data || !appResult.data.enabled
        || !Array.isArray(appResult.data.approved_origins)
        || appResult.data.approved_origins.length === 0) {
        throw Object.assign(new Error('Application activation is not enabled.'), { status: 403, code: 'APPLICATION_ACTIVATION_DISABLED' });
      }
      const origin = request.headers.get('origin');
      if (!origin || !appResult.data.approved_origins.includes(origin)) {
        throw Object.assign(new Error('Application origin is not approved.'), { status: 403, code: 'APPLICATION_ORIGIN_NOT_APPROVED' });
      }
      const runtimeVersion = typeof body.runtimeVersion === 'string' ? body.runtimeVersion : '';
      if (!runtimeVersion || !appResult.data.supported_runtime_versions.includes(runtimeVersion)
        || typeof body.clientIdentifier !== 'string' || body.clientIdentifier.length < 8 || body.clientIdentifier.length > 160) {
        throw Object.assign(new Error('Application runtime or client binding is invalid.'), { status: 403, code: 'APPLICATION_CLIENT_INVALID' });
      }
      const verifier = await sha256Hex(apiKey);
      const previous = await admin.from('malvin_installation_deliveries')
        .select('request_id,status,expires_at')
        .eq('connection_id', connectionResult.data.connection_id).eq('request_id', requestId).maybeSingle();
      if (previous.error) throw Object.assign(new Error('Activation state unavailable.'), { status: 503, code: 'ACTIVATION_UNAVAILABLE' });
      const credentialResult = await admin.from('malvin_activation_credentials')
        .select('credential_id,status,expires_at')
        .eq('connection_id', connectionResult.data.connection_id)
        .eq('verifier_sha256', verifier).maybeSingle();
      if (credentialResult.error) throw Object.assign(new Error('Activation credentials unavailable.'), { status: 503, code: 'ACTIVATION_UNAVAILABLE' });
      const activation = assertActivationAllowed({
        requestedApplicationId: applicationId,
        registeredApplicationId: appResult.data.application_id,
        connectionApplicationId: connectionResult.data.application_id,
        connectionStatus: connectionResult.data.status,
        connectionExpiresAt: connectionResult.data.expires_at ? Date.parse(connectionResult.data.expires_at) : null,
        credentialStatus: credentialResult.data?.status ?? 'missing',
        credentialExpiresAt: credentialResult.data ? Date.parse(credentialResult.data.expires_at) : 0,
        now: Date.now(),
        requestId,
        previousRequestId: previous.data?.request_id,
        previousDeliveryStatus: previous.data?.status,
        previousDeliveryExpiresAt: previous.data ? Date.parse(previous.data.expires_at) : undefined,
      });
      const policyResult = await admin.from('malvin_application_policies')
        .select('required_permissions,approved_capabilities')
        .eq('application_id', applicationId).eq('policy_version', connectionResult.data.policy_version)
        .eq('enabled', true).maybeSingle();
      const grantsResult = await admin.from('malvin_permission_grants')
        .select('permission').eq('connection_id', connectionResult.data.connection_id).is('revoked_at', null);
      if (policyResult.error || !policyResult.data || grantsResult.error) {
        throw Object.assign(new Error('Application policy is unavailable.'), { status: 503, code: 'POLICY_UNAVAILABLE' });
      }
      assertPermissionSubset(
        policyResult.data.required_permissions ?? [],
        (grantsResult.data ?? []).map((grant) => grant.permission),
        policyResult.data.required_permissions ?? [],
      );
      const deliveryToken = await hmacDeliveryToken(connectionResult.data.connection_id, requestId);
      const requestedExpiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      const { data: delivery, error: deliveryError } = await admin.rpc('malvin_begin_abp_delivery', {
        p_reference_id: referenceId,
        p_application_id: applicationId,
        p_origin: origin,
        p_runtime_version: runtimeVersion,
        p_client_identifier: body.clientIdentifier,
        p_client_public_key: installationPublicKey,
        p_request_id: requestId,
        p_credential_sha256: verifier,
        p_token_sha256: await sha256Hex(deliveryToken),
        p_expires_at: requestedExpiresAt,
      });
      if (deliveryError) throw Object.assign(new Error(deliveryError.message), { status: 401, code: deliveryError.code ?? 'ACTIVATION_REJECTED' });
      const actualExpiry = String((delivery as Record<string, unknown>).deliveryExpiresAt ?? requestedExpiresAt);
      return json(request, {
        ok: true,
        requestId,
        connectionId: connectionResult.data.connection_id,
        deliveryAuthorization: deliveryToken,
        deliveryAuthorizationExpiresAt: actualExpiry,
        installationId: (delivery as Record<string, unknown>).installationId,
        installationState: 'downloading',
        retry: activation === 'retry',
      });
    }

    if (action === 'package-update-start') {
      const referenceId = typeof body.referenceId === 'string' ? body.referenceId : '';
      const applicationId = typeof body.applicationId === 'string' ? body.applicationId : '';
      const requestId = typeof body.requestId === 'string' ? body.requestId : '';
      const sessionCredential = typeof body.sessionCredential === 'string' ? body.sessionCredential : '';
      const installationId = typeof body.installationId === 'string' ? body.installationId : '';
      const runtimeVersion = typeof body.runtimeVersion === 'string' ? body.runtimeVersion : '';
      const clientIdentifier = typeof body.clientIdentifier === 'string' ? body.clientIdentifier : '';
      if (!/^[a-f0-9]{32}$/.test(referenceId) || !/^[0-9a-f-]{36}$/i.test(requestId)
        || !/^[0-9a-f-]{36}$/i.test(installationId) || !/^[A-Za-z0-9_-]{43}$/.test(sessionCredential)
        || !runtimeVersion || clientIdentifier.length < 8 || clientIdentifier.length > 160) {
        throw Object.assign(new Error('Invalid package update authorization.'), { status: 401, code: 'UPDATE_AUTHORIZATION_INVALID' });
      }
      const admin = serviceAdmin();
      const connection = await admin.from('malvin_app_connections').select('connection_id')
        .eq('reference_id', referenceId).eq('application_id', applicationId).maybeSingle();
      if (connection.error || !connection.data) throw Object.assign(new Error('Connection not found.'), { status: 404, code: 'CONNECTION_NOT_FOUND' });
      const deliveryToken = await hmacDeliveryToken(connection.data.connection_id, requestId);
      const requestedExpiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      const { data, error } = await admin.rpc('malvin_begin_abp_update', {
        p_reference_id: referenceId,
        p_application_id: applicationId,
        p_origin: request.headers.get('origin') ?? '',
        p_runtime_version: runtimeVersion,
        p_client_identifier: clientIdentifier,
        p_installation_id: installationId,
        p_request_id: requestId,
        p_session_sha256: await sha256Hex(sessionCredential),
        p_token_sha256: await sha256Hex(deliveryToken),
        p_expires_at: requestedExpiresAt,
      });
      if (error || !data) throw Object.assign(new Error(error?.message ?? 'Package update denied.'), { status: 401, code: error?.code ?? 'UPDATE_REJECTED' });
      return json(request, {
        ...(data as Record<string, unknown>),
        requestId,
        deliveryAuthorization: deliveryToken,
      });
    }

    if (action === 'package-download') {
      const referenceId = typeof body.referenceId === 'string' ? body.referenceId : '';
      const applicationId = typeof body.applicationId === 'string' ? body.applicationId : '';
      const requestId = typeof body.requestId === 'string' ? body.requestId : '';
      const deliveryToken = typeof body.deliveryAuthorization === 'string' ? body.deliveryAuthorization : '';
      const origin = request.headers.get('origin') ?? '';
      if (!/^[a-f0-9]{32}$/.test(referenceId) || !/^[0-9a-f-]{36}$/i.test(requestId)
        || !/^[A-Za-z0-9_-]{43}$/.test(deliveryToken)) {
        throw Object.assign(new Error('Invalid delivery authorisation.'), { status: 401, code: 'DELIVERY_AUTHORIZATION_INVALID' });
      }
      const admin = serviceAdmin();
      const { data: snapshot, error } = await admin.rpc('malvin_read_abp_delivery', {
        p_reference_id: referenceId,
        p_application_id: applicationId,
        p_origin: origin,
        p_request_id: requestId,
        p_token_sha256: await sha256Hex(deliveryToken),
      });
      if (error || !snapshot) throw Object.assign(new Error(error?.message ?? 'Delivery unavailable.'), { status: 401, code: error?.code ?? 'DELIVERY_REJECTED' });
      const packageObject = (snapshot as Record<string, unknown>).package;
      const packageBytes = new TextEncoder().encode(canonicalJson(packageObject));
      const packageSha256 = await sha256Bytes(packageBytes);
      if (packageSha256 !== (snapshot as Record<string, unknown>).packageSha256) {
        throw Object.assign(new Error('Stored ABP integrity check failed.'), { status: 503, code: 'ABP_STORAGE_INTEGRITY_FAILED' });
      }
      const { data: trustKeys, error: trustError } = await admin.rpc('malvin_registry_abp_trust');
      if (trustError || !Array.isArray(trustKeys)) throw Object.assign(new Error('ABP trust registry unavailable.'), { status: 503, code: 'ABP_TRUST_UNAVAILABLE' });
      const runtimeVersion = String((snapshot as Record<string, unknown>).runtimeVersion ?? '');
      if (!runtimeVersion) throw Object.assign(new Error('Installation runtime is unavailable.'), { status: 503, code: 'RUNTIME_POLICY_UNAVAILABLE' });
      await verifyAbpPackage(packageBytes, trustKeys, {
        applicationId,
        connectionId: String((snapshot as Record<string, unknown>).connectionId),
        referenceId,
        runtimeVersion,
      });
      return new Response(packageBytes, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.malvin.alex-bot-package+json',
          'Cache-Control': 'no-store, private',
          'Content-Disposition': 'attachment; filename="alex.abp"',
          'X-Content-Type-Options': 'nosniff',
          'Access-Control-Allow-Origin': origin,
          'Vary': 'Origin',
        },
      });
    }

    if (action === 'installation-acknowledge') {
      const referenceId = typeof body.referenceId === 'string' ? body.referenceId : '';
      const applicationId = typeof body.applicationId === 'string' ? body.applicationId : '';
      const requestId = typeof body.requestId === 'string' ? body.requestId : '';
      const deliveryToken = typeof body.deliveryAuthorization === 'string' ? body.deliveryAuthorization : '';
      const packageSha256 = typeof body.packageSha256 === 'string' ? body.packageSha256 : '';
      const success = body.success === true;
      if (!/^[a-f0-9]{32}$/.test(referenceId) || !/^[0-9a-f-]{36}$/i.test(requestId)
        || !/^[A-Za-z0-9_-]{43}$/.test(deliveryToken) || !/^[a-f0-9]{64}$/.test(packageSha256)) {
        throw Object.assign(new Error('Invalid installation acknowledgement.'), { status: 400, code: 'INVALID_INSTALLATION_ACK' });
      }
      const admin = serviceAdmin();
      if (success) {
        const owner = await admin.from('malvin_app_connections')
          .select('connection_id,application_id,status').eq('reference_id', referenceId).maybeSingle();
        if (owner.error || !owner.data || owner.data.application_id !== applicationId || owner.data.status === 'revoked') {
          throw Object.assign(new Error('Installation connection is unavailable.'), { status: 403, code: 'INSTALLATION_CONNECTION_REJECTED' });
        }
        const delivery = await admin.from('malvin_installation_deliveries')
          .select('installation_id,package_sha256,status,expires_at')
          .eq('connection_id', owner.data.connection_id).eq('request_id', requestId)
          .eq('token_sha256', await sha256Hex(deliveryToken)).maybeSingle();
        if (delivery.error || !delivery.data || delivery.data.status !== 'staged'
          || delivery.data.package_sha256 !== packageSha256 || Date.parse(delivery.data.expires_at) <= Date.now()) {
          throw Object.assign(new Error('Staged package acknowledgement is invalid.'), { status: 401, code: 'INSTALLATION_ACK_REJECTED' });
        }
        const installation = await admin.from('malvin_installations')
          .select('connection_id,client_public_key,status')
          .eq('installation_id', delivery.data.installation_id).maybeSingle();
        if (installation.error || !installation.data || installation.data.connection_id !== owner.data.connection_id
          || !installation.data.client_public_key || installation.data.status !== 'staged') {
          throw Object.assign(new Error('Installation key binding is invalid.'), { status: 401, code: 'INSTALLATION_KEY_REJECTED' });
        }
        if (!await verifyInstallationAcknowledgement(
          decodeBase64Url(installation.data.client_public_key),
          typeof body.installationSignature === 'string' ? body.installationSignature : '',
          requestId,
          packageSha256,
        )) {
          throw Object.assign(new Error('Installation signature verification proof is invalid.'), { status: 401, code: 'INSTALLATION_SIGNATURE_REJECTED' });
        }
      }
      const sessionSecret = success ? randomSecret() : '';
      const sessionVerifier = success ? await sha256Hex(sessionSecret) : '';
      const sessionExpiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
      const { data, error } = await admin.rpc('malvin_acknowledge_abp_installation', {
        p_reference_id: referenceId,
        p_application_id: applicationId,
        p_origin: request.headers.get('origin') ?? '',
        p_request_id: requestId,
        p_token_sha256: await sha256Hex(deliveryToken),
        p_package_sha256: packageSha256,
        p_session_verifier: sessionVerifier,
        p_session_expires_at: sessionExpiresAt,
        p_success: success,
      });
      if (error) throw Object.assign(new Error(error.message), { status: 401, code: error.code ?? 'INSTALLATION_ACK_REJECTED' });
      return json(request, {
        ...(data as Record<string, unknown>),
        ...(success ? { sessionCredential: sessionSecret, sessionCredentialExpiresAt: sessionExpiresAt } : {}),
      });
    }

    if (action === 'trust-keys') {
      const { data, error } = await serviceAdmin().rpc('malvin_registry_abp_trust');
      if (error) throw Object.assign(new Error('ABP trust registry unavailable.'), { status: 503, code: 'ABP_TRUST_UNAVAILABLE' });
      return json(request, { keys: data ?? [] });
    }

    await authenticatedUser(request, { markSignIn: true });
    if (action === 'activate_digital' || action === 'activation_status') return await digitalActivationAction(request, action, body);

    const { identity, admin, user: userClient } = await clientsForRequest(request);

    if (action === 'permission') {
      const connectionId = typeof body.connectionId === 'string' ? body.connectionId : '';
      const permission = typeof body.permission === 'string' ? body.permission : '';
      if (Object.keys(body).some((key) => !['action', 'connectionId', 'permission', 'enabled'].includes(key))
        || !/^[0-9a-f-]{36}$/i.test(connectionId)
        || !/^[a-z][a-z0-9_.:-]{1,95}$/.test(permission)
        || typeof body.enabled !== 'boolean') {
        throw Object.assign(new Error('Invalid connection permission request.'), { status: 400, code: 'INVALID_CONNECTION_PERMISSION' });
      }
      const { data, error } = await userClient.rpc('malvin_set_connection_permission', {
        p_connection_id: connectionId,
        p_permission: permission,
        p_enabled: body.enabled,
      });
      if (error) throw Object.assign(new Error('The connection permission could not be updated.'), { status: error.code === '42501' ? 403 : 400, code: error.code ?? 'CONNECTION_PERMISSION_FAILED' });
      return json(request, data);
    }

    if (action === 'registry') {
      const { data, error } = await admin.rpc('malvin_registry_public');
      if (error) throw Object.assign(new Error('Registry unavailable.'), { status: 503, code: 'REGISTRY_UNAVAILABLE' });
      return json(request, { applications: data ?? [] });
    }

    if (action === 'list') {
      const connections = await admin.from('malvin_app_connections')
        .select('connection_id,reference_id,user_id,alex_id,application_id,policy_version,connection_name,status,installation_status,last_activity_at,created_at,updated_at,expires_at,last_installed_package_version,last_installed_at')
        .eq('user_id', identity.uid).order('created_at', { ascending: false });
      if (connections.error) throw Object.assign(new Error('Connections unavailable.'), { status: 503, code: 'CONNECTIONS_UNAVAILABLE' });
      const appIds = [...new Set((connections.data ?? []).map((row) => row.application_id))];
      const apps = appIds.length ? await admin.from('malvin_registered_apps')
        .select('application_id,display_name,logo_reference,description').in('application_id', appIds) : { data: [], error: null };
      const policies = appIds.length ? await admin.from('malvin_application_policies')
        .select('application_id,policy_version,required_permissions,optional_permissions').in('application_id', appIds) : { data: [], error: null };
      const grants = connections.data?.length ? await admin.from('malvin_permission_grants')
        .select('connection_id,permission').in('connection_id', connections.data.map((row) => row.connection_id))
        .is('revoked_at', null) : { data: [], error: null };
      const packages = connections.data?.length ? await admin.from('malvin_abp_packages')
        .select('connection_id,package_version,generated_at,generation_status,package_json')
        .in('connection_id', connections.data.map((row) => row.connection_id))
        .order('generated_at', { ascending: false }) : { data: [], error: null };
      const installations = connections.data?.length ? await admin.from('malvin_installations')
        .select('connection_id,status,updated_at')
        .in('connection_id', connections.data.map((row) => row.connection_id))
        .order('updated_at', { ascending: false }) : { data: [], error: null };
      if (apps.error || policies.error || packages.error || installations.error || grants.error) throw Object.assign(new Error('Connection metadata unavailable.'), { status: 503, code: 'CONNECTION_METADATA_UNAVAILABLE' });
      const appById = new Map((apps.data ?? []).map((row) => [row.application_id, row]));
      const policyByKey = new Map((policies.data ?? []).map((row) => [`${row.application_id}:${row.policy_version}`, row]));
      const packageByConnection = new Map<string, Record<string, unknown>>();
      for (const row of packages.data ?? []) if (!packageByConnection.has(row.connection_id)) {
        const document = row.package_json as Record<string, unknown>;
        const speech = document?.speech as Record<string, unknown> | undefined;
        packageByConnection.set(row.connection_id, {
          ...row,
          voice_reference: speech?.voiceReference,
        });
      }
      const installationByConnection = new Map<string, Record<string, unknown>>();
      for (const row of installations.data ?? []) if (!installationByConnection.has(row.connection_id)) installationByConnection.set(row.connection_id, row);
      const grantsByConnection = new Map<string, string[]>();
      for (const row of grants.data ?? []) {
        const permissions = grantsByConnection.get(row.connection_id) ?? [];
        permissions.push(row.permission);
        grantsByConnection.set(row.connection_id, permissions);
      }
      return json(request, {
        connections: (connections.data ?? []).map((row) => publicConnection(
          row,
          appById.get(row.application_id) ?? { display_name: row.application_id, logo_reference: '' },
          policyByKey.get(`${row.application_id}:${row.policy_version}`) ?? { required_permissions: [] },
          packageByConnection.get(row.connection_id),
          installationByConnection.get(row.connection_id),
          grantsByConnection.get(row.connection_id) ?? [],
        )),
      });
    }

    if (action === 'generate-package') {
      const connectionId = typeof body.connectionId === 'string' ? body.connectionId : '';
      if (!/^[0-9a-f-]{36}$/i.test(connectionId)) throw Object.assign(new Error('Invalid connection.'), { status: 400, code: 'INVALID_CONNECTION' });
      const { data: connection, error: connectionError } = await admin.from('malvin_app_connections')
        .select('connection_id,user_id,alex_id,reference_id,application_id,policy_version,status,expires_at')
        .eq('connection_id', connectionId).eq('user_id', identity.uid).maybeSingle();
      if (connectionError || !connection) throw Object.assign(new Error('Connection not found.'), { status: 404, code: 'CONNECTION_NOT_FOUND' });
      assertConnectionOwner(connection.user_id, identity.uid);
      if (connection.status === 'revoked' || connection.status === 'suspended') {
        throw Object.assign(new Error('A package cannot be generated for a suspended or revoked connection.'), { status: 409, code: 'CONNECTION_NOT_AVAILABLE' });
      }
      if (connection.status === 'expired'
        || (connection.expires_at && Date.parse(connection.expires_at) <= Date.now())) {
        throw Object.assign(new Error('A package cannot be generated for an expired connection.'), { status: 409, code: 'CONNECTION_EXPIRED' });
      }
      let draft: unknown;
      try {
        validateAbpDraftShape(body.packageDraft);
        draft = body.packageDraft;
      } catch (error) {
        throw Object.assign(new Error(error instanceof Error ? error.message : 'Invalid ABP draft.'), { status: 400, code: 'INVALID_ABP_DRAFT' });
      }
      const packageDraft = draft as Omit<AbpPackage, 'integrity' | 'signature'>;
      if (packageDraft.identity.alexId !== connection.alex_id
        || packageDraft.identity.ownerBindingId !== connection.connection_id
        || packageDraft.application.applicationId !== connection.application_id
        || packageDraft.connection.referenceId !== connection.reference_id
        || packageDraft.connection.connectionId !== connection.connection_id) {
        throw Object.assign(new Error('ABP identity or connection binding does not match.'), { status: 403, code: 'ABP_BINDING_MISMATCH' });
      }
      const [application, policy, grants] = await Promise.all([
        admin.from('malvin_registered_apps').select('supported_runtime_versions,enabled')
          .eq('application_id', connection.application_id).maybeSingle(),
        admin.from('malvin_application_policies')
          .select('approved_capabilities,required_permissions,enabled')
          .eq('application_id', connection.application_id).eq('policy_version', connection.policy_version).maybeSingle(),
        admin.from('malvin_permission_grants').select('permission')
          .eq('connection_id', connection.connection_id).is('revoked_at', null),
      ]);
      if (application.error || !application.data?.enabled || policy.error || !policy.data?.enabled || grants.error) {
        throw Object.assign(new Error('Application policy is unavailable.'), { status: 503, code: 'POLICY_UNAVAILABLE' });
      }
      if (!application.data.supported_runtime_versions.includes(packageDraft.runtime.minimumVersion)
        || !application.data.supported_runtime_versions.includes(packageDraft.runtime.maximumVersion)) {
        throw Object.assign(new Error('ABP runtime range is not approved by the application registry.'), { status: 403, code: 'ABP_RUNTIME_NOT_APPROVED' });
      }
      const grantNames = grants.data.map((grant) => grant.permission);
      assertPermissionSubset(policy.data.required_permissions ?? [], grantNames, policy.data.required_permissions ?? []);
      const approved = Array.isArray(policy.data.approved_capabilities) ? policy.data.approved_capabilities : [];
      const permittedCapabilities = approved.flatMap((item) => {
        if (!item || typeof item !== 'object' || (item as Record<string, unknown>).operational !== true) return [];
        const id = (item as Record<string, unknown>).id;
        return typeof id === 'string' ? [id] : [];
      });
      const unsigned: Omit<AbpPackage, 'integrity' | 'signature'> = {
        ...packageDraft,
        identity: { alexId: connection.alex_id, ownerBindingId: connection.connection_id },
        application: {
          applicationId: connection.application_id,
          policyVersion: connection.policy_version,
          publicCapabilities: permittedCapabilities,
        },
        connection: {
          connectionId: connection.connection_id,
          referenceId: connection.reference_id,
          installationStatus: 'pending',
          credentialContract: 'delivery_authorization_v1',
        },
      };
      const { keyId, privateKey, publicKey } = signingConfiguration();
      await assertRegisteredSigner(admin, keyId, privateKey, publicKey);
      const signedBytes = await signAbpPackage(unsigned, keyId, privateKey);
      const packageObject = JSON.parse(new TextDecoder().decode(signedBytes)) as AbpPackage;
      const packageSha256 = await sha256Bytes(signedBytes);
      await admin.from('malvin_abp_packages').update({ generation_status: 'superseded' })
        .eq('connection_id', connection.connection_id).eq('generation_status', 'ready');
      const stored = await admin.from('malvin_abp_packages').upsert({
        connection_id: connection.connection_id,
        application_id: connection.application_id,
        policy_version: connection.policy_version,
        package_version: packageObject.packageVersion,
        configuration_version: packageObject.personalisation.configurationVersion,
        package_sha256: packageSha256,
        package_json: packageObject,
        generation_status: 'ready',
      }, { onConflict: 'connection_id,package_sha256' }).select('package_id,generated_at').single();
      if (stored.error || !stored.data) throw Object.assign(new Error('Signed ABP could not be stored for secure delivery.'), { status: 503, code: 'ABP_STORE_FAILED' });
      await admin.from('malvin_connection_events').insert({
        connection_id: connection.connection_id,
        user_id: identity.uid,
        event_type: 'abp_package_generated',
        event_data: { packageVersion: packageObject.packageVersion, packageSha256 },
      });
      return json(request, {
        package: packageObject,
        packageSha256,
        packageVersion: packageObject.packageVersion,
        configurationVersion: packageObject.personalisation.configurationVersion,
        generatedAt: stored.data.generated_at,
        speechRuntimeStatus: 'not_included',
      });
    }

    if (action === 'create') {
      const connectionName = typeof body.connectionName === 'string' ? body.connectionName.trim() : '';
      const applicationId = typeof body.applicationId === 'string' ? body.applicationId : '';
      const alexId = typeof body.alexId === 'string' ? body.alexId : '';
      const policyVersion = typeof body.policyVersion === 'string' ? body.policyVersion : '';
      if (!connectionName || connectionName.length > 80) throw Object.assign(new Error('Invalid connection name.'), { status: 400, code: 'INVALID_CONNECTION_NAME' });
      if (!/^[0-9a-f-]{36}$/i.test(alexId)) throw Object.assign(new Error('A valid Ale-X identity is required.'), { status: 400, code: 'INVALID_ALEX_IDENTITY' });
      const referenceId = [...crypto.getRandomValues(new Uint8Array(16))]
        .map((byte) => byte.toString(16).padStart(2, '0')).join('');
      const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      // Owner identity is the verified server-side Firebase UID only; the request
      // body never supplies an owner. The activation credential is generated and
      // hashed database-side and returned exactly once.
      const { data, error } = await admin.rpc('malvin_create_connection', {
        p_user_id: identity.uid,
        p_connection_name: connectionName,
        p_application_id: applicationId,
        p_alex_id: alexId,
        p_policy_version: policyVersion,
        p_reference_id: referenceId,
        p_expires_at: expiresAt,
      });
      if (error) throw Object.assign(new Error(error.message), { status: error.code === '42501' ? 403 : 400, code: error.code ?? 'CONNECTION_CREATE_FAILED' });
      const result = data as Record<string, unknown>;
      const referenceLink = supabaseUrl
        ? `${supabaseUrl}/functions/v1/alex-malvin-connect/activate/${String(result.referenceId)}`
        : '';
      return json(request, {
        connectionId: result.connectionId,
        referenceLink,
        apiKey: result.activationCredential,
        apiKeyDisplayOnce: true,
        expiresAt: result.expiresAt,
      });
    }

    if (action === 'rotate') {
      const connectionId = typeof body.connectionId === 'string' ? body.connectionId : '';
      if (!/^[0-9a-f-]{36}$/i.test(connectionId)) throw Object.assign(new Error('Invalid connection.'), { status: 400, code: 'INVALID_CONNECTION' });
      const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      // Rotation is a single atomic database operation for the verified owner.
      const { data, error } = await admin.rpc('malvin_rotate_activation_credential', {
        p_user_id: identity.uid,
        p_connection_id: connectionId,
        p_expires_at: expiresAt,
      });
      if (error) throw Object.assign(new Error(error.message), { status: error.code === '42501' ? 403 : error.code === 'P0002' ? 404 : 400, code: error.code ?? 'ROTATION_FAILED' });
      const result = data as Record<string, unknown>;
      return json(request, {
        apiKey: result.activationCredential,
        apiKeyDisplayOnce: true,
        expiresAt: result.expiresAt,
        referenceLink: supabaseUrl && result.referenceId
          ? `${supabaseUrl}/functions/v1/alex-malvin-connect/activate/${String(result.referenceId)}`
          : '',
      });
    }

    if (action === 'suspend' || action === 'resume' || action === 'revoke') {
      const connectionId = typeof body.connectionId === 'string' ? body.connectionId : '';
      if (!/^[0-9a-f-]{36}$/i.test(connectionId)) throw Object.assign(new Error('Invalid connection.'), { status: 400, code: 'INVALID_CONNECTION' });
      // Lifecycle management executes as the authenticated owner; the service client
      // is never used for owner-authorised transitions.
      const { data, error } = await userClient.rpc('malvin_manage_connection', {
        p_connection_id: connectionId,
        p_action: action,
      });
      if (error) throw Object.assign(new Error(error.message), { status: error.code === 'P0002' ? 404 : 400, code: error.code ?? 'CONNECTION_UPDATE_FAILED' });
      return json(request, data);
    }

    throw Object.assign(new Error('Unknown Malvin Connect action.'), { status: 400, code: 'UNKNOWN_ACTION' });
  } catch (error) {
    return fail(request, error);
  }
});
