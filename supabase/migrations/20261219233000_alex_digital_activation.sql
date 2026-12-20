-- Digital identity activation is independent of ANTP bytes, voice and hardware.
-- Both authorization paths serialize on mss-export:<verified UID> before quota checks.
begin;
alter table public.mss_assistant_registry
  add column first_digital_activated_at timestamptz,
  add column first_activation_kind text check(first_activation_kind in ('digital','physical_export'));
-- Existing physical provenance is derived only from an actual recorded export.
update public.mss_assistant_registry set first_activation_kind='physical_export' where first_exported_at is not null;

create table public.mss_digital_activation_requests (
  request_id uuid primary key,
  user_id text not null references public.malvin_accounts(firebase_uid),
  assistant_id uuid not null references public.mss_assistant_registry(assistant_id),
  session_id uuid not null, -- durable audit identifier; sessions may be pruned
  mode_id text not null references public.mss_mode_policies(mode_id),
  policy_version integer not null,
  activated_at timestamptz not null default now()
);
alter table public.mss_digital_activation_requests enable row level security;
revoke all on public.mss_digital_activation_requests from public,anon,authenticated,service_role;
create index mss_digital_activation_user_idx on public.mss_digital_activation_requests(user_id,activated_at);

create or replace function public.mss_activate_digital_assistant(p_user_id text,p_session_id uuid,p_assistant_id uuid,p_request_id uuid,p_mode_id text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare p public.mss_mode_policies%rowtype; prior public.mss_digital_activation_requests%rowtype; s public.mss_security_sessions%rowtype; u public.mss_user_security%rowtype; a public.mss_assistant_registry%rowtype; used_count integer; v_issue_count integer; limits public.mss_rate_limit_policies%rowtype; v_digital_status text;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'service_role_required' using errcode='42501'; end if;
  perform public.malvin_require_active_account(p_user_id);
  if p_request_id is null or p_assistant_id is null or p_session_id is null or p_mode_id is null then raise exception 'invalid_package_export' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('mss-export:'||p_user_id, 0));
  perform pg_advisory_xact_lock(hashtextextended('mss-activation-request:'||p_request_id::text,0));
  if exists(select 1 from public.mss_creation_requests where request_id=p_request_id) then raise exception 'request_id_reuse' using errcode='23505'; end if;
  select * into p from public.mss_mode_policies where mode_id=p_mode_id and enabled for update;
  if not found then raise exception 'mode_unavailable' using errcode='42501'; end if;
  select * into s from public.mss_security_sessions where session_id=p_session_id and user_id=p_user_id for update;
  if not found or s.revoked_at is not null or s.expires_at is null or s.expires_at<=now()
    or not coalesce(p_mode_id=any(s.authorised_modes),false)
    or s.authorised_policy_versions->>p_mode_id is distinct from p.policy_version::text then raise exception 'stale_or_missing_mode_clearance' using errcode='42501'; end if;
  select * into u from public.mss_user_security where user_id=p_user_id for update;
  if not found or u.eligibility_status<>'eligible' or u.risk_status<>'clear' then raise exception 'account_restricted' using errcode='42501'; end if;
  if not public.mav_age_eligible(p_user_id,p.minimum_age) then raise exception 'age_requirement_not_met' using errcode='42501'; end if;
  if p.require_totp and (not exists(select 1 from public.mss_totp_credentials where user_id=p_user_id and enabled_at is not null)
    or s.totp_verified_until is null or s.totp_verified_until<=now()) then raise exception 'totp_step_up_required' using errcode='42501'; end if;
  if p.agreement_version is not null and not exists(select 1 from public.mss_agreement_acceptances where user_id=p_user_id and agreement_version=p.agreement_version) then raise exception 'agreement_not_accepted' using errcode='42501'; end if;
  select * into a from public.mss_assistant_registry where assistant_id=p_assistant_id and user_id=p_user_id for update;
  if not found or a.status='archived' then raise exception 'assistant_identity_not_owned' using errcode='42501'; end if;
  -- Backend state, not client mode/email assertions, is authoritative.
  perform 1 from public.alex_user_configs where user_id=p_user_id and intelligence_mode_id=p_mode_id for share;
  if not found then raise exception 'valid_alex_configuration_required' using errcode='42501'; end if;
  if p.require_verified_email and not exists(select 1 from public.malvin_accounts where firebase_uid=p_user_id and email_verified) then
    raise exception 'verified_email_required' using errcode='42501';
  end if;
  select status into v_digital_status from public.alex_digital_activations where user_id=p_user_id and alex_id=p_assistant_id::text for update;
  if found and v_digital_status<>'active' then
    raise exception 'digital_activation_restricted' using errcode='42501';
  end if;
  select * into prior from public.mss_digital_activation_requests where request_id=p_request_id;
  if found then
    if prior.user_id is distinct from p_user_id or prior.assistant_id is distinct from p_assistant_id
      or prior.mode_id is distinct from p_mode_id or prior.session_id is distinct from p_session_id
      or prior.policy_version is distinct from p.policy_version then raise exception 'request_id_reuse' using errcode='23505'; end if;
    if a.status<>'active' then raise exception 'activation_no_longer_active' using errcode='42501'; end if;
    return jsonb_build_object('status',a.status,'duplicate',true,'firstDigitalActivatedAt',a.first_digital_activated_at,'firstActivationKind',a.first_activation_kind);
  end if;
  select * into limits from public.mss_rate_limit_policies where policy_key='package_export' for share;
  if not found then raise exception 'export_policy_unavailable' using errcode='55000'; end if;
  insert into public.mss_captcha_rate_limits(bucket_key,limit_kind,window_started_at,issue_count) values('u:'||p_user_id,'export',now(),1)
  on conflict(bucket_key,limit_kind) do update set issue_count=case when mss_captcha_rate_limits.window_started_at<now()-make_interval(secs=>limits.issue_window_seconds) then 1 else mss_captcha_rate_limits.issue_count+1 end,
    window_started_at=case when mss_captcha_rate_limits.window_started_at<now()-make_interval(secs=>limits.issue_window_seconds) then now() else mss_captcha_rate_limits.window_started_at end,updated_at=now()
  returning mss_captcha_rate_limits.issue_count into v_issue_count;
  if v_issue_count>limits.max_issues_per_window then raise exception 'package_export_rate_limited' using errcode='42900'; end if;
  if a.status='draft' then
    select count(*) into used_count from public.mss_assistant_registry where user_id=p_user_id and status='active';
    if used_count>=p.max_assistants then raise exception 'assistant_creation_limit' using errcode='42501'; end if;
    update public.mss_assistant_registry set status='active',updated_at=now() where assistant_id=p_assistant_id;
  end if;
  update public.mss_assistant_registry set first_digital_activated_at=coalesce(first_digital_activated_at,now()),
    first_activation_kind=coalesce(first_activation_kind,'digital'),updated_at=now() where assistant_id=p_assistant_id returning * into a;
  insert into public.mss_digital_activation_requests(request_id,user_id,assistant_id,session_id,mode_id,policy_version)
    values(p_request_id,p_user_id,p_assistant_id,p_session_id,p_mode_id,p.policy_version);
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,mode_id,outcome,metadata)
    values(p_user_id,p_user_id,'assistant.digital.activated',p_mode_id,'allowed',jsonb_build_object('assistantId',p_assistant_id,'requestId',p_request_id,'policyVersion',p.policy_version,'sessionId',p_session_id));
  return jsonb_build_object('status',a.status,'duplicate',false,'firstDigitalActivatedAt',a.first_digital_activated_at,'firstActivationKind',a.first_activation_kind);
end $$;
revoke all on function public.mss_activate_digital_assistant(text,uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.mss_activate_digital_assistant(text,uuid,uuid,uuid,text) to service_role;

create or replace function public.mss_authorize_package_export(p_user_id text,p_session_id uuid,p_assistant_id uuid,p_request_id uuid,p_mode_id text,p_sha256 text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare p public.mss_mode_policies%rowtype; prior public.mss_creation_requests%rowtype; s public.mss_security_sessions%rowtype; u public.mss_user_security%rowtype; a public.mss_assistant_registry%rowtype; used_count integer; v_issue_count integer; limits public.mss_rate_limit_policies%rowtype;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'service_role_required' using errcode='42501'; end if;
  perform public.malvin_require_active_account(p_user_id);
  if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' or p_request_id is null or p_assistant_id is null then raise exception 'invalid_package_export' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('mss-export:'||p_user_id, 0));
  perform pg_advisory_xact_lock(hashtextextended('mss-activation-request:'||p_request_id::text,0));
  if exists(select 1 from public.mss_digital_activation_requests where request_id=p_request_id) then raise exception 'request_id_reuse' using errcode='23505'; end if;
  select * into prior from public.mss_creation_requests where request_id=p_request_id for update;
  if found then
    if prior.user_id<>p_user_id or prior.assistant_id<>p_assistant_id or prior.mode_id<>p_mode_id or prior.package_sha256<>p_sha256 then raise exception 'request_id_reuse' using errcode='23505'; end if;
    return jsonb_build_object('authorized',prior.status in ('authorized','completed'),'duplicate',true,'status',prior.status);
  end if;
  select * into p from public.mss_mode_policies where mode_id=p_mode_id and enabled for update;
  if not found then raise exception 'mode_unavailable' using errcode='42501'; end if;
  select * into s from public.mss_security_sessions where session_id=p_session_id and user_id=p_user_id for update;
  if not found or s.revoked_at is not null or s.expires_at is null or s.expires_at<=now()
    or not coalesce(p_mode_id=any(s.authorised_modes),false)
    or s.authorised_policy_versions->>p_mode_id is distinct from p.policy_version::text then raise exception 'stale_or_missing_mode_clearance' using errcode='42501'; end if;
  select * into u from public.mss_user_security where user_id=p_user_id for update;
  if not found or u.eligibility_status<>'eligible' or u.risk_status<>'clear' then raise exception 'account_restricted' using errcode='42501'; end if;
  if not public.mav_age_eligible(p_user_id,p.minimum_age) then raise exception 'age_requirement_not_met' using errcode='42501'; end if;
  if p.require_totp and (not exists(select 1 from public.mss_totp_credentials where user_id=p_user_id and enabled_at is not null)
    or s.totp_verified_until is null or s.totp_verified_until<=now()) then raise exception 'totp_step_up_required' using errcode='42501'; end if;
  if p.agreement_version is not null and not exists(select 1 from public.mss_agreement_acceptances where user_id=p_user_id and agreement_version=p.agreement_version) then raise exception 'agreement_not_accepted' using errcode='42501'; end if;
  select * into a from public.mss_assistant_registry where assistant_id=p_assistant_id and user_id=p_user_id for update;
  if not found or a.status='archived' then raise exception 'assistant_identity_not_owned' using errcode='42501'; end if;
  select * into limits from public.mss_rate_limit_policies where policy_key='package_export' for share;
  if not found then raise exception 'export_policy_unavailable' using errcode='55000'; end if;
  insert into public.mss_captcha_rate_limits(bucket_key,limit_kind,window_started_at,issue_count) values('u:'||p_user_id,'export',now(),1)
  on conflict(bucket_key,limit_kind) do update set issue_count=case when mss_captcha_rate_limits.window_started_at<now()-make_interval(secs=>limits.issue_window_seconds) then 1 else mss_captcha_rate_limits.issue_count+1 end,
    window_started_at=case when mss_captcha_rate_limits.window_started_at<now()-make_interval(secs=>limits.issue_window_seconds) then now() else mss_captcha_rate_limits.window_started_at end,updated_at=now()
  returning mss_captcha_rate_limits.issue_count into v_issue_count;
  if v_issue_count>limits.max_issues_per_window then raise exception 'package_export_rate_limited' using errcode='42900'; end if;
  if a.status='draft' then
    select count(*) into used_count from public.mss_assistant_registry where user_id=p_user_id and status='active';
    if used_count>=p.max_assistants then raise exception 'assistant_creation_limit' using errcode='42501'; end if;
    update public.mss_assistant_registry set status='active',first_activation_kind=coalesce(first_activation_kind,'physical_export'),updated_at=now() where assistant_id=p_assistant_id;
  end if;
  insert into public.mss_creation_requests(request_id,user_id,assistant_id,mode_id,package_sha256,status,policy_version) values(p_request_id,p_user_id,p_assistant_id,p_mode_id,p_sha256,'authorized',p.policy_version);
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,mode_id,outcome,metadata) values(p_user_id,p_user_id,'package.export.authorized',p_mode_id,'allowed',jsonb_build_object('sha256',p_sha256,'requestId',p_request_id));
  return jsonb_build_object('authorized',true,'duplicate',false,'requestId',p_request_id);
end $$;

create or replace function public.mss_complete_package_export(p_user_id text,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare r public.mss_creation_requests%rowtype;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'service_role_required' using errcode='42501'; end if;
  perform public.malvin_require_active_account(p_user_id);
  perform pg_advisory_xact_lock(hashtextextended('mss-export:'||p_user_id,0));
  select * into r from public.mss_creation_requests where request_id=p_request_id and user_id=p_user_id and status in ('authorized','completed') for update;
  if not found then raise exception 'export_authorization_missing' using errcode='42501'; end if;
  perform 1 from public.mss_assistant_registry where assistant_id=r.assistant_id and user_id=p_user_id and status='active' for update;
  if not found then raise exception 'assistant_identity_not_owned' using errcode='42501'; end if;
  update public.mss_creation_requests set status='completed',completed_at=coalesce(completed_at,now()) where request_id=p_request_id returning * into r;
  update public.mss_assistant_registry set first_exported_at=coalesce(first_exported_at,r.completed_at),first_activation_kind=coalesce(first_activation_kind,'physical_export'),updated_at=now() where assistant_id=r.assistant_id;
  return jsonb_build_object('completed',true,'requestId',r.request_id);
end $$;
commit;
