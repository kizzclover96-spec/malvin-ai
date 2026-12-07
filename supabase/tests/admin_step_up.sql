-- Run only against an isolated Supabase test database after all migrations:
--   supabase test db
-- All fixtures are rolled back; JWT claim settings are test-only, not signed.
-- Protected RPC calls switch to the authenticated database role so EXECUTE
-- grants are exercised in addition to the RPC's simulated JWT claim checks.
begin;
select no_plan();

select ok(to_regprocedure('public.mss_require_admin_step_up(text)') is not null,'shared database admin authorization helper exists');
select ok(not has_function_privilege('authenticated','public.mss_require_admin_step_up(text)','execute'),'clients cannot call the internal admin authorization helper directly');
select ok(not has_schema_privilege('anon','public','create'),'anon cannot create shadow objects in public');
select ok(not has_schema_privilege('authenticated','public','create'),'authenticated cannot create shadow objects in public');
select ok(not has_schema_privilege('service_role','public','create'),'service role cannot create shadow objects in public');
select ok((select prosecdef and proconfig @> array['search_path=""'] from pg_proc where oid='public.alex_admin_update_vin_policy(integer,text,text,text,text,integer,numeric,numeric,numeric,numeric,boolean)'::regprocedure),'Vin policy RPC is SECURITY DEFINER with an empty pinned search path');

insert into public.malvin_accounts(firebase_uid,email,email_verified,display_name,account_status)
values('mss-admin-stepup-fixture','mss-admin-stepup-fixture@example.invalid',true,'Regression fixture','active')
on conflict(firebase_uid) do update set account_status='active';
insert into public.alex_admin_memberships(user_id,permissions,active)
values('mss-admin-stepup-fixture',array['viewVinAnalytics','manageVinPolicies','viewMssSecurity','reviewMssEligibility','manageMssSecurity'],true)
on conflict(user_id) do update set permissions=excluded.permissions,active=true;
insert into public.mss_totp_credentials(user_id,secret_ciphertext,enabled_at)
values('mss-admin-stepup-fixture','test-only-ciphertext',pg_catalog.now())
on conflict(user_id) do update set enabled_at=pg_catalog.now(),blocked_until=null;

select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims',pg_catalog.jsonb_build_object(
  'sub','mss-admin-stepup-fixture','role','authenticated','iss','https://securetoken.google.com/malvin-df21d',
  'auth_time',extract(epoch from pg_catalog.now())::bigint,
  'firebase',pg_catalog.jsonb_build_object('sign_in_provider','password')
)::text,true);
set local role authenticated;

-- No session: admin membership alone cannot invoke an admin RPC.
select throws_ok(
  $$select public.alex_admin_update_vin_policy(901,'predefined_offline_command','local','basic','*',2,0,0,null,null,false)$$,
  '42501','mss_admin_step_up_required','missing admin TOTP step-up is denied at the Vin policy RPC'
);
reset role;

-- Correct user and auth binding, but expired session.
insert into public.mss_security_sessions(user_id,auth_time,issuer,auth_provider,expires_at,totp_verified_until,admin_step_up_until)
select 'mss-admin-stepup-fixture',(auth.jwt()->>'auth_time')::bigint,'https://securetoken.google.com/malvin-df21d','password',pg_catalog.now()+interval '1 hour',pg_catalog.now()+interval '5 minutes',pg_catalog.now()-interval '1 minute';
set local role authenticated;
select throws_ok(
  $$select public.alex_admin_update_vin_policy(902,'predefined_offline_command','local','basic','*',2,0,0,null,null,false)$$,
  '42501','mss_admin_step_up_required','expired admin TOTP step-up is denied'
);
reset role;
delete from public.mss_security_sessions where user_id='mss-admin-stepup-fixture';

-- TOTP verification expiry is checked separately from the admin scope expiry.
insert into public.mss_security_sessions(user_id,auth_time,issuer,auth_provider,expires_at,totp_verified_until,admin_step_up_until)
select 'mss-admin-stepup-fixture',(auth.jwt()->>'auth_time')::bigint,'https://securetoken.google.com/malvin-df21d','password',pg_catalog.now()+interval '1 hour',pg_catalog.now()-interval '1 minute',pg_catalog.now()+interval '5 minutes';
set local role authenticated;
select throws_ok(
  $$select public.alex_admin_update_vin_policy(902,'predefined_offline_command','local','basic','*',2,0,0,null,null,false)$$,
  '42501','mss_admin_step_up_required','expired TOTP verification is denied'
);
reset role;
delete from public.mss_security_sessions where user_id='mss-admin-stepup-fixture';

-- Revoked sessions cannot authorize even if their timestamps are in the future.
insert into public.mss_security_sessions(user_id,auth_time,issuer,auth_provider,expires_at,revoked_at,totp_verified_until,admin_step_up_until)
select 'mss-admin-stepup-fixture',(auth.jwt()->>'auth_time')::bigint,'https://securetoken.google.com/malvin-df21d','password',pg_catalog.now()+interval '1 hour',pg_catalog.now(),pg_catalog.now()+interval '5 minutes',pg_catalog.now()+interval '5 minutes';
set local role authenticated;
select throws_ok(
  $$select public.alex_admin_update_vin_policy(903,'predefined_offline_command','local','basic','*',2,0,0,null,null,false)$$,
  '42501','mss_admin_step_up_required','revoked MSS session is denied'
);
reset role;
delete from public.mss_security_sessions where user_id='mss-admin-stepup-fixture';

-- A current, unrevoked, auth-bound TOTP step-up allows each correctly scoped operation.
insert into public.mss_security_sessions(user_id,auth_time,issuer,auth_provider,expires_at,totp_verified_until,admin_step_up_until)
select 'mss-admin-stepup-fixture',(auth.jwt()->>'auth_time')::bigint,'https://securetoken.google.com/malvin-df21d','password',pg_catalog.now()+interval '1 hour',pg_catalog.now()+interval '5 minutes',pg_catalog.now()+interval '5 minutes';
set local role authenticated;
select lives_ok(
  $$select public.alex_admin_update_vin_policy(904,'predefined_offline_command','local','basic','*',2,0,0,null,null,false)$$,
  'valid admin TOTP step-up permits Vin policy update'
);
select ok(public.alex_admin_vin_analytics(null) is not null,'valid admin TOTP step-up permits analytics access');
select lives_ok($$select public.mss_admin_centre()$$,'valid admin TOTP step-up permits MSS Security Centre access');

-- An administrator with the wrong operation permission is denied despite step-up.
reset role;
update public.alex_admin_memberships set permissions=array['viewVinAnalytics'] where user_id='mss-admin-stepup-fixture';
set local role authenticated;
select throws_ok(
  $$select public.alex_admin_update_vin_policy(905,'predefined_offline_command','local','basic','*',2,0,0,null,null,false)$$,
  '42501','admin_permission_required','valid TOTP does not replace operation-specific permission'
);

reset role;
update public.alex_admin_memberships set permissions=array['viewVinAnalytics','manageVinPolicies'],active=false where user_id='mss-admin-stepup-fixture';
select set_config('request.jwt.claims',pg_catalog.jsonb_build_object(
  'sub','mss-admin-stepup-fixture','role','authenticated','iss','https://securetoken.google.com/malvin-df21d',
  'auth_time',extract(epoch from pg_catalog.now())::bigint,'firebase',pg_catalog.jsonb_build_object('sign_in_provider','password')
)::text,true);
set local role authenticated;
select throws_ok(
  $$select public.alex_admin_vin_analytics(null)$$,
  '42501','admin_permission_required','inactive administrator membership is denied despite an active session'
);
reset role;
update public.alex_admin_memberships set active=true where user_id='mss-admin-stepup-fixture';

-- Ordinary active accounts cannot access admin operations, even with no session or guessed arguments.
insert into public.malvin_accounts(firebase_uid,email,account_status)
values('mss-ordinary-stepup-fixture','mss-ordinary-stepup-fixture@example.invalid','active')
on conflict(firebase_uid) do update set account_status='active';
select set_config('request.jwt.claims',pg_catalog.jsonb_build_object(
  'sub','mss-ordinary-stepup-fixture','role','authenticated','iss','https://securetoken.google.com/malvin-df21d',
  'auth_time',extract(epoch from pg_catalog.now())::bigint,'firebase',pg_catalog.jsonb_build_object('sign_in_provider','password')
)::text,true);
set local role authenticated;
select throws_ok(
  $$select public.alex_admin_vin_analytics(null)$$,
  '42501','admin_permission_required','ordinary user cannot access protected analytics'
);

-- Disabled Malvin accounts and non-Firebase/anonymous identities fail before permission checks.
reset role;
update public.malvin_accounts set account_status='disabled' where firebase_uid='mss-admin-stepup-fixture';
select set_config('request.jwt.claims',pg_catalog.jsonb_build_object(
  'sub','mss-admin-stepup-fixture','role','authenticated','iss','https://securetoken.google.com/malvin-df21d',
  'auth_time',extract(epoch from pg_catalog.now())::bigint,'firebase',pg_catalog.jsonb_build_object('sign_in_provider','password')
)::text,true);
set local role authenticated;
select throws_ok($$select public.mss_mpc_admin_summary()$$,'42501','malvin_account_not_active','disabled Malvin account cannot use admin RPCs');
select set_config('request.jwt.claims',pg_catalog.jsonb_build_object(
  'sub','mss-admin-stepup-fixture','role','authenticated','iss','https://securetoken.google.com/malvin-df21d',
  'auth_time',extract(epoch from pg_catalog.now())::bigint,'firebase',pg_catalog.jsonb_build_object('sign_in_provider','anonymous')
)::text,true);
select throws_ok($$select public.mss_mpc_admin_summary()$$,'42501','authentication_required','anonymous Firebase provider cannot use admin RPCs');

reset role;
select * from finish();
rollback;
