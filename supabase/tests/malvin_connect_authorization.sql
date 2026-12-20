-- Run only against the isolated malvin_connect_validation database after all migrations.
-- JWT claim settings below are synthetic database-test contexts, not signed Firebase tokens.
begin;
select no_plan();

-- Catalog and execution-grant posture.
select ok(to_regprocedure('public.malvin_create_connection(text,text,text,uuid,text,text,timestamptz)') is not null,'service-only connection creation RPC exists with the trusted owner parameter');
select ok(to_regprocedure('public.malvin_create_connection(text,text,text,text,text,text,timestamptz)') is null,'obsolete client-suppliable verifier RPC signature is removed');
select ok(to_regprocedure('public.malvin_rotate_activation_credential(text,uuid,timestamptz)') is not null,'atomic credential rotation RPC exists');
select ok(not has_function_privilege('anon','public.malvin_create_connection(text,text,text,uuid,text,text,timestamptz)','execute') and not has_function_privilege('anon','public.malvin_rotate_activation_credential(text,uuid,timestamptz)','execute'),'anonymous callers cannot execute connection creation or credential rotation');
select ok(not has_function_privilege('authenticated','public.malvin_create_connection(text,text,text,uuid,text,text,timestamptz)','execute') and not has_function_privilege('authenticated','public.malvin_rotate_activation_credential(text,uuid,timestamptz)','execute'),'authenticated callers cannot execute trusted connection creation or credential rotation');
select ok(has_function_privilege('service_role','public.malvin_create_connection(text,text,text,uuid,text,text,timestamptz)','execute') and has_function_privilege('service_role','public.malvin_rotate_activation_credential(text,uuid,timestamptz)','execute'),'trusted service role alone executes connection creation and rotation');
select ok(not has_function_privilege('anon','public.malvin_manage_connection(uuid,text)','execute') and not has_function_privilege('anon','public.malvin_set_connection_permission(uuid,text,boolean)','execute'),'anonymous callers cannot manage connections or permissions');
select ok(not has_function_privilege('service_role','public.malvin_manage_connection(uuid,text)','execute') and not has_function_privilege('service_role','public.malvin_set_connection_permission(uuid,text,boolean)','execute'),'service role no longer holds unnecessary owner-action execution grants');
select ok(has_function_privilege('authenticated','public.malvin_manage_connection(uuid,text)','execute') and has_function_privilege('authenticated','public.malvin_set_connection_permission(uuid,text,boolean)','execute'),'authenticated owners retain lifecycle and permission execution');
select ok((select count(*)=6 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('malvin_create_connection','malvin_rotate_activation_credential','malvin_manage_connection','malvin_set_connection_permission','malvin_registry_public','malvin_registry_abp_trust') and coalesce((select true from unnest(p.proconfig) c where c like 'search_path=pg_catalog%'),false)),'Malvin Connect SECURITY DEFINER helpers pin a catalog-only search path');

-- Owner fixtures. UIDs are deliberately non-UUID strings.
insert into public.malvin_accounts(firebase_uid,email,email_verified,display_name,account_created_at,last_sign_in_at,updated_at,account_status,restrictions)
values
('firebase:connect-A-01','connect-a@example.invalid',true,'Connect fixture A',now(),now(),now(),'active','[]'::jsonb),
('firebase:connect-B-02','connect-b@example.invalid',true,'Connect fixture B',now(),now(),now(),'active','[]'::jsonb),
('firebase:connect-restricted-05','connect-restricted@example.invalid',true,'Restricted fixture',now(),now(),now(),'restricted','["protected_services"]'::jsonb);
insert into public.mss_assistant_registry(assistant_id,user_id,status)
values
('10000000-0000-4000-8000-0000000000a1','firebase:connect-A-01','active'),
('10000000-0000-4000-8000-0000000000b2','firebase:connect-B-02','active'),
('10000000-0000-4000-8000-0000000000d3','firebase:connect-A-01','draft'),
('10000000-0000-4000-8000-0000000000a4','firebase:connect-A-01','archived');
insert into public.alex_user_configs(user_id,intelligence_mode_id,intelligence_mode_version,vin_policy_version,device_control,updated_at)
values('firebase:connect-A-01','basic','1.0.0',1,'{}'::jsonb,now());

-- Unauthorised execution paths.
set local role anon;
select set_config('request.jwt.claim.role','anon',true);
select set_config('request.jwt.claims','{"role":"anon"}',true);
select throws_ok($$select public.malvin_create_connection('forged-uid','x','malvin.gather','10000000-0000-4000-8000-0000000000a1','1.0.0',repeat('1',32),now()+interval '7 days')$$,'42501','permission denied for function malvin_create_connection','anonymous request cannot create a connection');
select throws_ok($$select public.malvin_manage_connection(gen_random_uuid(),'suspend')$$,'42501','permission denied for function malvin_manage_connection','anonymous request cannot manage a connection');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"sub":"firebase:connect-A-01","role":"authenticated","iss":"https://securetoken.google.com/malvin-df21d","auth_time":1700000101,"email_verified":true,"firebase":{"sign_in_provider":"password"}}',true);
select throws_ok($$select public.malvin_create_connection('firebase:connect-A-01','x','malvin.gather','10000000-0000-4000-8000-0000000000a1','1.0.0',repeat('1',32),now()+interval '7 days')$$,'42501','permission denied for function malvin_create_connection','authenticated client cannot bypass the trusted creation boundary');
reset role;

-- Account and assistant authorization gates under the trusted service role.
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
select throws_ok($$select public.malvin_create_connection('firebase:connect-restricted-05','x','malvin.gather','10000000-0000-4000-8000-0000000000a1','1.0.0',repeat('1',32),now()+interval '7 days')$$,'42501','malvin_account_not_active','restricted account cannot create connections through the trusted boundary');
select throws_ok($$select public.malvin_create_connection('firebase:connect-missing-99','x','malvin.gather','10000000-0000-4000-8000-0000000000a1','1.0.0',repeat('1',32),now()+interval '7 days')$$,'42501','malvin_account_not_active','missing account cannot create connections through the trusted boundary');
select throws_ok($$select public.malvin_create_connection('firebase:connect-A-01','x','malvin.gather','10000000-0000-4000-8000-0000000000b2','1.0.0',repeat('1',32),now()+interval '7 days')$$,'42501','assistant_not_eligible','another account assistant identity cannot be bound to this owner');
select throws_ok($$select public.malvin_create_connection('firebase:connect-A-01','x','malvin.gather','10000000-0000-4000-8000-0000000000a4','1.0.0',repeat('1',32),now()+interval '7 days')$$,'42501','assistant_not_eligible','archived Studio assistant is rejected for connection creation');
select throws_ok($$select public.malvin_create_connection('firebase:connect-A-01','x','malvin.gather','10000000-0000-4000-8000-0000000000d3','1.0.0',repeat('1',32),now()+interval '7 days')$$,'42501','assistant_not_eligible','draft Studio assistant is rejected until server-authorized activation');
update public.alex_user_configs set intelligence_mode_id='spindle_0_3', updated_at=now() where user_id='firebase:connect-A-01';
select throws_ok($$select public.malvin_create_connection('firebase:connect-A-01','x','malvin.gather','10000000-0000-4000-8000-0000000000a1','1.0.0',repeat('1',32),now()+interval '7 days')$$,'42501','valid_alex_configuration_required','intelligence mode outside application policy cannot create a connection');
update public.alex_user_configs set intelligence_mode_id='basic', updated_at=now() where user_id='firebase:connect-A-01';
select throws_ok($$select public.malvin_create_connection('firebase:connect-A-01','x','malvin.gather','10000000-0000-4000-8000-0000000000a1','1.0.0',repeat('z',32),now()+interval '7 days')$$,'22023','invalid_connection_request','malformed connection reference is rejected');
select throws_ok($$select public.malvin_create_connection('firebase:connect-A-01','x','malvin.gather','10000000-0000-4000-8000-0000000000a1','1.0.0',repeat('1',32),now()+interval '31 days')$$,'22023','invalid_connection_request','credential lifetime beyond thirty days is rejected');
select throws_ok($$select public.malvin_create_connection('firebase:connect-A-01','x','malvin.gather','10000000-0000-4000-8000-0000000000a1','1.0.0',repeat('1',32),now()-interval '1 day')$$,'22023','invalid_connection_request','already expired credential lifetime is rejected');
select throws_ok($$select public.malvin_create_connection('firebase:connect-A-01',null,'malvin.gather','10000000-0000-4000-8000-0000000000a1','1.0.0',repeat('1',32),now()+interval '7 days')$$,'22023','invalid_connection_request','null required parameter is rejected');

-- Valid owner creation with server-generated credential material.
select lives_ok($$select public.malvin_create_connection('firebase:connect-A-01','Fixture connection A','malvin.gather','10000000-0000-4000-8000-0000000000a1','1.0.0',repeat('1',32),now()+interval '7 days')$$,'verified active owner creates a connection for its own active assistant');
select ok((select count(*)=1 from public.malvin_app_connections where reference_id=repeat('1',32) and user_id='firebase:connect-A-01' and status='pending_activation'),'connection row binds the verified owner and starts pending activation');
select ok((select count(*)=1 from public.malvin_activation_credentials c join public.malvin_app_connections k on k.connection_id=c.connection_id where k.reference_id=repeat('1',32) and c.status='active' and c.verifier_sha256 ~ '^[a-f0-9]{64}$' and c.expires_at<=now()+interval '30 days'),'exactly one active credential stores only a SHA-256 verifier within the lifetime bound');
select ok((select count(*)=1 from public.alex_digital_activations where user_id='firebase:connect-A-01' and alex_id='10000000-0000-4000-8000-0000000000a1' and status='active'),'digital activation is recorded as active for the owner');
select ok((select count(*)=2 from public.malvin_permission_grants g join public.malvin_app_connections k on k.connection_id=g.connection_id where k.reference_id=repeat('1',32) and g.revoked_at is null and g.permission in ('text.respond','speech.respond')),'creation grants exactly the policy-required permissions');
select ok((select count(*)=1 from public.malvin_connection_events e join public.malvin_app_connections k on k.connection_id=e.connection_id where k.reference_id=repeat('1',32) and e.event_type='connection_created'),'transactional creation writes its audit event');
select throws_ok($$select public.malvin_create_connection('firebase:connect-A-01','Fixture connection A','malvin.gather','10000000-0000-4000-8000-0000000000a1','1.0.0',repeat('1',32),now()+interval '7 days')$$,'23505','connection_reference_already_used','connection reference identifiers cannot be reused');
select connection_id::text as conn_id from public.malvin_app_connections where reference_id=repeat('1',32)
\gset

-- Installation and session fixtures for lifecycle coverage.
insert into public.malvin_installations(connection_id,installation_public_id,runtime_version,client_identifier,status,activated_at)
values ((select connection_id from public.malvin_app_connections where reference_id=repeat('1',32)),'fixture-installation-completed-0001','1.0.0','fixture-client-a','installed',now());
insert into public.malvin_session_authorizations(installation_id,connection_id,verifier_sha256,scope,status,expires_at)
values ((select installation_id from public.malvin_installations where installation_public_id='fixture-installation-completed-0001'),(select connection_id from public.malvin_app_connections where reference_id=repeat('1',32)),repeat('1',64),array['text.respond','speech.respond','package.install']::text[],'active',now()+interval '1 hour');
insert into public.malvin_installations(connection_id,installation_public_id,runtime_version,client_identifier,status,activated_at)
values ((select connection_id from public.malvin_app_connections where reference_id=repeat('1',32)),'fixture-installation-unfinished-002','1.0.0','fixture-client-a','suspended',null);
insert into public.malvin_session_authorizations(installation_id,connection_id,verifier_sha256,scope,status,expires_at)
values ((select installation_id from public.malvin_installations where installation_public_id='fixture-installation-unfinished-002'),(select connection_id from public.malvin_app_connections where reference_id=repeat('1',32)),repeat('2',64),array['speech.respond','package.install']::text[],'suspended',now()+interval '1 hour');
update public.malvin_app_connections set status='active', installation_status='installed' where reference_id=repeat('1',32);

-- Atomic credential rotation for the verified owner.
select lives_ok($$select public.malvin_rotate_activation_credential('firebase:connect-A-01',(select connection_id from public.malvin_app_connections where reference_id=repeat('1',32)),now()+interval '7 days')$$,'verified owner rotates activation credentials atomically');
select ok((select count(*)=1 from public.malvin_activation_credentials c join public.malvin_app_connections k on k.connection_id=c.connection_id where k.reference_id=repeat('1',32) and c.status='active') and (select count(*)>=1 from public.malvin_activation_credentials c join public.malvin_app_connections k on k.connection_id=c.connection_id where k.reference_id=repeat('1',32) and c.status='rotated'),'rotation leaves exactly one active credential and marks prior credentials rotated');
select ok((select count(*)=1 from public.malvin_connection_events e join public.malvin_app_connections k on k.connection_id=e.connection_id where k.reference_id=repeat('1',32) and e.event_type='credentials_rotated'),'rotation writes its audit event');

-- Authenticated lifecycle transitions for the owning account.
reset role;
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"sub":"firebase:connect-A-01","role":"authenticated","iss":"https://securetoken.google.com/malvin-df21d","auth_time":1700000101,"email_verified":true,"firebase":{"sign_in_provider":"password"}}',true);
select lives_ok($$select public.malvin_manage_connection((select connection_id from public.malvin_app_connections where reference_id=repeat('1',32)),'suspend')$$,'owning account suspends its active connection');
select throws_ok($$select public.malvin_manage_connection((select connection_id from public.malvin_app_connections where reference_id=repeat('1',32)),'suspend')$$,'42501','invalid_connection_state','already suspended connection cannot be suspended again');
reset role;
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
select ok((select status='suspended' from public.malvin_app_connections where reference_id=repeat('1',32)) and (select count(*)=1 from public.malvin_session_authorizations s join public.malvin_app_connections k on k.connection_id=s.connection_id where k.reference_id=repeat('1',32) and s.status='suspended' and s.verifier_sha256=repeat('1',64)),'suspension suspends the connection and its active session authorizations');
reset role;
reset role;
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
update public.malvin_app_connections set expires_at=now()-interval '1 day' where reference_id=repeat('1',32);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"sub":"firebase:connect-A-01","role":"authenticated","iss":"https://securetoken.google.com/malvin-df21d","auth_time":1700000101,"email_verified":true,"firebase":{"sign_in_provider":"password"}}',true);
select throws_ok($$select public.malvin_manage_connection((select connection_id from public.malvin_app_connections where reference_id=repeat('1',32)),'resume')$$,'42501','connection_expired','expired connection cannot be resumed');
reset role;
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
update public.malvin_app_connections set expires_at=now()+interval '7 days' where reference_id=repeat('1',32);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"sub":"firebase:connect-A-01","role":"authenticated","iss":"https://securetoken.google.com/malvin-df21d","auth_time":1700000101,"email_verified":true,"firebase":{"sign_in_provider":"password"}}',true);
select lives_ok($$select public.malvin_manage_connection((select connection_id from public.malvin_app_connections where reference_id=repeat('1',32)),'resume')$$,'eligible suspended connection resumes for its owner');
reset role;
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
select ok((select status='active' and installation_status='installed' from public.malvin_app_connections where reference_id=repeat('1',32)),'resume restores the active installed connection state');
select ok((select scope @> array['text.respond','speech.respond','package.install']::text[] from public.malvin_session_authorizations s join public.malvin_installations i on i.installation_id=s.installation_id where i.installation_public_id='fixture-installation-completed-0001') and (select not (scope @> array['forged.permission']::text[]) from public.malvin_session_authorizations s join public.malvin_installations i on i.installation_id=s.installation_id where i.installation_public_id='fixture-installation-completed-0001'),'resumed session scope is recomputed from current grants plus the internal package scope');
select ok((select i.status='suspended' from public.malvin_installations i where i.installation_public_id='fixture-installation-unfinished-002') and (select s.status='suspended' from public.malvin_session_authorizations s join public.malvin_installations i on i.installation_id=s.installation_id where i.installation_public_id='fixture-installation-unfinished-002'),'unfinished installation and its session are never promoted to installed by resume');
reset role;

-- Permission management under the same authenticated owner.
reset role;
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
update public.malvin_application_policies set optional_permissions=array['conversation.history']::text[] where application_id='malvin.gather' and policy_version='1.0.0';
reset role;
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"sub":"firebase:connect-A-01","role":"authenticated","iss":"https://securetoken.google.com/malvin-df21d","auth_time":1700000101,"email_verified":true,"firebase":{"sign_in_provider":"password"}}',true);
select lives_ok($$select public.malvin_set_connection_permission((select connection_id from public.malvin_app_connections where reference_id=repeat('1',32)),'conversation.history',true)$$,'owner enables a policy-approved optional permission');
reset role;
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
select ok((select count(*)=1 from public.malvin_permission_grants g join public.malvin_app_connections k on k.connection_id=g.connection_id where k.reference_id=repeat('1',32) and g.permission='conversation.history' and g.revoked_at is null) and (select scope @> array['conversation.history']::text[] from public.malvin_session_authorizations s join public.malvin_installations i on i.installation_id=s.installation_id where i.installation_public_id='fixture-installation-completed-0001'),'enabled optional permission is granted and added to the live session scope');
reset role;
reset role;
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
insert into public.malvin_reasoning_conversations(conversation_id,user_id,alex_id,connection_id,installation_id,application_id,status,created_at,last_activity_at)
values ('90000000-0000-4000-8000-0000000000c1','firebase:connect-A-01','10000000-0000-4000-8000-0000000000a1',(select connection_id from public.malvin_app_connections where reference_id=repeat('1',32)),(select installation_id from public.malvin_installations where installation_public_id='fixture-installation-completed-0001'),'malvin.gather','active',now(),now());
insert into public.malvin_reasoning_messages(conversation_id,installation_id,role,content) values ('90000000-0000-4000-8000-0000000000c1',(select installation_id from public.malvin_installations where installation_public_id='fixture-installation-completed-0001'),'user','fixture turn one'),('90000000-0000-4000-8000-0000000000c1',(select installation_id from public.malvin_installations where installation_public_id='fixture-installation-completed-0001'),'assistant','fixture turn two');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"sub":"firebase:connect-A-01","role":"authenticated","iss":"https://securetoken.google.com/malvin-df21d","auth_time":1700000101,"email_verified":true,"firebase":{"sign_in_provider":"password"}}',true);
select lives_ok($$select public.malvin_set_connection_permission((select connection_id from public.malvin_app_connections where reference_id=repeat('1',32)),'conversation.history',false)$$,'owner withdraws consent for the optional permission');
reset role;
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
select ok((select count(*)=0 from public.malvin_permission_grants g join public.malvin_app_connections k on k.connection_id=g.connection_id where k.reference_id=repeat('1',32) and g.permission='conversation.history' and g.revoked_at is null) and (select not (scope @> array['conversation.history']::text[]) from public.malvin_session_authorizations s join public.malvin_installations i on i.installation_id=s.installation_id where i.installation_public_id='fixture-installation-completed-0001'),'withdrawn permission removes the active grant and the live session scope');
select ok((select count(*)=0 from public.malvin_reasoning_messages m join public.malvin_reasoning_conversations c on c.conversation_id=m.conversation_id where c.connection_id=(select connection_id from public.malvin_app_connections where reference_id=repeat('1',32))),'withdrawing conversation history consent deletes the stored conversation messages');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"sub":"firebase:connect-A-01","role":"authenticated","iss":"https://securetoken.google.com/malvin-df21d","auth_time":1700000101,"email_verified":true,"firebase":{"sign_in_provider":"password"}}',true);
select throws_ok($$select public.malvin_set_connection_permission((select connection_id from public.malvin_app_connections where reference_id=repeat('1',32)),'text.respond',true)$$,'42501','optional_permission_not_approved','required permission cannot be re-enabled as an escalation path');
select throws_ok($$select public.malvin_set_connection_permission((select connection_id from public.malvin_app_connections where reference_id=repeat('1',32)),'forged.permission',true)$$,'42501','optional_permission_not_approved','unapproved permission identifiers are rejected by application policy');

-- Cross-account authorization and suspended-state rejection.
reset role;
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"sub":"firebase:connect-B-02","role":"authenticated","iss":"https://securetoken.google.com/malvin-df21d","auth_time":1700000202,"email_verified":true,"firebase":{"sign_in_provider":"password"}}',true);
select throws_ok(format('select public.malvin_set_connection_permission(%L::uuid,''conversation.history'',true)', :'conn_id'),'42501','connection_unavailable','another account cannot change this connection permissions');
select throws_ok(format('select public.malvin_manage_connection(%L::uuid,''suspend'')', :'conn_id'),'P0002','connection_not_found','another account cannot manage this connection lifecycle');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"sub":"firebase:connect-restricted-05","role":"authenticated","iss":"https://securetoken.google.com/malvin-df21d","auth_time":1700000505,"email_verified":true,"firebase":{"sign_in_provider":"password"}}',true);
select throws_ok($$select public.malvin_manage_connection(gen_random_uuid(),'suspend')$$,'42501','malvin_account_not_active','restricted account cannot manage connections even for an unknown identifier');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"sub":"firebase:connect-A-01","role":"authenticated","iss":"https://securetoken.google.com/malvin-df21d","auth_time":1700000101,"email_verified":true,"firebase":{"sign_in_provider":"password"}}',true);
select lives_ok($$select public.malvin_manage_connection((select connection_id from public.malvin_app_connections where reference_id=repeat('1',32)),'suspend')$$,'owner suspends the connection before permission rejection coverage');
select throws_ok($$select public.malvin_set_connection_permission((select connection_id from public.malvin_app_connections where reference_id=repeat('1',32)),'conversation.history',true)$$,'42501','connection_unavailable','suspended connection cannot receive permission changes');
select lives_ok($$select public.malvin_manage_connection((select connection_id from public.malvin_app_connections where reference_id=repeat('1',32)),'resume')$$,'owner resumes the connection after permission rejection coverage');
reset role;
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
select ok((select not (scope @> array['conversation.history']::text[]) from public.malvin_session_authorizations s join public.malvin_installations i on i.installation_id=s.installation_id where i.installation_public_id='fixture-installation-completed-0001') and (select g.revoked_at is not null from public.malvin_permission_grants g join public.malvin_app_connections k on k.connection_id=g.connection_id where k.reference_id=repeat('1',32) and g.permission='conversation.history'),'revoked permission stays revoked and absent from resumed session scope');
reset role;

-- Revocation cascade and terminal-state rejection.
reset role;
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
insert into public.malvin_abp_packages(connection_id,application_id,policy_version,package_version,configuration_version,package_sha256,package_json,generation_status)
values ((select connection_id from public.malvin_app_connections where reference_id=repeat('1',32)),'malvin.gather','1.0.0','1.0.0',1,repeat('c',64),'{}'::jsonb,'ready');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"sub":"firebase:connect-A-01","role":"authenticated","iss":"https://securetoken.google.com/malvin-df21d","auth_time":1700000101,"email_verified":true,"firebase":{"sign_in_provider":"password"}}',true);
select lives_ok($$select public.malvin_manage_connection((select connection_id from public.malvin_app_connections where reference_id=repeat('1',32)),'revoke')$$,'owning account revokes the connection');
reset role;
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims','{"role":"service_role"}',true);
set local role service_role;
select ok((select k.status='revoked' and k.installation_status='revoked' from public.malvin_app_connections k where k.reference_id=repeat('1',32)) and (select count(*)=0 from public.malvin_activation_credentials c join public.malvin_app_connections k on k.connection_id=c.connection_id where k.reference_id=repeat('1',32) and c.status in ('active','used','rotated')) and (select count(*)=0 from public.malvin_session_authorizations s join public.malvin_app_connections k on k.connection_id=s.connection_id where k.reference_id=repeat('1',32) and s.status<>'revoked') and (select count(*)=0 from public.malvin_installations i join public.malvin_app_connections k on k.connection_id=i.connection_id where k.reference_id=repeat('1',32) and i.status<>'revoked') and (select count(*)=0 from public.malvin_permission_grants g join public.malvin_app_connections k on k.connection_id=g.connection_id where k.reference_id=repeat('1',32) and g.revoked_at is null) and (select count(*)=0 from public.malvin_abp_packages p join public.malvin_app_connections k on k.connection_id=p.connection_id where k.reference_id=repeat('1',32) and p.generation_status<>'revoked'),'revocation cascades to credentials, sessions, installations, grants and packages');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"sub":"firebase:connect-A-01","role":"authenticated","iss":"https://securetoken.google.com/malvin-df21d","auth_time":1700000101,"email_verified":true,"firebase":{"sign_in_provider":"password"}}',true);
select throws_ok($$select public.malvin_manage_connection((select connection_id from public.malvin_app_connections where reference_id=repeat('1',32)),'revoke')$$,'42501','invalid_connection_state','already revoked connection cannot be revoked again');
select throws_ok($$select public.malvin_manage_connection((select connection_id from public.malvin_app_connections where reference_id=repeat('1',32)),'resume')$$,'42501','connection_revoked','revoked connection cannot be resumed');
select throws_ok($$select public.malvin_set_connection_permission((select connection_id from public.malvin_app_connections where reference_id=repeat('1',32)),'conversation.history',true)$$,'42501','connection_unavailable','revoked connection cannot receive permission changes');

-- Legacy device security corrections and schema invariants remain intact.
reset role;
select ok(not exists(select 1 from (values ('devices'),('device_events'),('device_sessions'),('device_pairing_tokens')) as t(name) cross join (values ('anon'),('authenticated')) as r(role_name) where has_table_privilege(r.role_name,'public.'||t.name,'TRUNCATE') or has_table_privilege(r.role_name,'public.'||t.name,'TRIGGER') or has_table_privilege(r.role_name,'public.'||t.name,'REFERENCES')),'legacy device tables keep denying TRUNCATE, TRIGGER and REFERENCES to anon and authenticated');
select ok((select count(*)=4 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('devices','device_events','device_sessions','device_pairing_tokens') and c.relkind='r' and c.relrowsecurity),'all four legacy device tables retain row level security');
select ok((select count(*)=49 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r') and (select count(*)=49 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relrowsecurity),'all forty-nine public tables remain present with row level security enabled');

select * from finish();
rollback;
