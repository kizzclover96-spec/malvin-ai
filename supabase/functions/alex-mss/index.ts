import { authenticatedUser, callRpc, clientsForRequest } from '../_shared/rpc.ts';
import { fail, json, readJson, requirePost } from '../_shared/http.ts';
import { randomChallengeId, renderSymbolCaptcha } from '../_shared/captcha-core.ts';
import { encodeBase32, matchingTotpStep } from '../_shared/totp.ts';

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
const encoder = new TextEncoder();
const decoder = new TextDecoder();

async function hmacHex(keyText: string, value: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(keyText), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value)))].map((x) => x.toString(16).padStart(2, '0')).join('');
}
function requiredSecret(name: string) {
  const value = Deno.env.get(name);
  if (!value || value.length < 32) throw Object.assign(new Error(`Backend secret ${name} is not configured.`), { status: 503, code: 'MSS_SECRET_NOT_CONFIGURED' });
  return value;
}
function clientIp(request: Request) {
  // Trust only a gateway-overwritten Cloudflare client-IP header. Never parse X-Forwarded-For.
  const value = request.headers.get('cf-connecting-ip')?.trim() ?? '';
  return value.length <= 45 && /^[0-9a-fA-F:.]+$/.test(value) ? value : '';
}
function verifiedTokenClaims(request: Request): Record<string, unknown> {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const payload = token.split('.')[1];
  if (!payload) throw Object.assign(new Error('A valid authenticated session is required.'), { status: 401, code: 'AUTH_REQUIRED' });
  try { const base64 = payload.replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))) as Record<string, unknown>; }
  catch { throw Object.assign(new Error('Authenticated token claims could not be verified.'), { status: 401, code: 'AUTH_REQUIRED' }); }
}
function requireRecentPrimaryAuth(request: Request) {
  const claims = verifiedTokenClaims(request); const authTime = Number(claims.auth_time);
  if (!Number.isFinite(authTime) || authTime > Date.now() / 1000 + 30 || Date.now() / 1000 - authTime > 300) {
    throw Object.assign(new Error('Reauthenticate to Malvin before changing an authenticator.'), { status: 403, code: 'RECENT_AUTH_REQUIRED' });
  }
}

function totpEncryptionKey() {
  const raw = unb64(requiredSecret('MSS_TOTP_ENCRYPTION_KEY'));
  if (raw.byteLength !== 32) throw Object.assign(new Error('MSS_TOTP_ENCRYPTION_KEY must be base64 for 32 random bytes.'), { status: 503, code: 'MSS_SECRET_NOT_CONFIGURED' });
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function encryptSecret(secret: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12)); const key = await totpEncryptionKey();
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(secret)));
  const packed = new Uint8Array(iv.length + cipher.length); packed.set(iv); packed.set(cipher, iv.length); return b64(packed);
}
async function decryptSecret(ciphertext: string) {
  const packed = unb64(ciphertext); const key = await totpEncryptionKey();
  return decoder.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: packed.slice(0, 12) }, key, packed.slice(12)));
}
function makeRecoveryCodes(count = 10) {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  return Array.from({ length: count }, () => {
    let value = '';
    while (value.length < 20) {
      const byte = crypto.getRandomValues(new Uint8Array(1))[0];
      const limit = Math.floor(256 / alphabet.length) * alphabet.length;
      if (byte < limit) value += alphabet[byte % alphabet.length];
    }
    return value.match(/.{1,5}/g)!.join('-');
  });
}
async function recoveryDigest(uid: string, code: string) {
  const normalized = code.toUpperCase().replace(/-/g, '').replace(/\s/g, '');
  if (!/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{20}$/.test(normalized)) return '';
  return hmacHex(requiredSecret('MSS_RECOVERY_HASH_SECRET'), `${uid}|${normalized}`);
}
Deno.serve(async (request) => {
  try {
    const early = requirePost(request); if (early) return early;
    const body = await readJson(request, 8_000);
    const user = await authenticatedUser(request);
    const uid = user.id;
    const session = await callRpc(request, 'mss_resolve_session') as { sessionId?: string };
    const sessionId = String(session?.sessionId ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(sessionId)) throw Object.assign(new Error('A trusted Malvin security session is required.'), { status: 401, code: 'MSS_SESSION_INVALID' });
    const action = String(body.action ?? '');
    if (action === 'policy') return json(request, { policies: await callRpc(request, 'mss_get_mode_policies') });
    if (action === 'agreement_document') return json(request, await callRpc(request, 'mss_get_policy_document', { p_mode_id: String(body.modeId ?? '') }));
    if (action === 'authorize') {
      const modeId = String(body.modeId ?? '');
      if (!['basic', 'spindle_0_2', 'spindle_0_3'].includes(modeId)) throw Object.assign(new Error('Unknown intelligence mode.'), { status: 400, code: 'INVALID_MODE' });
      const scope = String(body.scope ?? 'select');
      return json(request, await callRpc(request, 'mss_authorize_mode', { p_mode_id: modeId, p_session_id: sessionId, p_scope: scope }));
    }
    if (action === 'captcha_create') {
      const secret = requiredSecret('MSS_CAPTCHA_HASH_SECRET'); const trustedIp = clientIp(request); const ipHash = trustedIp ? await hmacHex(requiredSecret('MSS_IP_HASH_SECRET'), trustedIp) : '';
      const { target, answerPosition, png } = await renderSymbolCaptcha();
      const challengeId = randomChallengeId(); const expiresAt = new Date(Date.now() + 15_000).toISOString();
      const purpose = String(body.purpose ?? 'mode:basic');
      if (!/^mode:(basic|spindle_0_2|spindle_0_3)$/.test(purpose)) throw Object.assign(new Error('Invalid CAPTCHA purpose.'), { status: 400, code: 'INVALID_CAPTCHA_PURPOSE' });
      const digest = await hmacHex(secret, `${challengeId}|${uid}|${purpose}|${answerPosition}`);
      await callRpc(request, 'mss_captcha_issue', { p_user_id: uid, p_session_id: sessionId, p_ip_bucket: ipHash, p_challenge_id: challengeId, p_purpose: purpose, p_answer_digest: digest, p_expires_at: expiresAt }, true);
      return json(request, { challengeId, expiresAt, image: btoa(String.fromCharCode(...png)), target, targetPrompt: `Select the ${target} symbol in the image.`, purpose, alternatives: { kind: 'keyboard_grid', positions: Array.from({ length: 9 }, (_, i) => i + 1) } });
    }
    if (action === 'captcha_verify') {
      const challengeId = String(body.challengeId ?? ''); const position = Number(body.position); const purpose = String(body.purpose ?? '');
      if (!/^[0-9a-f-]{36}$/i.test(challengeId) || !Number.isInteger(position) || position < 1 || position > 9 || !/^mode:(basic|spindle_0_2|spindle_0_3)$/.test(purpose)) return json(request, { verified: false, code: 'INVALID_ANSWER' }, 400);
      const trustedIp = clientIp(request); const ipHash = trustedIp ? await hmacHex(requiredSecret('MSS_IP_HASH_SECRET'), trustedIp) : '';
      const digest = await hmacHex(requiredSecret('MSS_CAPTCHA_HASH_SECRET'), `${challengeId}|${uid}|${purpose}|${position - 1}`);
      return json(request, await callRpc(request, 'mss_captcha_verify', { p_user_id: uid, p_session_id: sessionId, p_ip_bucket: ipHash, p_challenge_id: challengeId, p_purpose: purpose, p_answer_digest: digest }, true));
    }
    if (action === 'captcha_accessible_alternative') {
      const purpose = String(body.purpose ?? '');
      return json(request, await callRpc(request, 'mss_captcha_accessible_alternative', { p_purpose: purpose, p_session_id: sessionId }));
    }
    if (action === 'mav_methods') return json(request, await callRpc(request, 'mav_get_my_status'));
    if (action === 'mav_start') {
      const modeId=String(body.modeId??''); const methodId=String(body.methodId??''); const requestId=String(body.requestId??'');
      if (!['spindle_0_2','spindle_0_3'].includes(modeId) || !['de_eid_age','first_party_document','manual_review'].includes(methodId) || !/^[0-9a-f-]{36}$/i.test(requestId)) throw Object.assign(new Error('Age verification request is invalid.'),{status:400,code:'MAV_REQUEST_INVALID'});
      return json(request,await callRpc(request,'mav_start_verification',{p_mode_id:modeId,p_method_id:methodId,p_request_id:requestId}));
    }
    if (action === 'mav_cancel') {
      const verificationId=String(body.verificationId??'');
      if (!/^[0-9a-f-]{36}$/i.test(verificationId)) throw Object.assign(new Error('Age verification session is invalid.'),{status:400,code:'MAV_SESSION_INVALID'});
      return json(request,await callRpc(request,'mav_cancel_verification',{p_verification_id:verificationId}));
    }
    if (action === 'mav_session') {
      const verificationId=String(body.verificationId??'');
      if (!/^[0-9a-f-]{36}$/i.test(verificationId)) throw Object.assign(new Error('Age verification session is invalid.'),{status:400,code:'MAV_SESSION_INVALID'});
      return json(request,await callRpc(request,'mav_get_verification_status',{p_verification_id:verificationId}));
    }
    if (action === 'mav_admin_revoke') return json(request,await callRpc(request,'mav_admin_revoke_attestation',{p_subject_user_id:String(body.userId??''),p_reason_code:String(body.reasonCode??'')}));
    if (action === 'eligibility_request') return json(request, await callRpc(request, 'mss_request_eligibility_review'));
    if (action === 'agreement_accept') return json(request, await callRpc(request, 'mss_accept_agreement', { p_version: String(body.version ?? '') }));
    if (['totp_begin','totp_replace_begin','totp_recovery_begin'].includes(action)) {
      requireRecentPrimaryAuth(request);
      const { admin } = await clientsForRequest(request);
      const { data: active, error: activeError } = await admin.from('mss_totp_credentials').select('user_id,secret_ciphertext,credential_version,blocked_until').eq('user_id', uid).maybeSingle();
      if (activeError) throw Object.assign(new Error('TOTP status could not be checked.'), { status: 503, code: 'TOTP_STATUS_UNAVAILABLE' });
      const replacing = action !== 'totp_begin';
      if (!replacing && active) throw Object.assign(new Error('An authenticator is already active. Use replacement or recovery.'), { status: 409, code: 'TOTP_FACTOR_EXISTS' });
      if (replacing && !active) throw Object.assign(new Error('No active authenticator can be replaced.'), { status: 409, code: 'TOTP_FACTOR_MISSING' });
      if (action === 'totp_replace_begin' && active?.blocked_until && Date.parse(active.blocked_until) > Date.now()) throw Object.assign(new Error('Authenticator verification is temporarily locked. Use a recovery code if you have lost access to this authenticator.'), { status: 429, code: 'TOTP_LOCKED' });
      let replacementAuthorized = false;
      if (action === 'totp_replace_begin' && active) {
        const oldSecret = await decryptSecret(active.secret_ciphertext); const oldStep = await matchingTotpStep(oldSecret, String(body.code ?? ''));
        if (oldStep === null) { await callRpc(request,'mss_totp_record_failure',{p_user_id:uid,p_enrollment:false},true); throw Object.assign(new Error('The current authenticator code was not accepted.'),{status:403,code:'TOTP_INVALID'}); }
        const confirmed = await callRpc(request,'mss_totp_consume_step',{p_user_id:uid,p_session_id:sessionId,p_step:oldStep,p_scope:'replacement'},true);
        if (!confirmed?.verified) throw Object.assign(new Error('Authenticator replacement was rejected.'),{status:403,code:'TOTP_INVALID'});
        replacementAuthorized = true;
      } else if (action === 'totp_recovery_begin' && active) {
        const digest = await recoveryDigest(uid,String(body.code ?? ''));
        const consumed = digest ? await callRpc(request,'mss_totp_consume_recovery_code',{p_user_id:uid,p_session_id:sessionId,p_code_digest:digest},true) : {consumed:false};
        if (!consumed?.consumed) throw Object.assign(new Error('Recovery code is invalid or has already been used.'),{status:403,code:'TOTP_RECOVERY_REJECTED'});
        replacementAuthorized = true;
      }
      const secret = encodeBase32(crypto.getRandomValues(new Uint8Array(20))); const ciphertext = await encryptSecret(secret);
      const enrollmentId = crypto.randomUUID();
      const { error: clearPendingError } = await admin.from('mss_totp_pending').delete().eq('user_id', uid);
      if (clearPendingError) throw Object.assign(new Error('Previous enrollment could not be invalidated.'), { status: 503, code: 'TOTP_SETUP_FAILED' });
      const { error } = await admin.from('mss_totp_pending').insert({ user_id: uid, session_id: sessionId, enrollment_id: enrollmentId, expected_credential_version: replacing ? Number(active!.credential_version) + 1 : 1, replacement_authorized: replacementAuthorized, secret_ciphertext: ciphertext, expires_at: new Date(Date.now() + 600_000).toISOString(), failed_attempts: 0 });
      if (error) throw Object.assign(new Error(error.message), { status: 503, code: 'TOTP_SETUP_FAILED' });
      const label = encodeURIComponent(`Malvin:${user.email ?? uid}`); const uri = `otpauth://totp/${label}?secret=${secret}&issuer=Malvin&algorithm=SHA1&digits=6&period=30`;
      return json(request, { enrollmentId, secret, otpauthUri: uri, expiresInSeconds: 600, replacement: replacing, instructions: 'Add this key to a TOTP authenticator, then enter its six-digit code. This key is shown once.' });
    }
    if (action === 'totp_enroll_verify' || action === 'totp_verify') {
      const { admin } = await clientsForRequest(request);
      const query = action === 'totp_enroll_verify'
        ? admin.from('mss_totp_pending').select('enrollment_id,secret_ciphertext,expires_at,blocked_until')
        : admin.from('mss_totp_credentials').select('secret_ciphertext,blocked_until');
      const { data: row, error } = await query.eq('user_id', uid).maybeSingle();
      if (error || !row || (row.blocked_until !== null && !(Date.parse(row.blocked_until) <= Date.now()))) throw Object.assign(new Error('TOTP setup or verification is unavailable. Start setup again or wait for the lockout to expire.'), { status: 403, code: 'TOTP_UNAVAILABLE' });
      let enrollmentId: string | undefined;
      if (action === 'totp_enroll_verify') {
        if (!('expires_at' in row) || typeof row.expires_at !== 'string' || !(Date.parse(row.expires_at) > Date.now())) throw Object.assign(new Error('TOTP setup has expired. Start setup again.'), { status: 403, code: 'TOTP_UNAVAILABLE' });
        if (!('enrollment_id' in row) || typeof row.enrollment_id !== 'string' || body.enrollmentId !== row.enrollment_id) throw Object.assign(new Error('This TOTP enrollment is stale. Start setup again.'), { status: 409, code: 'TOTP_ENROLLMENT_STALE' });
        enrollmentId = row.enrollment_id;
      }
      const secret = await decryptSecret(row.secret_ciphertext); const step = await matchingTotpStep(secret, String(body.code ?? ''));
      if (step === null) {
        await callRpc(request, 'mss_totp_record_failure', { p_user_id: uid, p_enrollment: action === 'totp_enroll_verify' }, true);
        return json(request, { verified: false, code: 'TOTP_INVALID' }, 400);
      }
      if (action === 'totp_enroll_verify') {
        const recoveryCodes=makeRecoveryCodes();
        const digests=await Promise.all(recoveryCodes.map((code)=>hmacHex(requiredSecret('MSS_RECOVERY_HASH_SECRET'),`${uid}|${code.replace(/-/g,'')}`)));
        const activated=await callRpc(request,'mss_totp_activate',{p_user_id:uid,p_session_id:sessionId,p_enrollment_id:enrollmentId,p_secret_ciphertext:row.secret_ciphertext,p_step:step,p_recovery_digests:digests},true);
        return json(request,{...activated,recoveryCodes});
      }
      const scope = ['select','admin','replacement'].includes(String(body.scope)) ? String(body.scope) : 'select';
      return json(request, await callRpc(request, 'mss_totp_consume_step', { p_user_id: uid, p_session_id: sessionId, p_step: step, p_scope: scope }, true));
    }
    if (action === 'admin_centre') return json(request, await callRpc(request, 'mss_admin_centre'));
    if (action === 'admin_mpc_summary') return json(request, { agreements: await callRpc(request, 'mss_mpc_admin_summary') });
    if (action === 'admin_update_policy') return json(request, await callRpc(request, 'mss_admin_update_policy', {
      p_mode_id: body.modeId, p_policy_version: body.policyVersion, p_enabled: body.enabled, p_max_assistants: body.maxAssistants,
      p_max_drafts: body.maxDrafts,
      p_minimum_age: body.minimumAge ?? null, p_require_captcha: body.requireCaptcha, p_require_verified_email: body.requireVerifiedEmail,
      p_require_account_eligibility: body.requireAccountEligibility, p_require_totp: body.requireTotp, p_agreement_version: body.agreementVersion ?? null,
    }));
    if (action === 'admin_review_eligibility') return json(request, await callRpc(request, 'mss_admin_review_eligibility', { p_subject_user_id: body.userId, p_status: body.status, p_risk_status: body.riskStatus, p_reason_code: body.reasonCode }));
    if (action === 'admin_account_status') return json(request, await callRpc(request, 'malvin_admin_set_account_status', {
      p_subject_user_id: String(body.userId ?? ''), p_status: body.status,
      p_restrictions: Array.isArray(body.restrictions) ? body.restrictions : null,
      p_reason_code: String(body.reasonCode ?? ''),
    }));
    return json(request, { error: 'Unknown MSS action.', code: 'INVALID_ACTION' }, 400);
  } catch (error) { return fail(request, error); }
});
