-- Run only against the isolated PostgreSQL test database after all migrations.
-- JWT claim settings below are synthetic database-test contexts, not signed Firebase tokens.
begin;
select no_plan();

select ok(to_regprocedure('public.malvin_ensure_account(text,text,boolean,text)') is not null,'Firebase account bootstrap RPC exists');
select ok(not has_function_privilege('anon','public.malvin_ensure_account(text,text,boolean,text)','execute'),'anon cannot execute account provisioning');
select ok(not has_function_privilege('authenticated','public.malvin_ensure_account(text,text,boolean,text)','execute'),'authenticated users cannot directly provision accounts');
select ok(has_function_privilege('service_role','public.malvin_ensure_account(text,text,boolean,text)','execute'),'trusted service role can provision verified Firebase accounts');
select ok(not has_table_privilege('authenticated','public.malvin_accounts','insert'),'ordinary users cannot create account profiles');
select ok(not has_table_privilege('authenticated','public.alex_admin_memberships','insert'),'ordinary users cannot grant themselves administrator membership');
select ok(not has_function_privilege('anon','public.malvin_require_active_account(text)','execute') and not has_function_privilege('authenticated','public.malvin_require_active_account(text)','execute') and not has_function_privilege('service_role','public.malvin_require_active_account(text)','execute'),'internal active-account gate is not directly executable by API roles');

-- Provisioning is service-only; these claims simulate the internal role and do
-- not validate a Firebase token. UIDs are deliberately non-UUID strings.
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
select is((public.malvin_ensure_account('firebase:acct-A-01','owner-a@example.invalid',true,'Owner A')->>'created'),'true','first trusted bootstrap creates account A');
select is((select count(*) from public.malvin_accounts where firebase_uid='firebase:acct-A-01'),1::bigint,'first bootstrap creates exactly one account row');
select is((public.malvin_ensure_account('firebase:acct-A-01','owner-a@example.invalid',true,'Owner A')->>'created'),'false','repeated trusted bootstrap is idempotent');
select is((select count(*) from public.malvin_accounts where firebase_uid='firebase:acct-A-01'),1::bigint,'repeated bootstrap does not duplicate account A');
select is((public.malvin_ensure_account('firebase:acct-B-02','owner-b@example.invalid',true,'Owner B')->>'created'),'true','distinct Firebase UID creates account B');
select ok((select count(distinct firebase_uid)=2 from public.malvin_accounts where firebase_uid in ('firebase:acct-A-01','firebase:acct-B-02')),'distinct Firebase UIDs remain distinct accounts');
select ok((select firebase_uid<>'owner-a@example.invalid' and email='owner-a@example.invalid' from public.malvin_accounts where firebase_uid='firebase:acct-A-01'),'email is profile data and does not substitute for Firebase UID');
reset role;

insert into public.malvin_accounts(firebase_uid,email,email_verified,display_name,account_status,restrictions)
values('firebase:restricted-03','restricted@example.invalid',true,'Restricted fixture','restricted','["protected_services"]'::jsonb);
insert into public.malvin_accounts(firebase_uid,email,email_verified,display_name,account_status,restrictions)
values('firebase:disabled-04','disabled@example.invalid',true,'Disabled fixture','disabled','["all_services"]'::jsonb);
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
select is((public.malvin_ensure_account('firebase:restricted-03','updated@example.invalid',true,'Updated fixture')->>'account_status'),'restricted','repeated bootstrap cannot reactivate a restricted account');
select is((public.malvin_ensure_account('firebase:restricted-03','updated@example.invalid',true,'Updated fixture')->'restrictions'),'["protected_services"]'::jsonb,'repeated bootstrap preserves existing account restrictions');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"sub":"firebase:acct-A-01","role":"authenticated","iss":"https://securetoken.google.com/malvin-df21d","auth_time":1700000101,"email_verified":true,"firebase":{"sign_in_provider":"password"}}',true);
select throws_ok($$select public.malvin_ensure_account('forged-uid','owner-a@example.invalid',true,'Forged')$$,'42501','permission denied for function malvin_ensure_account','authenticated caller cannot invoke privileged provisioning');
reset role;
set local role anon;
select set_config('request.jwt.claim.role','anon',true);
select set_config('request.jwt.claims','{"role":"anon"}',true);
select throws_ok($$select public.malvin_ensure_account('anonymous-uid','anon@example.invalid',false,'Anonymous')$$,'42501','permission denied for function malvin_ensure_account','unauthenticated caller cannot invoke provisioning');
reset role;

-- Isolate account-owned RPC fixtures. Basic requirements are relaxed only in
-- this transaction to exercise resource ownership without unrelated clearance.
update public.mss_mode_policies set require_captcha=false,require_verified_email=false,require_account_eligibility=false where mode_id='basic';
insert into public.alex_monthly_cloud_usage(user_id,period_start,allowance_vins,used_vins,reserved_vins)
values('firebase:acct-A-01',date_trunc('month',now())::date,1000,111,0),('firebase:acct-B-02',date_trunc('month',now())::date,1000,222,0);
insert into public.mss_user_security(user_id,eligibility_status,risk_status)
values('firebase:acct-A-01','eligible','clear'),('firebase:acct-B-02','eligible','clear');
insert into public.mss_security_sessions(session_id,user_id,auth_time,issuer,auth_provider,expires_at)
values
('40000000-0000-4000-8000-000000000001','firebase:acct-A-01',1800000101,'https://securetoken.google.com/malvin-df21d','password',now()+interval '1 hour'),
('40000000-0000-4000-8000-000000000002','firebase:acct-B-02',1800000202,'https://securetoken.google.com/malvin-df21d','password',now()+interval '1 hour'),
-- Fixed fixture ID for the subsequent authenticated authorization checks.
('40000000-0000-4000-8000-000000000003','firebase:acct-A-01',1700000101,'https://securetoken.google.com/malvin-df21d','password',now()+interval '1 hour');
insert into public.mss_totp_credentials(user_id,secret_ciphertext,enabled_at)
values('firebase:acct-A-01','synthetic-ciphertext-a',now()),('firebase:acct-B-02','synthetic-ciphertext-b',now());
insert into public.mss_totp_recovery_codes(user_id,credential_version,code_digest)
values('firebase:acct-A-01',1,repeat('a',64)),('firebase:acct-B-02',1,repeat('b',64));
insert into public.mav_verification_sessions(request_id,user_id,mss_session_id,mode_id,requested_threshold,method_id,method_version,policy_version,status,expires_at)
values
('50000000-0000-4000-8000-000000000001','firebase:acct-A-01','40000000-0000-4000-8000-000000000001','spindle_0_2',16,'de_eid_age',1,(select policy_version from public.mss_mode_policies where mode_id='spindle_0_2'),'method_unavailable',now()+interval '10 minutes'),
('50000000-0000-4000-8000-000000000002','firebase:acct-B-02','40000000-0000-4000-8000-000000000002','spindle_0_2',16,'de_eid_age',1,(select policy_version from public.mss_mode_policies where mode_id='spindle_0_2'),'method_unavailable',now()+interval '10 minutes');

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"sub":"firebase:acct-A-01","role":"authenticated","iss":"https://securetoken.google.com/malvin-df21d","auth_time":1700000101,"email_verified":true,"firebase":{"sign_in_provider":"password"}}',true);
select ok((public.mss_resolve_session()->>'sessionId') is not null,'account A receives its own MSS session');
select lives_ok($$select public.alex_save_my_config('basic','1.0.0','student','1.0.0',1,'{"requireVerbalAuthorization":true,"requireAdditionalConfirmation":true}'::jsonb,'10000000-0000-4000-8000-000000000001')$$,'account A saves config and creates its assistant identity');
select is((public.alex_set_my_analytics_consent('granted')->>'status'),'granted','account A sets its own analytics consent');
select lives_ok($$select public.alex_submit_my_local_report('isolation-a-01',current_date,17,2,2,0,1,'{}','{}','{}','{}','estimated_local_clock')$$,'account A submits a local usage report under its own identity');
select ok((public.mss_accept_agreement('spindle-0.2-beta-v1')->>'accepted')::boolean,'account A accepts the current MPC agreement for itself');
select is((public.alex_my_vin_usage()->>'cloudVins')::bigint,111::bigint,'account A usage RPC returns only account A cloud Vins');
select is((public.mav_get_my_status()->'attestation'->>'status'),'unavailable','account A MAV status returns only its own unattested state');
select is((select count(*) from public.alex_user_configs),1::bigint,'account A config RLS returns only its own config');
select is((select count(*) from public.alex_local_usage_reports),1::bigint,'account A report RLS returns only its own report');
select throws_ok($$select * from public.malvin_accounts$$,'42501','permission denied for table malvin_accounts','users cannot enumerate account profiles directly');
select throws_ok($$select * from public.mss_security_sessions$$,'42501','permission denied for table mss_security_sessions','users cannot enumerate MSS sessions directly');
select throws_ok($$select * from public.mss_totp_credentials$$,'42501','permission denied for table mss_totp_credentials','users cannot read TOTP credentials directly');
select throws_ok($$select * from public.mss_totp_recovery_codes$$,'42501','permission denied for table mss_totp_recovery_codes','users cannot read recovery codes directly');
select throws_ok($$select * from public.mav_verification_sessions$$,'42501','permission denied for table mav_verification_sessions','users cannot enumerate MAV sessions directly');
select throws_ok($$select * from public.mss_agreement_acceptances$$,'42501','permission denied for table mss_agreement_acceptances','users cannot enumerate MPC acceptances directly');
select throws_ok($$update public.alex_user_configs set role_id='forged' where user_id='firebase:acct-B-02'$$,'42501','permission denied for table alex_user_configs','account A cannot update account B config directly');
select throws_ok($$delete from public.alex_local_usage_reports where user_id='firebase:acct-B-02'$$,'42501','permission denied for table alex_local_usage_reports','account A cannot delete account B reports directly');

reset role;
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"sub":"firebase:acct-B-02","role":"authenticated","iss":"https://securetoken.google.com/malvin-df21d","auth_time":1700000202,"email_verified":true,"firebase":{"sign_in_provider":"password"}}',true);
select ok((public.mss_resolve_session()->>'sessionId') is not null,'account B receives an independent MSS session');
select lives_ok($$select public.alex_save_my_config('basic','1.0.0','researcher','1.0.0',1,'{"requireVerbalAuthorization":true,"requireAdditionalConfirmation":true}'::jsonb,'20000000-0000-4000-8000-000000000002')$$,'account B saves its own config and assistant identity');
select is((public.alex_set_my_analytics_consent('granted')->>'status'),'granted','account B sets its own analytics consent');
select lives_ok($$select public.alex_submit_my_local_report('isolation-b-02',current_date,29,3,3,0,1,'{}','{}','{}','{}','estimated_local_clock')$$,'account B submits a local report under its own identity');
select is((public.alex_my_vin_usage()->>'cloudVins')::bigint,222::bigint,'account B usage RPC returns only account B cloud Vins');
select is((select count(*) from public.alex_user_configs),1::bigint,'account B config RLS returns only its own config');
select is((select count(*) from public.alex_local_usage_reports),1::bigint,'account B report RLS returns only its own report');
select throws_ok($$select public.alex_save_my_config('basic','1.0.0','forged','1.0.0',1,'{"requireVerbalAuthorization":true,"requireAdditionalConfirmation":true}'::jsonb,'10000000-0000-4000-8000-000000000001')$$,'42501','assistant_owned_by_another_account','account B cannot impersonate account A assistant identity');
select is((public.mss_accept_agreement('spindle-0.2-beta-v1')->>'accepted'),'true','account B accepts MPC agreement for itself');

-- Service-only records are not readable by either account, and the account
-- registry and admin membership remain outside client table access.
reset role;
select ok(not has_table_privilege('authenticated','public.alex_analytics_consents','select') and not has_table_privilege('authenticated','public.alex_monthly_cloud_usage','select') and not has_table_privilege('authenticated','public.mss_assistant_registry','select') and not has_table_privilege('authenticated','public.mss_creation_requests','select') and not has_table_privilege('authenticated','public.mss_user_security','select') and not has_table_privilege('authenticated','public.mss_agreement_acceptances','select') and not has_table_privilege('authenticated','public.mss_totp_credentials','select') and not has_table_privilege('authenticated','public.mss_totp_recovery_codes','select') and not has_table_privilege('authenticated','public.mav_verification_sessions','select'),'account-linked security, consent, assistant and allowance tables deny direct client reads');
select ok((select count(*)=2 from public.alex_analytics_consents where user_id in ('firebase:acct-A-01','firebase:acct-B-02') and status='granted'),'consent RPCs bind rows to each authenticated Firebase UID');
select ok((select count(*)=2 from public.mss_agreement_acceptances where user_id in ('firebase:acct-A-01','firebase:acct-B-02') and agreement_version='spindle-0.2-beta-v1'),'MPC acceptance RPCs bind rows to each authenticated Firebase UID');
select ok((select count(*)=2 from public.mss_assistant_registry where user_id in ('firebase:acct-A-01','firebase:acct-B-02')),'assistant registry identities remain separated by Firebase UID');
select ok((select count(distinct user_id)=2 from public.mss_totp_credentials where user_id in ('firebase:acct-A-01','firebase:acct-B-02')),'TOTP credentials remain attached to separate Firebase identities');
select ok((select count(distinct user_id)=2 from public.mss_totp_recovery_codes where user_id in ('firebase:acct-A-01','firebase:acct-B-02')),'recovery codes remain attached to separate Firebase identities');
select ok((select count(distinct user_id)=2 from public.mav_verification_sessions where user_id in ('firebase:acct-A-01','firebase:acct-B-02')),'MAV sessions remain attached to separate Firebase identities');

select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
select throws_ok($$select public.mss_authorize_package_export('firebase:acct-B-02','40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000001','spindle_0_3',repeat('a',64))$$,'42501','stale_or_missing_mode_clearance','package export rejects mixing account B with account A session and assistant');
reset role;

-- Existing-session restriction boundary: this assertion intentionally tests
-- whether the direct authenticated RPC also enforces Malvin account status.
insert into public.mss_security_sessions(session_id,user_id,auth_time,issuer,auth_provider,expires_at)
values('30000000-0000-4000-8000-000000000003','firebase:restricted-03',1700000303,'https://securetoken.google.com/malvin-df21d','password',now()+interval '1 hour');
insert into public.mss_user_security(user_id,eligibility_status,risk_status) values('firebase:restricted-03','eligible','clear');
insert into public.mss_user_security(user_id,eligibility_status,risk_status) values('firebase:disabled-04','eligible','clear');
insert into public.mss_security_sessions(session_id,user_id,auth_time,issuer,auth_provider,expires_at)
values('30000000-0000-4000-8000-000000000004','firebase:disabled-04',1700000404,'https://securetoken.google.com/malvin-df21d','password',now()+interval '1 hour');
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"sub":"firebase:restricted-03","role":"authenticated","iss":"https://securetoken.google.com/malvin-df21d","auth_time":1700000303,"email_verified":true,"firebase":{"sign_in_provider":"password"}}',true);
select throws_ok($$select public.mss_authorize_mode('basic','30000000-0000-4000-8000-000000000003','select')$$,'42501','malvin_account_not_active','restricted account cannot reuse a valid MSS session through direct authorization RPC');
select throws_ok($$select public.alex_save_my_config('basic','1.0.0','student','1.0.0',1,'{"requireVerbalAuthorization":true,"requireAdditionalConfirmation":true}'::jsonb,'30000000-0000-4000-8000-000000000003')$$,'42501','malvin_account_not_active','restricted account cannot modify Ale-X configuration through its direct RPC');
select throws_ok($$select public.mss_accept_agreement('spindle-0.2-beta-v1')$$,'42501','malvin_account_not_active','restricted account cannot create a new MPC acceptance through its direct RPC');
select throws_ok($$select public.alex_reserve_my_cloud_vins('70000000-0000-4000-8000-000000000003',10)$$,'42501','malvin_account_not_active','restricted account cannot reserve Cloud Vins through its direct RPC');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"sub":"firebase:disabled-04","role":"authenticated","iss":"https://securetoken.google.com/malvin-df21d","auth_time":1700000404,"email_verified":true,"firebase":{"sign_in_provider":"password"}}',true);
select throws_ok($$select public.mss_authorize_mode('basic','30000000-0000-4000-8000-000000000004','select')$$,'42501','malvin_account_not_active','disabled account cannot reuse an existing MSS session');

select set_config('request.jwt.claims','{"sub":"firebase:missing-05","role":"authenticated","iss":"https://securetoken.google.com/malvin-df21d","auth_time":1700000505,"email_verified":true,"firebase":{"sign_in_provider":"password"}}',true);
select throws_ok($$select public.mss_resolve_session()$$,'42501','malvin_account_not_active','missing Malvin account cannot create an MSS session');

select set_config('request.jwt.claims','{"sub":"firebase:acct-A-01","role":"authenticated","iss":"https://securetoken.google.com/malvin-df21d","auth_time":1700000101,"email_verified":true,"firebase":{"sign_in_provider":"password"}}',true);
select ok(coalesce((public.mss_authorize_mode('basic','40000000-0000-4000-8000-000000000003','select')->>'authorized')::boolean,false),'active account retains legitimate direct authorization');
reset role;
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
update public.malvin_accounts set account_status='restricted',restrictions='["protected_services"]'::jsonb where firebase_uid='firebase:acct-A-01';
reset role;
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"sub":"firebase:acct-A-01","role":"authenticated","iss":"https://securetoken.google.com/malvin-df21d","auth_time":1700000101,"email_verified":true,"firebase":{"sign_in_provider":"password"}}',true);
select throws_ok($$select public.mss_authorize_mode('basic','40000000-0000-4000-8000-000000000003','select')$$,'42501','malvin_account_not_active','restriction after session authorization blocks later RPC authorization');
reset role;

select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
select throws_ok($$select public.mss_authorize_package_export('firebase:restricted-03','30000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000003','60000000-0000-4000-8000-000000000003','spindle_0_3',repeat('c',64))$$,'42501','malvin_account_not_active','restricted account cannot authorize package export through service RPC');
reset role;

-- Legacy tables predate the Firebase account schema. Verify they remain present,
-- RLS-protected, and untouched by a new malvin_accounts ownership FK.
select ok((select count(*)=4 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('device_events','device_pairing_tokens','device_sessions','devices') and c.relkind='r'),'all four pre-existing device tables remain present');
select ok((select count(*)=4 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('device_events','device_pairing_tokens','device_sessions','devices') and c.relkind='r' and c.relrowsecurity),'all legacy device tables retain RLS');
select ok(not exists(select 1 from pg_constraint where contype='f' and confrelid='public.malvin_accounts'::regclass and conrelid in ('public.device_events'::regclass,'public.device_pairing_tokens'::regclass,'public.device_sessions'::regclass,'public.devices'::regclass)),'Firebase text UID migration does not add incompatible account FKs to legacy device tables');

select * from finish();
rollback;
