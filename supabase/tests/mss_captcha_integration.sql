-- Local-only transactional RPC integration. Claims and answers are synthetic fixtures.
begin;
select plan(13);
insert into public.malvin_accounts(firebase_uid,email,email_verified,account_status)
values('local-mss-captcha-fixture','mss@example.invalid',true,'active');
select set_config('request.jwt.claims',jsonb_build_object('sub','local-mss-captcha-fixture','role','authenticated',
  'email_verified',true,'iss','https://securetoken.google.com/malvin-df21d',
  'auth_time',extract(epoch from now())::bigint,'firebase',jsonb_build_object('sign_in_provider','password'))::text,true);
set local role authenticated;
select public.mss_resolve_session()->>'sessionId' as session_id \gset
select ok(not (public.mss_authorize_mode('basic',:'session_id'::uuid,'select')->>'authorized')::boolean,'Basic requires MHV before authorization');
select throws_ok($$select public.alex_save_my_config('basic','1.0.0','student','1.0.0',1,
  '{"requireVerbalAuthorization":true,"requireAdditionalConfirmation":true}'::jsonb,
  'a1000000-0000-4000-8000-000000000001')$$,'42501','mss_clearance_required','uncleared configuration save denied');
reset role;
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims','{"role":"service_role"}',true);
select ok((public.mss_captcha_issue('local-mss-captcha-fixture',:'session_id'::uuid,'local-fixture',
  'a1000000-0000-4000-8000-000000000002','mode:basic',repeat('a',64),now()+interval '15 seconds')->>'issued')::boolean,'challenge issued by service');
select ok(not (public.mss_captcha_verify('local-mss-captcha-fixture',:'session_id'::uuid,'local-fixture',
  'a1000000-0000-4000-8000-000000000002','mode:basic',repeat('b',64))->>'verified')::boolean,'wrong answer denied');
select public.mss_captcha_issue('local-mss-captcha-fixture',:'session_id'::uuid,'local-fixture',
  'a1000000-0000-4000-8000-000000000003','mode:basic',repeat('a',64),now()+interval '15 seconds');
reset role;
update public.mss_captcha_challenges set expires_at=now()-interval '1 second'
where challenge_id='a1000000-0000-4000-8000-000000000003';
set local role service_role;
select ok(not (public.mss_captcha_verify('local-mss-captcha-fixture',:'session_id'::uuid,'local-fixture',
  'a1000000-0000-4000-8000-000000000003','mode:basic',repeat('a',64))->>'verified')::boolean,'expired answer denied');
select public.mss_captcha_issue('local-mss-captcha-fixture',:'session_id'::uuid,'local-fixture',
  'a1000000-0000-4000-8000-000000000004','mode:basic',repeat('a',64),now()+interval '15 seconds');
select ok((public.mss_captcha_verify('local-mss-captcha-fixture',:'session_id'::uuid,'local-fixture',
  'a1000000-0000-4000-8000-000000000004','mode:basic',repeat('a',64))->>'verified')::boolean,'correct answer accepted');
select ok(not (public.mss_captcha_verify('local-mss-captcha-fixture',:'session_id'::uuid,'local-fixture',
  'a1000000-0000-4000-8000-000000000004','mode:basic',repeat('a',64))->>'verified')::boolean,'replayed answer denied');
reset role;
select ok((select captcha_verified_until>now() from public.mss_security_sessions where session_id=:'session_id'::uuid),'MHV persisted in session');
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims',jsonb_build_object('sub','local-mss-captcha-fixture','role','authenticated',
  'email_verified',true,'iss','https://securetoken.google.com/malvin-df21d',
  'auth_time',extract(epoch from now())::bigint,'firebase',jsonb_build_object('sign_in_provider','password'))::text,true);
set local role authenticated;
select ok((public.mss_authorize_mode('basic',:'session_id'::uuid,'select')->>'authorized')::boolean,'Basic authorized after MHV');
select lives_ok($$select public.alex_save_my_config('basic','1.0.0','student','1.0.0',1,
  '{"requireVerbalAuthorization":true,"requireAdditionalConfirmation":true}'::jsonb,
  'a1000000-0000-4000-8000-000000000001')$$,'authorized configuration persists');
select is((select intelligence_mode_id from public.alex_user_configs where user_id='local-mss-captcha-fixture'),'basic','saved mode is retrievable by its owner');
select ok(not (public.mss_authorize_mode('spindle_0_2',:'session_id'::uuid,'select')->>'authorized')::boolean,'Spindle 0.02 remains denied');
select ok(not (public.mss_authorize_mode('spindle_0_3',:'session_id'::uuid,'select')->>'authorized')::boolean,'Spindle 0.3 remains denied');
reset role;
select * from finish();
rollback;
