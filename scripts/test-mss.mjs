import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [sql, edge, exportEdge, cloud, configApi, intelligence, deploy, admin, types, packageBuilder, mpcMigration, mhv, mav, mpc, recognitionDemo, landmarks, mavImage, profiles, profilePanel, packageJson, prepScript, syntheticCard, presentationPolicy] = await Promise.all([
  read('supabase/migrations/20261204120000_malvin_security_system.sql'),
  read('supabase/functions/alex-mss/index.ts'),
  read('supabase/functions/alex-mss-authorized-export/index.ts'),
  read('supabase/functions/alex-cloud-chat/index.ts'),
  read('src/studio/supabase.ts'),
  Promise.all([read('src/pages/assistant/panels/IntelligencePanel.tsx'), read('src/pages/assistant/panels/MhvWorkflow.tsx')]).then(parts => parts.join('\n')),
  read('src/pages/assistant/panels/DeployPanel.tsx'),
  read('src/components/admin/AleXSecurityCentre.tsx'),
  read('src/studio/types.ts'),
  read('src/studio/package.ts'),
  read('supabase/migrations/20261204170000_mss_mpc_beta_agreements.sql'),
  read('src/studio/security/mhv.ts'),
  read('src/studio/security/mav.ts'),
  read('src/studio/security/mpc.ts'),
  Promise.all([read('src/pages/assistant/panels/RecognitionDemo.tsx'), read('src/pages/assistant/panels/useFaceScan.ts')]).then(parts => parts.join('\n')),
  read('src/studio/security/mhv-landmarks.ts'),
  read('src/studio/security/mav-image.ts'),
  read('src/studio/security/mav-profiles/index.ts'),
  read('src/pages/assistant/panels/ProfilePanel.tsx'),
  read('package.json'),
  read('scripts/prepare-mss-recognition.mjs'),
  read('public/mss-recognition/synthetic-id.svg').catch(() => read('src/studio/security/mav-profiles/synthetic/synthetic-id.svg')),
  read('src/studio/security/mss-presentation-policy.ts'),
]);

const tests = [];
function check(name, condition) { assert.ok(condition, name); tests.push(name); }

for (const table of ['mss_mode_policies', 'mss_user_security', 'mss_agreement_acceptances', 'mss_captcha_challenges', 'mss_captcha_rate_limits', 'mss_totp_pending', 'mss_totp_credentials', 'mss_creation_requests', 'mss_security_audit', 'mav_verification_methods', 'mav_verification_sessions', 'mav_verification_attempts', 'mav_rate_limits']) {
  check(`protected table and RLS: ${table}`, sql.includes(`create table if not exists public.${table}`) && sql.includes(`alter table public.${table} enable row level security`));
}
check('MSS tables deny direct client access', /revoke all on public\.mss_mode_policies[\s\S]*?from anon, authenticated/i.test(sql));
check('Security audit trail is append-only', sql.includes('mss_audit_is_append_only') && sql.includes('before update or delete on public.mss_security_audit') && sql.includes('revoke update, delete, truncate on public.mss_security_audit'));
check('Provisional age policies are fail-closed', /\('spindle_0_2',[^\n]*16, false/.test(sql) && /\('spindle_0_3',[^\n]*18, false/.test(sql) && sql.includes("age_verification_status='verified'"));
check('Admin age policy cannot remove age gating from Spindle modes', sql.includes("p_mode_id in ('spindle_0_2','spindle_0_3') and (p_minimum_age is null or p_minimum_age not between 13 and 120)"));
check('No client age approval endpoint exists; result writer is service-only', !/action === ['"](?:age_verify|mav_complete)/i.test(edge) && sql.includes("if auth.role()<>'service_role' then raise exception 'service_role_required'") && !/grant execute on function public\.mav_complete_verification[^;]*to authenticated/i.test(sql));
check('MAV age decision requires approved matching attestation and unexpired method', sql.includes('public.mav_age_eligible') && sql.includes('m.age_assurance_level') === false && sql.includes('m.assurance_level=u.age_assurance_level') && sql.includes('m.method_version=u.age_attestation_method_version') && sql.includes('age_attestation_expires_at>now()') && sql.includes('age_attestation_revoked_at is null'));
check('MAV reuses valid 18+ proof for 16+ and skips repeat verification', /u\.age_verified_level=any\(m\.supported_thresholds\)/.test(sql) && sql.indexOf("if public.mav_age_eligible(v_uid,p.minimum_age) then") < sql.indexOf('if not (p.minimum_age=any(m.supported_thresholds)) then'));
check('MAV verification methods all start unavailable and no evidence is collected', (sql.match(/'method_unavailable',false,null/g) ?? []).length === 3 && sql.includes('"documentUploadEnabled":false') && !edge.includes('mav_submit_evidence'));
check('MAV sessions bind account, MSS session, mode, threshold, method and replay ID', sql.includes('mss_session_id uuid not null') && sql.includes('request_id uuid not null unique') && sql.includes('requested_threshold smallint') && sql.includes('unique index if not exists mav_one_active_session_per_user'));
check('MAV workflow is exposed only through protected server RPCs', edge.includes("'mav_get_my_status'") && edge.includes("'mav_start_verification'") && edge.includes("'mav_cancel_verification'") && sql.includes('public.mav_admin_revoke_attestation(text,text)') && sql.includes('mss_admin_step_up_required'));
check('MAV flow distinguishes unavailable, underage, unable, expiry and cancellation', ['method_unavailable','insufficient_age','unable_to_verify','expired','cancelled','revoked'].every((status) => sql.includes(`'${status}'`) && intelligence.includes(status)));
check('MSS clearance delegates age to MAV and keeps Basic age-free', sql.includes('public.mav_age_eligible(v_uid,p.minimum_age)') && sql.includes("'action','mav'") && /\('basic',[^\n]*null, false/.test(sql));
check('MAV never exposes evidence fields and admin review cannot approve an attestation', !/document_(?:number|image|photo)|raw_ocr|facial_template/i.test(sql) && !edge.includes("action === 'mav_admin_approve'") && admin.includes('mav_admin_revoke'));
check('MPC adds a separate RLS protected versioned agreement registry', mpcMigration.includes('create table if not exists public.mss_policy_documents') && mpcMigration.includes('alter table public.mss_policy_documents enable row level security') && mpcMigration.includes('revoke all on public.mss_policy_documents from public, anon, authenticated'));
check('MPC requires the currently published agreement for both Spindle policies', mpcMigration.includes("('spindle_0_2','spindle-0.2-beta-v1'") && mpcMigration.includes("('spindle_0_3','spindle-0.3-beta-v1'") && /mss_policy_documents[\s\S]*publication_status='published'/.test(mpcMigration) && mpcMigration.includes('agreement_document_not_published'));
check('MPC acceptance uses a current backend version and explicit UI checkbox', mpcMigration.includes('agreement_version=p_version') && intelligence.includes('getMssPolicyDocument(agreementId)') && intelligence.includes('checked={mpcAccepted}') && intelligence.includes('Accept agreement') && !intelligence.includes('Do you accept the current advanced capability agreement?'));
check('MPC admin summary enforces security admin and TOTP step-up', mpcMigration.includes('mss_mpc_admin_summary') && mpcMigration.includes('mss_admin_step_up_required') && edge.includes("action === 'admin_mpc_summary'") && admin.includes('acceptance(s)'));
check('MHV sequence scorer requires randomized ordered actions and rejects multi-face observations', mhv.includes('createMhvChallenge') && mhv.includes('getRandomValues') && mhv.includes('challenge_order_mismatch') && mhv.includes('single_face_required'));
check('MHV browser movement results cannot satisfy a server clearance route', !/action\s*===\s*['"]mhv_(?:complete|verify)/i.test(edge) && /item\.action === 'captcha'/.test(intelligence) && intelligence.includes('Backend CAPTCHA passed') && intelligence.includes('face result is local feedback') && !/mssAction|mav_complete|authorizeMssMode/.test(recognitionDemo));
check('MAV document evaluator is synthetic-only and profiles are disabled', mav.includes('syntheticFixture') && mav.includes('real_document_processing_disabled') && mav.includes('recognitionEnabled: false') && !edge.includes('mav_submit_evidence'));
check('MAV pure logic covers strict name match and threshold date calculation', mav.includes('normalizeOwnerName') && mav.includes('matchOwnerNames') && mav.includes('calculateAge') && mav.includes('minimumAge'));
check('No OCR or image-processing dependency was added to the application runtime', !/from ['"](?:tesseract|@mediapipe|opencv)/i.test(mav + mhv + edge) && !edge.includes('mav_document_upload'));
check('MHV uses real browser camera frames and MediaPipe landmarks in the local demo', recognitionDemo.includes('navigator.mediaDevices.getUserMedia') && recognitionDemo.includes('@mediapipe/tasks-vision') && recognitionDemo.includes('detectForVideo') && recognitionDemo.includes('extractFaceObservation'));
check('MHV camera tracks and model are released on cancellation, completion and unmount', recognitionDemo.includes('track.stop()') && recognitionDemo.includes('landmarkerRef.current?.close()') && recognitionDemo.includes('releaseCamera();') && intelligence.includes('onClick={scan.stopCamera}'));
check('MHV recognition is development-flagged and does not submit success to MSS', intelligence.includes("import.meta.env.DEV && import.meta.env.VITE_MSS_RECOGNITION_DEMO === 'true'") && !/mssAction|mav_complete|authorizeMssMode/.test(recognitionDemo) && intelligence.includes('grants no additional clearance'));
check('MAV runs actual local image processing, template matching and Tesseract OCR', recognitionDemo.includes("import('tesseract.js')") && recognitionDemo.includes('worker.recognize(crop)') && mavImage.includes('matchLogoTemplate') && mavImage.includes('detectDocumentBounds'));
check('MAV demo uses a fictional card, while German official reference profile stays disabled', syntheticCard.includes('NOT VALID ID') && profiles.includes("id: 'de-national-id-unconfigured'") && profiles.includes('enabled: false') && profiles.includes('logoAsset: null'));
check('MAV profile name stays Studio-local and excluded from package/cloud allowlists', types.includes('registeredLegalName') && !/['"]registeredLegalName['"]/.test(packageBuilder.slice(0, 1000)) && !/registeredLegalName/.test(configApi) && profilePanel.includes('VITE_MSS_RECOGNITION_DEMO'));
check('Recognition assets are prepared for development and removed before production build', packageJson.includes('prepare:mss-recognition') && packageJson.includes('prepare-mss-recognition.mjs clean') && prepScript.includes('face_landmarker.task') && prepScript.includes('vision_wasm_internal.wasm'));
check('CAPTCHA expiry and hashed response', edge.includes('Date.now() + 15_000') && edge.includes('answer_digest') && edge.includes('hmacHex'));
check('CAPTCHA server replay, expiry and rate enforcement', sql.includes('c.used_at is not null') && /c\.expires_at\s*<=\s*now\(\)/.test(sql) && sql.includes('captcha_rate_limited') && sql.includes('failure_count'));
check('CAPTCHA UI refreshes after 15 seconds with bounded failures and cleanup',
  intelligence.includes('ok ? 15_000') && intelligence.includes('failures < 3') && intelligence.includes('clearTimeout(timer)'));
check('TOTP is mandatory for Spindle 0.3', /\('spindle_0_3',[^\n]*true, 'spindle-0\.3-advanced-v1'/.test(sql) && /require_totp=case when p_mode_id='spindle_0_3' then true/.test(sql));
check('TOTP uses server replay protection', edge.includes('mss_totp_consume_step') && sql.includes('p_step<=t.last_accepted_step'));
check('Central mode authorization gates config and Cloud Vin reserve', /v_auth := public\.mss_authorize_mode\(p_mode_id\)/.test(sql) && /v_auth := public\.mss_authorize_mode\('spindle_0_3',[\s\S]{0,80}'ongoing'\)/.test(sql));
check('Cloud chat reserves through protected Cloud Vin RPC', cloud.includes("userClient.rpc('alex_reserve_my_cloud_vins'") && sql.includes("raise exception 'mss_clearance_required'"));
check('Assistant export limits and duplicate request IDs are server tracked', sql.includes('assistant_creation_limit') && sql.includes('request_id_reuse') && sql.includes('pg_advisory_xact_lock'));
check('Authorized export authenticates, checks mode, integrity and preserves bytes', exportEdge.includes('authenticatedUser(request)') && exportEdge.includes("'mss_authorize_mode'") && exportEdge.includes('crypto.subtle.digest') && exportEdge.includes('return new Response(bytes'));
check('Export validates exact manifest schema and rejects MSS fields', exportEdge.includes('validManifest(manifest, modeId)') && exportEdge.includes('noMssFields(m)') && exportEdge.includes('exact(identity') && exportEdge.includes('MAX_PACKAGE_BYTES'));
check('Studio calls protected official export for transfer and download', deploy.includes('authorizeOfficialPackageExport') && configApi.includes('x-alex-request-id') && configApi.includes('x-alex-mode-id'));
check('Clearance popup includes individual security workflows', intelligence.includes("item.action === 'captcha'") && intelligence.includes("item.action === 'email'") && intelligence.includes("item.action === 'eligibility'") && intelligence.includes("item.action === 'totp'") && intelligence.includes("item.action === 'agreement'"));
check('Clearance renders a shared versioned policy before backend resolution', presentationPolicy.includes('MSS_PRESENTATION_POLICY_VERSION') && ['basic', 'spindle_0_2', 'spindle_0_3'].every((mode) => presentationPolicy.includes(mode)) && intelligence.includes('getMssPresentationPolicy(clearanceMode)') && intelligence.includes('visibleClearanceRequirements'));
check('Clearance requirements open workflows and retain a return action', intelligence.includes('setActiveRequirementId(item.id)') && intelligence.includes('Back to security requirements') && intelligence.includes('<MhvWorkflow') && intelligence.includes('scope="mav"'));
check('Disconnected MSS keeps requirements visible, offers retry, and does not authorize', intelligence.includes("clearanceConnection === 'unavailable'") && intelligence.includes('Retry backend') && intelligence.includes("clearance?.authorized && clearanceConnection === 'connected'") && intelligence.includes('production clearance stays locked'));
check('Admin Security Centre has permission-gated policy/review calls', admin.includes("mssAction<Centre>('admin_centre')") && admin.includes("'admin_update_policy'") && admin.includes("'admin_review_eligibility'") && sql.includes('viewMssSecurity') && sql.includes('manageMssSecurity') && sql.includes('reviewMssEligibility'));
check('Security Centre returns a bounded pending review queue', sql.includes("'pendingQueue',(select coalesce(jsonb_agg") && sql.includes('limit 100'));
const securityField = /\b(?:mss|captcha|clearance|ageVerification|ageVerificationStatus|totpSecret|securityEntitlement)\s*[?:=]/i;
check('ANTP package types and builder contain no MSS fields', !securityField.test(types) && !securityField.test(packageBuilder));
check('CAPTCHA is raster-only and uses cryptographic randomness', edge.includes('renderSymbolCaptcha') && edge.includes('answerPosition') && edge.includes('MSS_CAPTCHA_HASH_SECRET'));
check('TOTP enrollment binds session/version and has one-use recovery hashes', sql.includes('expected_credential_version') && sql.includes('enrollment_id') && sql.includes('mss_totp_consume_recovery_code') && sql.includes('used_at is null'));
check('TOTP factor replacement is explicit and revokes sessions', edge.includes('totp_replace_begin') && edge.includes('totp_recovery_begin') && sql.includes('replacement_authorized') && sql.includes('revoked_at=now()'));
check('Clearance is scoped to backend security sessions', sql.includes('mss_security_sessions') && sql.includes('captcha_verified_until') && sql.includes('authorised_policy_versions'));
check('Export resource ranges are padded, contiguous and integrity checked', exportEdge.includes('pad4(range.end)') && exportEdge.includes("crypto.subtle.digest('SHA-256', bytes.subarray(dataStart + range.start"));
check('Export request limits do not count repeated assistant exports as new identities', sql.includes("if a.status='draft' then") && sql.includes("set status='active'"));

console.log(`MSS static security contracts: ${tests.length} passed.`);
for (const name of tests) console.log(`  ✓ ${name}`);
console.log('Scope: source-level regression checks only; these do not execute SQL or call a live Firebase/Supabase backend.');
