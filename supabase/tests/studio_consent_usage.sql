-- Local integration only. Synthetic claims exercise SQL authorization, not Firebase.
begin;
set local search_path = public, extensions;
select plan(10);
insert into public.malvin_accounts(firebase_uid,email,email_verified,account_status)
values('studio-consent-fixture','studio-consent@example.invalid',true,'active');
set local role authenticated;
set local request.jwt.claim.role = 'authenticated';
set local request.jwt.claims = '{"sub":"studio-consent-fixture","role":"authenticated","iss":"https://securetoken.google.com/malvin-df21d","firebase":{"sign_in_provider":"password"}}';
select is(public.alex_my_vin_usage()->>'cloudVins','0','No cloud use for new owner');
select throws_ok($$select public.alex_submit_my_local_report('local-test', current_date,7,1,1,0,1,'{}','{}','{}',array[1],'estimated_local_clock')$$,'42501','analytics_consent_required','Unconfirmed consent blocks uploads');
select is(public.alex_set_my_analytics_consent('granted')->>'status','granted','Owner can opt in');
select is(public.alex_submit_my_local_report('local-test',current_date,7,1,1,0,1,'{}','{}','{}',array[1],'estimated_local_clock')->>'ok','true','Aggregate accepted');
select is(public.alex_my_vin_usage()->>'localVins','7','Local usage visible');
select is(public.alex_my_vin_usage()->>'cloudVins','0','Local usage never charges cloud');
select is(public.alex_set_my_analytics_consent('denied')->>'status','denied','Owner can withdraw');
select is(public.alex_my_vin_usage()->>'localVins','0','Report removed after withdrawal');
select throws_ok($$select public.alex_submit_my_local_report('local-test',current_date,7,1,1,0,1,'{}','{}','{}',array[1],'estimated_local_clock')$$,'42501','analytics_consent_required','Withdrawal stops another submission');
reset role;
set local role service_role;
set local request.jwt.claim.role = 'service_role';
set local request.jwt.claims = '{"role":"service_role"}';
select is((select status from public.alex_analytics_consents where user_id='studio-consent-fixture' order by changed_at desc,id desc limit 1),'denied','Latest decision is visible to the account handler');
reset role;
select * from finish();
rollback;
