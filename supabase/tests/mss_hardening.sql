-- Run only against an isolated Supabase test database after applying migrations:
--   supabase test db
-- These checks exercise installed PostgreSQL catalog state and protected grants.
begin;
select no_plan();

select ok(to_regclass('public.mss_security_sessions') is not null, 'security session table exists');
select ok(to_regclass('public.mss_mode_policies') is not null, 'mode policy table exists');
select ok(to_regclass('public.mss_user_security') is not null, 'account security table exists');
select ok(to_regclass('public.mss_captcha_challenges') is not null, 'CAPTCHA challenge table exists');
select ok(to_regclass('public.mss_captcha_rate_limits') is not null, 'CAPTCHA rate table exists');
select ok(to_regclass('public.mss_totp_pending') is not null, 'pending TOTP enrollment table exists');
select ok(to_regclass('public.mss_totp_credentials') is not null, 'TOTP credential table exists');
select ok(to_regclass('public.mss_totp_recovery_codes') is not null, 'TOTP recovery table exists');
select ok(to_regclass('public.mss_assistant_registry') is not null, 'assistant identity registry exists');
select ok(to_regclass('public.mss_creation_requests') is not null, 'export idempotency table exists');
select ok(to_regclass('public.mss_security_audit') is not null, 'security audit table exists');
select ok(to_regclass('public.mav_verification_methods') is not null, 'MAV method registry exists');
select ok(to_regclass('public.mav_verification_sessions') is not null, 'MAV verification sessions exist');
select ok(to_regclass('public.mav_verification_attempts') is not null, 'MAV minimal attempt audit exists');
select ok(to_regclass('public.mav_rate_limits') is not null, 'MAV rate limits exist');
select ok(to_regclass('public.mss_policy_documents') is not null, 'MPC published policy document registry exists');

select ok((select count(*)=16 from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname in ('mss_security_sessions','mss_mode_policies','mss_user_security','mss_captcha_challenges','mss_captcha_rate_limits','mss_totp_pending','mss_totp_credentials','mss_totp_recovery_codes','mss_assistant_registry','mss_creation_requests','mss_security_audit','mav_verification_methods','mav_verification_sessions','mav_verification_attempts','mav_rate_limits','mss_policy_documents') and c.relrowsecurity), 'all MSS, MAV and MPC tables enforce row level security');
select ok(not has_table_privilege('authenticated','public.mss_totp_credentials','select'), 'clients cannot read TOTP secrets');
select ok(not has_table_privilege('authenticated','public.mss_security_audit','select'), 'clients cannot query audit records directly');
select ok(not has_table_privilege('authenticated','public.mav_verification_sessions','insert'), 'clients cannot forge MAV sessions');
select ok(not has_table_privilege('authenticated','public.mss_user_security','update'), 'clients cannot write age attestations');
select ok(not has_table_privilege('authenticated','public.mss_policy_documents','select'), 'clients cannot mutate or enumerate agreement storage directly');

select is((select minimum_age from public.mss_mode_policies where mode_id='spindle_0_2'), 16::smallint, 'Spindle 0.02 retains provisional 16+ threshold');
select is((select minimum_age from public.mss_mode_policies where mode_id='spindle_0_3'), 18::smallint, 'Spindle 0.3 retains provisional 18+ threshold');
select ok(not (select age_verification_available from public.mss_mode_policies where mode_id='spindle_0_2'), 'age verification remains unavailable for Spindle 0.02');
select ok(not (select age_verification_available from public.mss_mode_policies where mode_id='spindle_0_3'), 'age verification remains unavailable for Spindle 0.3');
select ok((select require_totp from public.mss_mode_policies where mode_id='spindle_0_3'), 'Spindle 0.3 requires TOTP');
select ok((select minimum_age is null from public.mss_mode_policies where mode_id='basic'), 'Basic does not require age verification');
select is((select agreement_version from public.mss_mode_policies where mode_id='spindle_0_2'), 'spindle-0.2-beta-v1', 'Spindle 0.02 requires its published MPC agreement');
select is((select agreement_version from public.mss_mode_policies where mode_id='spindle_0_3'), 'spindle-0.3-beta-v1', 'Spindle 0.3 requires its published MPC agreement');
select ok((select count(*)=2 from public.mss_policy_documents where publication_status='published'), 'only the two advanced Spindle agreements are published');
select ok((select count(*)=0 from public.mav_verification_methods where approved or availability_status='available'), 'no MAV verification method is enabled in production migrations');

-- Synthetic attestation fixtures exist only inside this rolled-back test transaction.
-- MSS user rows now reference the Firebase account registry. Seed the synthetic
-- Firebase identity first so the fixture satisfies the production FK.
insert into public.malvin_accounts(firebase_uid,email,email_verified,display_name,account_status)
values('mav-fixture-18','mav-fixture-18@example.invalid',false,'MAV regression fixture','active')
on conflict(firebase_uid) do update set account_status='active';

update public.mav_verification_methods set availability_status='available',approved=true,assurance_level='substantial' where method_id='de_eid_age';
update public.mav_verification_methods set supported_thresholds=array[18]::smallint[] where method_id='de_eid_age';
insert into public.mss_user_security(user_id,age_verification_status,age_verified_level,age_attestation_method,age_attestation_method_version,age_assurance_level,age_verified_at,age_policy_version,age_audit_reference)
select 'mav-fixture-18','verified',18,m.method_id,m.method_version,m.assurance_level,now(),p.policy_version,gen_random_uuid()
from public.mav_verification_methods m cross join public.mss_mode_policies p
where m.method_id='de_eid_age' and p.mode_id='spindle_0_2';
select ok(public.mav_age_eligible('mav-fixture-18',18::smallint), 'an attested 18+ threshold satisfies 18+');
select ok(public.mav_age_eligible('mav-fixture-18',16::smallint), 'an attested 18+ threshold also satisfies 16+');
update public.mav_verification_methods set supported_thresholds=array[16,18]::smallint[] where method_id='de_eid_age';
update public.mss_user_security set age_verified_level=16 where user_id='mav-fixture-18';
select ok(public.mav_age_eligible('mav-fixture-18',16::smallint), 'an attested 16+ threshold satisfies 16+');
select ok(not public.mav_age_eligible('mav-fixture-18',18::smallint), 'an attested 16+ threshold does not satisfy 18+');
update public.mss_user_security set age_verified_level=18,age_attestation_expires_at=now()-interval '1 second' where user_id='mav-fixture-18';
select ok(not public.mav_age_eligible('mav-fixture-18',16::smallint), 'expired attestations cannot satisfy MSS age checks');
update public.mss_user_security set age_attestation_expires_at=null,age_attestation_revoked_at=now() where user_id='mav-fixture-18';
select ok(not public.mav_age_eligible('mav-fixture-18',16::smallint), 'revoked attestations cannot satisfy MSS age checks');
select ok(not has_function_privilege('authenticated','public.mav_age_eligible(text,smallint)','execute'), 'users cannot probe or assert age eligibility for arbitrary accounts');

-- Exercise both production call paths that use the smallint-only helper.
insert into public.malvin_accounts(firebase_uid,email,email_verified,display_name,account_status)
values('mav-production-path-fixture','mav-production-path-fixture@example.invalid',false,'MAV production path fixture','active');
insert into public.mss_security_sessions(session_id,user_id,auth_time,issuer,auth_provider,expires_at)
values('00000000-0000-4000-8000-000000000101','mav-production-path-fixture',1700000000,'https://securetoken.google.com/malvin-df21d','password',now()+interval '1 hour');
insert into public.mss_user_security(user_id,age_verification_status,age_verified_level,age_attestation_method,age_attestation_method_version,age_assurance_level,age_verified_at,age_policy_version,age_audit_reference)
select 'mav-production-path-fixture','verified',16,m.method_id,m.method_version,m.assurance_level,now(),p.policy_version,gen_random_uuid()
from public.mav_verification_methods m cross join public.mss_mode_policies p
where m.method_id='de_eid_age' and p.mode_id='spindle_0_2';
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims',jsonb_build_object(
  'sub','mav-production-path-fixture','role','authenticated','iss','https://securetoken.google.com/malvin-df21d',
  'auth_time',1700000000,'firebase',jsonb_build_object('sign_in_provider','password')
)::text,true);
set local role authenticated;
select lives_ok($$select public.mav_get_my_status()$$, 'MAV status production path resolves the smallint age helper');
reset role;

-- Enable only the synthetic test method and this policy row inside the
-- transaction; both changes are rolled back with the fixtures below.
update public.mss_mode_policies set age_verification_available=true where mode_id='spindle_0_2';
insert into public.mav_verification_sessions(verification_id,request_id,user_id,mss_session_id,mode_id,requested_threshold,method_id,method_version,policy_version,status,expires_at)
select '00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000103','mav-production-path-fixture','00000000-0000-4000-8000-000000000101',p.mode_id,16,m.method_id,m.method_version,p.policy_version,'awaiting_verification',now()+interval '10 minutes'
from public.mav_verification_methods m cross join public.mss_mode_policies p
where m.method_id='de_eid_age' and p.mode_id='spindle_0_2';
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims',jsonb_build_object('role','service_role')::text,true);
set local role service_role;
select is((public.mav_complete_verification('00000000-0000-4000-8000-000000000102','insufficient_age',null,null,null,null)->>'status'),'insufficient_age','MAV verifier production path resolves the smallint age helper');
reset role;
select is((select age_verification_status from public.mss_user_security where user_id='mav-production-path-fixture'),'verified','an insufficient-age result preserves a valid existing 16+ attestation');
-- End the synthetic verifier scenario before MSS availability assertions.
update public.mss_mode_policies set age_verification_available=false where mode_id='spindle_0_2';
update public.mav_verification_methods set availability_status='method_unavailable',approved=false,assurance_level=null,supported_thresholds=array[16,18]::smallint[] where method_id='de_eid_age';

select ok(to_regprocedure('public.mss_authorize_mode(text,uuid,text)') is not null, 'central scoped authorization RPC exists');
select ok(to_regprocedure('public.mss_totp_consume_recovery_code(text,uuid,text)') is not null, 'atomic recovery code RPC exists');
select ok(to_regprocedure('public.mss_authorize_package_export(text,uuid,uuid,uuid,text,text)') is not null, 'protected package export RPC exists');
select ok(to_regprocedure('public.mss_authorize_package_export(text,uuid,text,text)') is null, 'legacy unscoped export RPC is removed');
select ok(to_regprocedure('public.mav_start_verification(text,text,uuid)') is not null, 'MAV start RPC exists');
select ok(to_regprocedure('public.mss_get_policy_document(text)') is not null, 'MPC agreement retrieval RPC exists');
select ok(to_regprocedure('public.mss_mpc_admin_summary()') is not null, 'MPC admin summary RPC exists');
select ok(has_function_privilege('authenticated','public.mss_get_policy_document(text)','execute'), 'users can read the current published Spindle agreement through the protected RPC');
select ok(has_function_privilege('authenticated','public.mss_mpc_admin_summary()','execute'), 'MPC admin summary is exposed through its internal permission and step-up checks');
select ok(to_regprocedure('public.mav_complete_verification(uuid,text,smallint,text,uuid,timestamptz)') is not null, 'MAV result RPC is reserved for a future verifier');
select ok(has_function_privilege('authenticated','public.mss_authorize_mode(text,uuid,text)','execute'), 'authenticated users can request scoped authorization');
select ok(not has_function_privilege('authenticated','public.mss_authorize_package_export(text,uuid,uuid,uuid,text,text)','execute'), 'clients cannot directly authorize package exports');
select ok(has_function_privilege('service_role','public.mss_authorize_package_export(text,uuid,uuid,uuid,text,text)','execute'), 'authorized export service can reserve package exports');
select ok(not has_function_privilege('authenticated','public.mav_complete_verification(uuid,text,smallint,text,uuid,timestamptz)','execute'), 'users cannot submit or approve age evidence');
select ok(has_function_privilege('service_role','public.mav_complete_verification(uuid,text,smallint,text,uuid,timestamptz)','execute'), 'only the trusted verifier runtime may record an age decision');

-- Fail-closed current-session TOTP, mode-version, scope and export regression.
insert into public.malvin_accounts(firebase_uid,email,email_verified,display_name,account_status)
values('mss-totp-runtime-fixture','mss-totp-runtime-fixture@example.invalid',true,'MSS TOTP runtime fixture','active');
insert into public.mss_security_sessions(session_id,user_id,auth_time,issuer,auth_provider,expires_at)
values('00000000-0000-4000-8000-000000000201','mss-totp-runtime-fixture',1700000001,'https://securetoken.google.com/malvin-df21d','password',now()+interval '1 hour');
insert into public.mss_user_security(user_id,eligibility_status,risk_status)
values('mss-totp-runtime-fixture','eligible','clear');
update public.mss_mode_policies set require_captcha=false,require_verified_email=false,require_account_eligibility=false,minimum_age=null,age_verification_available=false,require_totp=true,agreement_version=null where mode_id='spindle_0_3';
-- This scenario requires age verification to be unavailable, independently of
-- the earlier synthetic MAV method/policy changes.
update public.mss_mode_policies set age_verification_available=false where mode_id='spindle_0_2';
update public.mav_verification_methods set availability_status='method_unavailable',approved=false,assurance_level=null,supported_thresholds=array[16,18]::smallint[] where method_id='de_eid_age';
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims',jsonb_build_object('sub','mss-totp-runtime-fixture','role','authenticated','iss','https://securetoken.google.com/malvin-df21d','auth_time',1700000001,'email_verified',true,'firebase',jsonb_build_object('sign_in_provider','password'))::text,true);
set local role authenticated;
select ok(not (public.mss_authorize_mode('spindle_0_3','00000000-0000-4000-8000-000000000201','select')->>'authorized')::boolean,'missing TOTP credential denies advanced mode authorization');
reset role;
insert into public.mss_totp_credentials(user_id,secret_ciphertext,enabled_at) values('mss-totp-runtime-fixture','test-only-secret',now());
set local role authenticated;
select ok(not (public.mss_authorize_mode('spindle_0_3','00000000-0000-4000-8000-000000000201','select')->>'authorized')::boolean,'enabled TOTP with NULL verification timestamp denies advanced mode authorization');
select ok((select bool_and(jsonb_typeof(r->'required')='boolean' and jsonb_typeof(r->'complete')='boolean' and jsonb_typeof(r->'available')='boolean') from jsonb_array_elements(public.mss_authorize_mode('spindle_0_3','00000000-0000-4000-8000-000000000201','select')->'requirements') r),'security requirement flags are never NULL');
select ok((select (r->>'complete')::boolean=false and (r->>'available')::boolean=false from jsonb_array_elements(public.mss_authorize_mode('spindle_0_2','00000000-0000-4000-8000-000000000201','select')->'requirements') r where r->>'id'='age'),'unavailable mandatory age verification is not reported complete');
reset role;
update public.mss_security_sessions set totp_verified_until=now()-interval '1 second' where session_id='00000000-0000-4000-8000-000000000201';
set local role authenticated;
select ok(not (public.mss_authorize_mode('spindle_0_3','00000000-0000-4000-8000-000000000201','select')->>'authorized')::boolean,'expired TOTP verification denies advanced mode authorization');
reset role;
update public.mss_security_sessions set totp_verified_until=now()+interval '5 minutes' where session_id='00000000-0000-4000-8000-000000000201';
set local role authenticated;
select ok((public.mss_authorize_mode('spindle_0_3','00000000-0000-4000-8000-000000000201','select')->>'authorized')::boolean,'valid current-session TOTP permits advanced mode authorization');
reset role;
update public.mss_security_sessions set authorised_modes=array['spindle_0_3'],authorised_policy_versions='{}'::jsonb where session_id='00000000-0000-4000-8000-000000000201';
set local role authenticated;
select ok(not (public.mss_authorize_mode('spindle_0_3','00000000-0000-4000-8000-000000000201','ongoing')->>'authorized')::boolean,'missing policy-version key denies ongoing mode authorization');
reset role;
update public.mss_security_sessions set authorised_policy_versions=jsonb_build_object('spindle_0_3',(select policy_version-1 from public.mss_mode_policies where mode_id='spindle_0_3')) where session_id='00000000-0000-4000-8000-000000000201';
set local role authenticated;
select ok(not (public.mss_authorize_mode('spindle_0_3','00000000-0000-4000-8000-000000000201','ongoing')->>'authorized')::boolean,'stale policy-version authorization denies ongoing mode access');
select throws_ok($$select public.mss_authorize_mode('spindle_0_3','00000000-0000-4000-8000-000000000299','ongoing')$$,'42501','security_session_invalid','missing security session is rejected');
reset role;
update public.mss_security_sessions set revoked_at=now() where session_id='00000000-0000-4000-8000-000000000201';
set local role authenticated;
select throws_ok($$select public.mss_authorize_mode('spindle_0_3','00000000-0000-4000-8000-000000000201','ongoing')$$,'42501','security_session_invalid','revoked security session is rejected');
reset role;
update public.mss_security_sessions set revoked_at=null,expires_at=now()-interval '1 second' where session_id='00000000-0000-4000-8000-000000000201';
set local role authenticated;
select throws_ok($$select public.mss_authorize_mode('spindle_0_3','00000000-0000-4000-8000-000000000201','ongoing')$$,'42501','security_session_invalid','expired security session is rejected');
reset role;
update public.mss_security_sessions set expires_at=now()+interval '1 hour',authorised_modes='{}',authorised_policy_versions='{}'::jsonb where session_id='00000000-0000-4000-8000-000000000201';
update public.mss_mode_policies set require_totp=false,require_captcha=false,require_verified_email=false,require_account_eligibility=false where mode_id='basic';
set local role authenticated;
select ok((public.mss_authorize_mode('basic','00000000-0000-4000-8000-000000000201','select')->>'authorized')::boolean,'Basic mode authorization remains independent of advanced-mode TOTP');
reset role;

-- Export is service-only; missing step-up and mismatched versions are denied before state changes.
update public.mss_mode_policies set require_totp=true where mode_id='spindle_0_3';
insert into public.mss_assistant_registry(assistant_id,user_id,status)
values('00000000-0000-4000-8000-000000000204','mss-totp-runtime-fixture','draft');
update public.mss_rate_limit_policies set max_issues_per_window=6,issue_window_seconds=60 where policy_key='package_export';
delete from public.mss_captcha_rate_limits where bucket_key='u:mss-totp-runtime-fixture' and limit_kind='export';
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims',jsonb_build_object('role','service_role')::text,true);
set local role service_role;
select throws_ok($$select public.mss_authorize_package_export('mss-totp-runtime-fixture','00000000-0000-4000-8000-000000000201','00000000-0000-4000-8000-000000000204','00000000-0000-4000-8000-000000000205','spindle_0_3',repeat('a',64))$$,'42501','stale_or_missing_mode_clearance','package export rejects missing mode version authorization');
reset role;
update public.mss_security_sessions set authorised_modes=array['spindle_0_3'],authorised_policy_versions=jsonb_build_object('spindle_0_3',(select policy_version from public.mss_mode_policies where mode_id='spindle_0_3')),totp_verified_until=null where session_id='00000000-0000-4000-8000-000000000201';
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims',jsonb_build_object('role','service_role')::text,true);
set local role service_role;
select throws_ok($$select public.mss_authorize_package_export('mss-totp-runtime-fixture','00000000-0000-4000-8000-000000000201','00000000-0000-4000-8000-000000000204','00000000-0000-4000-8000-000000000207','spindle_0_3',repeat('c',64))$$,'42501','totp_step_up_required','package export rejects NULL TOTP verification');
reset role;
update public.mss_security_sessions set totp_verified_until=now()-interval '1 second' where session_id='00000000-0000-4000-8000-000000000201';
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims',jsonb_build_object('role','service_role')::text,true);
set local role service_role;
select throws_ok($$select public.mss_authorize_package_export('mss-totp-runtime-fixture','00000000-0000-4000-8000-000000000201','00000000-0000-4000-8000-000000000204','00000000-0000-4000-8000-000000000208','spindle_0_3',repeat('d',64))$$,'42501','totp_step_up_required','package export rejects expired TOTP verification');
reset role;
update public.mss_security_sessions set totp_verified_until=now()+interval '5 minutes' where session_id='00000000-0000-4000-8000-000000000201';
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims',jsonb_build_object('sub','mss-totp-runtime-fixture','role','authenticated','iss','https://securetoken.google.com/malvin-df21d','auth_time',1700000001,'email_verified',true,'firebase',jsonb_build_object('sign_in_provider','password'))::text,true);
set local role authenticated;
select ok((public.mss_authorize_mode('spindle_0_3','00000000-0000-4000-8000-000000000201','select')->>'authorized')::boolean,'valid TOTP re-establishes the current Spindle authorization');
reset role;
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims',jsonb_build_object('role','service_role')::text,true);
set local role service_role;
select is((public.mss_authorize_package_export('mss-totp-runtime-fixture','00000000-0000-4000-8000-000000000201','00000000-0000-4000-8000-000000000204','00000000-0000-4000-8000-000000000206','spindle_0_3',repeat('b',64))->>'authorized'),'true','valid session TOTP and current policy version permit package export');
select is((public.mss_authorize_package_export('mss-totp-runtime-fixture','00000000-0000-4000-8000-000000000201','00000000-0000-4000-8000-000000000204','00000000-0000-4000-8000-000000000206','spindle_0_3',repeat('b',64))->>'duplicate'),'true','repeated export request is idempotent');
select is((select issue_count from public.mss_captcha_rate_limits where bucket_key='u:mss-totp-runtime-fixture' and limit_kind='export'),1,'idempotent repeat does not increment export rate counter');
select lives_ok($$select public.mss_authorize_package_export('mss-totp-runtime-fixture','00000000-0000-4000-8000-000000000201','00000000-0000-4000-8000-000000000204','00000000-0000-4000-8000-000000000210','spindle_0_3',repeat('e',64))$$,'distinct export request increments rate counter');
select lives_ok($$select public.mss_authorize_package_export('mss-totp-runtime-fixture','00000000-0000-4000-8000-000000000201','00000000-0000-4000-8000-000000000204','00000000-0000-4000-8000-000000000211','spindle_0_3',repeat('f',64))$$,'second distinct export remains within rate limit');
select lives_ok($$select public.mss_authorize_package_export('mss-totp-runtime-fixture','00000000-0000-4000-8000-000000000201','00000000-0000-4000-8000-000000000204','00000000-0000-4000-8000-000000000212','spindle_0_3',repeat('1',64))$$,'third distinct export remains within rate limit');
select lives_ok($$select public.mss_authorize_package_export('mss-totp-runtime-fixture','00000000-0000-4000-8000-000000000201','00000000-0000-4000-8000-000000000204','00000000-0000-4000-8000-000000000213','spindle_0_3',repeat('2',64))$$,'fourth distinct export remains within rate limit');
select lives_ok($$select public.mss_authorize_package_export('mss-totp-runtime-fixture','00000000-0000-4000-8000-000000000201','00000000-0000-4000-8000-000000000204','00000000-0000-4000-8000-000000000214','spindle_0_3',repeat('3',64))$$,'fifth distinct export remains within rate limit');
select is((select issue_count from public.mss_captcha_rate_limits where bucket_key='u:mss-totp-runtime-fixture' and limit_kind='export'),6,'successful distinct exports atomically increment counter to configured limit');
select throws_ok($$select public.mss_authorize_package_export('mss-totp-runtime-fixture','00000000-0000-4000-8000-000000000201','00000000-0000-4000-8000-000000000204','00000000-0000-4000-8000-000000000215','spindle_0_3',repeat('4',64))$$,'42900','package_export_rate_limited','export exceeding configured rate limit is rejected');
reset role;

select * from finish();
rollback;

