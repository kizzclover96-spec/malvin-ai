-- Local-only repair for isolated PostgreSQL test databases after all five migrations.
-- Existing function grants are preserved; the new internal helper is revoked from API roles.
begin;

create or replace function public.mav_get_my_status()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid text:=auth.jwt()->>'sub'; v_session jsonb;
begin
  if auth.role()<>'authenticated' or nullif(v_uid,'') is null then raise exception 'authentication_required' using errcode='42501'; end if;
  v_session:=public.mss_resolve_session();
  update public.mav_verification_sessions set status='expired',updated_at=now(),completed_at=coalesce(completed_at,now())
    where user_id=v_uid and mss_session_id=(v_session->>'sessionId')::uuid and status in ('awaiting_verification','processing','manual_review_required') and expires_at<=now();
  return jsonb_build_object(
    'methods',(select coalesce(jsonb_agg(jsonb_build_object('methodId',method_id,'displayName',display_name,'category',method_category,'available',approved and availability_status='available','availabilityStatus',availability_status,'assuranceLevel',assurance_level,'supportedThresholds',supported_thresholds,'unavailableReason',unavailable_reason) order by method_id),'[]'::jsonb) from public.mav_verification_methods),
    'attestation',(select jsonb_build_object('status',case when age_attestation_revoked_at is not null then 'revoked' when age_verification_status='verified' and age_attestation_expires_at<=now() then 'expired' else age_verification_status end,'verifiedThreshold',case when public.mav_age_eligible(v_uid,16::smallint) then age_verified_level else null end,'verifiedAt',case when age_verification_status='verified' and age_attestation_revoked_at is null and (age_attestation_expires_at is null or age_attestation_expires_at>now()) then age_verified_at else null end,'expiresAt',age_attestation_expires_at,'revoked',age_attestation_revoked_at is not null) from public.mss_user_security where user_id=v_uid),
    'privacy',jsonb_build_object('documentsEnabled',false,'biometricProcessingEnabled',false,'retainsFullDateOfBirth',false,'retainsIdentityDocumentImages',false,'retainsRawOcr',false)
  );
end $$;

create or replace function public.mav_complete_verification(
  p_verification_id uuid,p_result_status text,p_verified_threshold smallint,p_assurance_level text,p_audit_reference uuid,p_expires_at timestamptz
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.mav_verification_sessions%rowtype; m public.mav_verification_methods%rowtype; p public.mss_mode_policies%rowtype; v_status text; existing public.mss_user_security%rowtype;
begin
  if auth.role()<>'service_role' then raise exception 'service_role_required' using errcode='42501'; end if;
  if p_result_status is null or p_result_status not in ('verified','insufficient_age','unable_to_verify') then raise exception 'invalid_mav_result' using errcode='22023'; end if;
  select * into v from public.mav_verification_sessions where verification_id=p_verification_id for update;
  if not found then raise exception 'mav_session_not_found' using errcode='P0002'; end if;
  if v.status in ('verified','insufficient_age','unable_to_verify') then return jsonb_build_object('status',v.status,'duplicate',true); end if;
  if v.status not in ('awaiting_verification','processing') or v.expires_at<=now() then
    if v.expires_at<=now() and v.status in ('awaiting_verification','processing') then update public.mav_verification_sessions set status='expired',completed_at=now(),updated_at=now() where verification_id=v.verification_id; end if;
    raise exception 'mav_session_expired_or_inactive' using errcode='42501';
  end if;
  if not exists(select 1 from public.mss_security_sessions where session_id=v.mss_session_id and user_id=v.user_id and revoked_at is null and expires_at>now()) then raise exception 'mss_session_revoked_or_expired' using errcode='42501'; end if;
  select * into m from public.mav_verification_methods where method_id=v.method_id for share;
  select * into p from public.mss_mode_policies where mode_id=v.mode_id;
  if not found or not m.approved or m.availability_status<>'available' or not p.age_verification_available or m.method_version<>v.method_version or v.policy_version<>p.policy_version then raise exception 'mav_method_or_policy_stale' using errcode='42501'; end if;
  if p_result_status='verified' and (p_verified_threshold not in (16,18) or p_verified_threshold<v.requested_threshold or not (p_verified_threshold=any(m.supported_thresholds)) or p_assurance_level is distinct from m.assurance_level or p_audit_reference is null) then raise exception 'mav_result_evidence_invalid' using errcode='22023'; end if;
  if p_result_status='verified' and ((m.attestation_ttl_seconds is null and p_expires_at is not null) or (m.attestation_ttl_seconds is not null and (p_expires_at is null or p_expires_at<=now() or p_expires_at>now()+make_interval(secs=>m.attestation_ttl_seconds)))) then raise exception 'mav_attestation_expiry_invalid' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('mav-attestation:'||v.user_id,0));
  if p_result_status='verified' then
    insert into public.mss_user_security(user_id,age_verification_status,age_verified_level,age_attestation_method,age_attestation_method_version,age_assurance_level,age_verified_at,age_policy_version,age_attestation_expires_at,age_attestation_revoked_at,age_audit_reference)
    values(v.user_id,'verified',p_verified_threshold,v.method_id,m.method_version,p_assurance_level,now(),p.policy_version,p_expires_at,null,p_audit_reference)
    on conflict(user_id) do update set age_verification_status='verified',age_verified_level=excluded.age_verified_level,age_attestation_method=excluded.age_attestation_method,age_attestation_method_version=excluded.age_attestation_method_version,age_assurance_level=excluded.age_assurance_level,age_verified_at=excluded.age_verified_at,age_policy_version=excluded.age_policy_version,age_attestation_expires_at=excluded.age_attestation_expires_at,age_attestation_revoked_at=null,age_audit_reference=excluded.age_audit_reference,updated_at=now();
    v_status:='verified';
  else
    select * into existing from public.mss_user_security where user_id=v.user_id for update;
    v_status:=p_result_status;
    if existing.user_id is null or not public.mav_age_eligible(v.user_id,16::smallint) then
      insert into public.mss_user_security(user_id,age_verification_status,age_verified_level,updated_at) values(v.user_id,p_result_status,null,now())
      on conflict(user_id) do update set age_verification_status=excluded.age_verification_status,age_verified_level=null,updated_at=now();
    end if;
  end if;
  update public.mav_verification_sessions set status=v_status,completed_at=now(),updated_at=now() where verification_id=v.verification_id;
  insert into public.mav_verification_attempts(user_id,verification_id,method_id,outcome) values(v.user_id,v.verification_id,v.method_id,v_status);
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,mode_id,outcome,metadata) values(null,v.user_id,'mav.verification.completed',v.mode_id,case when v_status='verified' then 'allowed' else 'denied' end,jsonb_build_object('methodId',v.method_id,'status',v_status,'threshold',case when v_status='verified' then p_verified_threshold else null end,'assuranceLevel',case when v_status='verified' then p_assurance_level else null end,'policyVersion',p.policy_version,'auditReference',p_audit_reference));
  return jsonb_build_object('status',v_status,'verifiedThreshold',case when v_status='verified' then p_verified_threshold else null end,'expiresAt',case when v_status='verified' then p_expires_at else null end,'duplicate',false);
end $$;

create or replace function public.mss_authorize_mode(p_mode_id text,p_session_id uuid,p_scope text default 'select')
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid text := auth.jwt() ->> 'sub'; p public.mss_mode_policies%rowtype; u public.mss_user_security%rowtype; s public.mss_security_sessions%rowtype;
  v_email_ok boolean := coalesce((auth.jwt() ->> 'email_verified')::boolean, false); v_captcha_ok boolean := false; v_eligible boolean := false;
  v_age_ok boolean := false; v_totp_enrolled boolean := false; v_totp_ok boolean := false; v_agreement_ok boolean := false; req jsonb := '[]'::jsonb;
  v_eligibility_required boolean; v_selected_authorized boolean := false; v_requirements_ok boolean := false;
begin
  if auth.role()<>'authenticated' or nullif(v_uid,'') is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if p_scope is null or p_scope not in ('select','ongoing','export','admin') or not public.mss_active_session_matches(v_uid,p_session_id) then raise exception 'security_session_invalid' using errcode='42501'; end if;
  select * into p from public.mss_mode_policies where mode_id=p_mode_id and enabled;
  if not found then return jsonb_build_object('authorized',false,'modeId',p_mode_id,'reason','mode_unavailable','requirements','[]'::jsonb); end if;
  select * into u from public.mss_user_security where user_id=v_uid;
  if not found then insert into public.mss_user_security(user_id,eligibility_status,risk_status) values(v_uid,'eligible','clear') on conflict do nothing; select * into u from public.mss_user_security where user_id=v_uid; end if;
  select * into s from public.mss_security_sessions where session_id=p_session_id and user_id=v_uid for update;
  if not found or s.revoked_at is not null or s.expires_at is null or s.expires_at<=now()
    or s.auth_time is distinct from nullif(auth.jwt()->>'auth_time','')::bigint
    or s.issuer is distinct from coalesce(auth.jwt()->>'iss','')
    or s.auth_provider is distinct from coalesce(auth.jwt()->'firebase'->>'sign_in_provider',auth.jwt()->>'provider','unknown') then
    raise exception 'security_session_invalid' using errcode='42501';
  end if;
  v_selected_authorized := coalesce(p_mode_id=any(s.authorised_modes),false)
    and (s.authorised_policy_versions->>p_mode_id is not distinct from p.policy_version::text);
  v_captcha_ok := coalesce(s.captcha_verified_until>now(),false) or v_selected_authorized;
  v_eligible := coalesce(u.eligibility_status='eligible' and u.risk_status='clear',false);
  v_eligibility_required := coalesce(p.require_account_eligibility or u.eligibility_status in ('suspended','rejected') or u.risk_status='blocked',false);
  v_age_ok := coalesce(public.mav_age_eligible(v_uid,p.minimum_age),false);
  select exists(select 1 from public.mss_totp_credentials t where t.user_id=v_uid and t.enabled_at is not null) into v_totp_enrolled;
  v_totp_ok := coalesce(not p.require_totp or (v_totp_enrolled and (p_scope='ongoing' or coalesce(s.totp_verified_until>now(),false))),false);
  v_agreement_ok := coalesce(p.agreement_version is null or exists(select 1 from public.mss_agreement_acceptances a where a.user_id=v_uid and a.agreement_version=p.agreement_version),false);

  if p.require_captcha then req := req || jsonb_build_array(jsonb_build_object('id','captcha','label','Malvin CAPTCHA','required',coalesce(p_scope='select' and not v_selected_authorized,false),'complete',coalesce(v_captcha_ok or (p_scope in ('ongoing','export')),false),'available',true,'action','captcha')); end if;
  if p.require_verified_email then req := req || jsonb_build_array(jsonb_build_object('id','email','label','Verified email','required',true,'complete',v_email_ok,'available',true,'action','email')); end if;
  if v_eligibility_required then req := req || jsonb_build_array(jsonb_build_object('id','eligibility','label','Account eligibility and risk assessment','required',true,'complete',v_eligible,'available',true,'action','eligibility','status',u.eligibility_status,'riskStatus',u.risk_status)); end if;
  if p.minimum_age is not null then req := req || jsonb_build_array(jsonb_build_object('id','age','label',format('Age %s+',p.minimum_age),'required',true,'complete',v_age_ok,'available',coalesce(p.age_verification_available and exists(select 1 from public.mav_verification_methods where approved and availability_status='available' and p.minimum_age=any(supported_thresholds)),false),'action','mav','minimumAge',p.minimum_age,'status',case when u.age_verification_status='verified' and u.age_attestation_revoked_at is not null then 'revoked' when u.age_verification_status='verified' and u.age_attestation_expires_at<=now() then 'expired' else u.age_verification_status end)); end if;
  if p.require_totp then req := req || jsonb_build_array(jsonb_build_object('id','totp','label','TOTP two-factor authorisation','required',coalesce((p_scope in ('select','export','admin') and not coalesce(s.totp_verified_until>now(),false)) or not v_totp_enrolled,false),'complete',v_totp_ok,'available',true,'action','totp','enrolled',v_totp_enrolled)); end if;
  if p.agreement_version is not null then req := req || jsonb_build_array(jsonb_build_object('id','agreement','label','Advanced capability agreement','required',true,'complete',v_agreement_ok,'available',true,'action','agreement','version',p.agreement_version)); end if;
  if p_scope='ongoing' then req := req || jsonb_build_array(jsonb_build_object('id','mode_clearance','label','Current session mode authorization','required',true,'complete',v_selected_authorized,'available',true,'action','select_mode')); end if;
  select not exists(select 1 from jsonb_array_elements(req) r where r->>'required'='true' and ((r->>'complete') is distinct from 'true' or (r->>'available') is distinct from 'true')) into v_requirements_ok;
  if v_requirements_ok and v_eligible and p_scope='select' then update public.mss_security_sessions set authorised_modes=array(select distinct unnest(authorised_modes||p_mode_id)),authorised_policy_versions=authorised_policy_versions||jsonb_build_object(p_mode_id,p.policy_version) where session_id=p_session_id and user_id=v_uid and revoked_at is null and expires_at>now(); end if;
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,mode_id,outcome,metadata) values(v_uid,v_uid,'mode.authorization.checked',p_mode_id,
    case when v_requirements_ok and v_eligible then 'allowed' else 'denied' end,jsonb_build_object('policyVersion',p.policy_version,'scope',p_scope));
  return jsonb_build_object('authorized',coalesce(v_requirements_ok and v_eligible,false),'modeId',p_mode_id,'policyVersion',p.policy_version,'requirements',req,'ageVerificationAvailable',coalesce(p.age_verification_available,false),'creationLimit',p.max_assistants);
end $$;

create or replace function public.mss_authorize_package_export(p_user_id text,p_session_id uuid,p_assistant_id uuid,p_request_id uuid,p_mode_id text,p_sha256 text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare p public.mss_mode_policies%rowtype; prior public.mss_creation_requests%rowtype; s public.mss_security_sessions%rowtype; u public.mss_user_security%rowtype; a public.mss_assistant_registry%rowtype; used_count integer; v_issue_count integer; limits public.mss_rate_limit_policies%rowtype;
begin
  if auth.role()<>'service_role' then raise exception 'service_role_required' using errcode='42501'; end if;
  if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' or p_request_id is null or p_assistant_id is null then raise exception 'invalid_package_export' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('mss-export:'||p_user_id, 0));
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
  select * into limits from public.mss_rate_limit_policies where policy_key='package_export';
  if not found then raise exception 'export_policy_unavailable' using errcode='55000'; end if;
  insert into public.mss_captcha_rate_limits(bucket_key,limit_kind,window_started_at,issue_count) values('u:'||p_user_id,'export',now(),1)
  on conflict(bucket_key,limit_kind) do update set issue_count=case when mss_captcha_rate_limits.window_started_at<now()-make_interval(secs=>limits.issue_window_seconds) then 1 else mss_captcha_rate_limits.issue_count+1 end,
    window_started_at=case when mss_captcha_rate_limits.window_started_at<now()-make_interval(secs=>limits.issue_window_seconds) then now() else mss_captcha_rate_limits.window_started_at end,updated_at=now()
  returning mss_captcha_rate_limits.issue_count into v_issue_count;
  if v_issue_count>limits.max_issues_per_window then raise exception 'package_export_rate_limited' using errcode='42900'; end if;
  if a.status='draft' then
    select count(*) into used_count from public.mss_assistant_registry where user_id=p_user_id and status='active';
    if used_count>=p.max_assistants then raise exception 'assistant_creation_limit' using errcode='42501'; end if;
    update public.mss_assistant_registry set status='active',first_exported_at=coalesce(first_exported_at,now()),updated_at=now() where assistant_id=p_assistant_id;
  end if;
  insert into public.mss_creation_requests(request_id,user_id,assistant_id,mode_id,package_sha256,status,policy_version) values(p_request_id,p_user_id,p_assistant_id,p_mode_id,p_sha256,'authorized',p.policy_version);
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,mode_id,outcome,metadata) values(p_user_id,p_user_id,'package.export.authorized',p_mode_id,'allowed',jsonb_build_object('sha256',p_sha256,'requestId',p_request_id));
  return jsonb_build_object('authorized',true,'duplicate',false,'requestId',p_request_id);
end $$;


-- Account-status authorization correction, kept atomic with the existing MAV/MSS repairs.
-- Central active-account gate for protected authenticated and service RPCs.
-- Authenticated identity always comes from Firebase JWT claims; service callers
-- may name a target UID only because service_role is a trusted backend boundary.
create or replace function public.malvin_require_active_account(p_user_id text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := auth.role();
  v_claims jsonb := auth.jwt();
  v_uid text;
  v_status text;
  v_issuer text;
  v_provider text;
begin
  if v_role = 'authenticated' then
    v_uid := v_claims->>'sub';
    v_issuer := coalesce(v_claims->>'iss','');
    v_provider := coalesce(v_claims->'firebase'->>'sign_in_provider',v_claims->>'provider','');
    if nullif(v_uid,'') is null
      or (p_user_id is not null and p_user_id is distinct from v_uid)
      or v_issuer <> 'https://securetoken.google.com/malvin-df21d'
      or nullif(v_provider,'') is null
      or v_provider = 'anonymous'
    then
      raise exception 'authentication_required' using errcode='42501';
    end if;
  elsif v_role = 'service_role' then
    v_uid := p_user_id;
  else
    raise exception 'authentication_required' using errcode='42501';
  end if;

  if nullif(v_uid,'') is null then
    raise exception 'malvin_account_not_active' using errcode='42501';
  end if;

  -- Hold a shared row lock through the calling transaction. A concurrent
  -- restriction/disable update must serialize with the protected operation.
  select a.account_status into v_status
  from public.malvin_accounts a
  where a.firebase_uid = v_uid
  for share;

  if not found or v_status is distinct from 'active' then
    raise exception 'malvin_account_not_active' using errcode='42501';
  end if;
  return v_uid;
end;
$$;

revoke all on function public.malvin_require_active_account(text) from public, anon, authenticated, service_role;
create or replace function public.mss_resolve_session()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid text:=auth.jwt()->>'sub'; v_auth_time bigint; v_issuer text:=coalesce(auth.jwt()->>'iss',''); v_provider text:=coalesce(auth.jwt()->'firebase'->>'sign_in_provider',auth.jwt()->>'provider','unknown'); s public.mss_security_sessions%rowtype;
begin
  if auth.role()<>'authenticated' or nullif(v_uid,'') is null then raise exception 'authentication_required' using errcode='42501'; end if;
  v_uid := public.malvin_require_active_account(null);
  if coalesce(auth.jwt()->>'auth_time','') !~ '^\d{1,12}$' then raise exception 'trusted_auth_time_missing' using errcode='42501'; end if;
  v_auth_time:=(auth.jwt()->>'auth_time')::bigint;
  insert into public.mss_security_sessions(user_id,auth_time,issuer,auth_provider,expires_at) values(v_uid,v_auth_time,v_issuer,v_provider,now()+interval '12 hours') on conflict(user_id,auth_time,issuer,auth_provider) do nothing;
  select * into s from public.mss_security_sessions where user_id=v_uid and auth_time=v_auth_time and issuer=v_issuer and auth_provider=v_provider;
  if not found or s.revoked_at is not null or s.expires_at<=now() then raise exception 'security_session_expired' using errcode='42501'; end if;
  delete from public.mss_security_sessions where user_id=v_uid and expires_at<now()-interval '30 days';
  return jsonb_build_object('sessionId',s.session_id,'expiresAt',s.expires_at);
end $$;

create or replace function public.mss_authorize_mode(p_mode_id text,p_session_id uuid,p_scope text default 'select')
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid text := auth.jwt() ->> 'sub'; p public.mss_mode_policies%rowtype; u public.mss_user_security%rowtype; s public.mss_security_sessions%rowtype;
  v_email_ok boolean := coalesce((auth.jwt() ->> 'email_verified')::boolean, false); v_captcha_ok boolean := false; v_eligible boolean := false;
  v_age_ok boolean := false; v_totp_enrolled boolean := false; v_totp_ok boolean := false; v_agreement_ok boolean := false; req jsonb := '[]'::jsonb;
  v_eligibility_required boolean; v_selected_authorized boolean := false; v_requirements_ok boolean := false;
begin
  if auth.role()<>'authenticated' or nullif(v_uid,'') is null then raise exception 'authentication_required' using errcode='42501'; end if;
  v_uid := public.malvin_require_active_account(null);
  if p_scope is null or p_scope not in ('select','ongoing','export','admin') or not public.mss_active_session_matches(v_uid,p_session_id) then raise exception 'security_session_invalid' using errcode='42501'; end if;
  select * into p from public.mss_mode_policies where mode_id=p_mode_id and enabled;
  if not found then return jsonb_build_object('authorized',false,'modeId',p_mode_id,'reason','mode_unavailable','requirements','[]'::jsonb); end if;
  select * into u from public.mss_user_security where user_id=v_uid;
  if not found then insert into public.mss_user_security(user_id,eligibility_status,risk_status) values(v_uid,'eligible','clear') on conflict do nothing; select * into u from public.mss_user_security where user_id=v_uid; end if;
  select * into s from public.mss_security_sessions where session_id=p_session_id and user_id=v_uid for update;
  if not found or s.revoked_at is not null or s.expires_at is null or s.expires_at<=now()
    or s.auth_time is distinct from nullif(auth.jwt()->>'auth_time','')::bigint
    or s.issuer is distinct from coalesce(auth.jwt()->>'iss','')
    or s.auth_provider is distinct from coalesce(auth.jwt()->'firebase'->>'sign_in_provider',auth.jwt()->>'provider','unknown') then
    raise exception 'security_session_invalid' using errcode='42501';
  end if;
  v_selected_authorized := coalesce(p_mode_id=any(s.authorised_modes),false)
    and (s.authorised_policy_versions->>p_mode_id is not distinct from p.policy_version::text);
  v_captcha_ok := coalesce(s.captcha_verified_until>now(),false) or v_selected_authorized;
  v_eligible := coalesce(u.eligibility_status='eligible' and u.risk_status='clear',false);
  v_eligibility_required := coalesce(p.require_account_eligibility or u.eligibility_status in ('suspended','rejected') or u.risk_status='blocked',false);
  v_age_ok := coalesce(public.mav_age_eligible(v_uid,p.minimum_age),false);
  select exists(select 1 from public.mss_totp_credentials t where t.user_id=v_uid and t.enabled_at is not null) into v_totp_enrolled;
  v_totp_ok := coalesce(not p.require_totp or (v_totp_enrolled and (p_scope='ongoing' or coalesce(s.totp_verified_until>now(),false))),false);
  v_agreement_ok := coalesce(p.agreement_version is null or exists(select 1 from public.mss_agreement_acceptances a where a.user_id=v_uid and a.agreement_version=p.agreement_version),false);

  if p.require_captcha then req := req || jsonb_build_array(jsonb_build_object('id','captcha','label','Malvin CAPTCHA','required',coalesce(p_scope='select' and not v_selected_authorized,false),'complete',coalesce(v_captcha_ok or (p_scope in ('ongoing','export')),false),'available',true,'action','captcha')); end if;
  if p.require_verified_email then req := req || jsonb_build_array(jsonb_build_object('id','email','label','Verified email','required',true,'complete',v_email_ok,'available',true,'action','email')); end if;
  if v_eligibility_required then req := req || jsonb_build_array(jsonb_build_object('id','eligibility','label','Account eligibility and risk assessment','required',true,'complete',v_eligible,'available',true,'action','eligibility','status',u.eligibility_status,'riskStatus',u.risk_status)); end if;
  if p.minimum_age is not null then req := req || jsonb_build_array(jsonb_build_object('id','age','label',format('Age %s+',p.minimum_age),'required',true,'complete',v_age_ok,'available',coalesce(p.age_verification_available and exists(select 1 from public.mav_verification_methods where approved and availability_status='available' and p.minimum_age=any(supported_thresholds)),false),'action','mav','minimumAge',p.minimum_age,'status',case when u.age_verification_status='verified' and u.age_attestation_revoked_at is not null then 'revoked' when u.age_verification_status='verified' and u.age_attestation_expires_at<=now() then 'expired' else u.age_verification_status end)); end if;
  if p.require_totp then req := req || jsonb_build_array(jsonb_build_object('id','totp','label','TOTP two-factor authorisation','required',coalesce((p_scope in ('select','export','admin') and not coalesce(s.totp_verified_until>now(),false)) or not v_totp_enrolled,false),'complete',v_totp_ok,'available',true,'action','totp','enrolled',v_totp_enrolled)); end if;
  if p.agreement_version is not null then req := req || jsonb_build_array(jsonb_build_object('id','agreement','label','Advanced capability agreement','required',true,'complete',v_agreement_ok,'available',true,'action','agreement','version',p.agreement_version)); end if;
  if p_scope='ongoing' then req := req || jsonb_build_array(jsonb_build_object('id','mode_clearance','label','Current session mode authorization','required',true,'complete',v_selected_authorized,'available',true,'action','select_mode')); end if;
  select not exists(select 1 from jsonb_array_elements(req) r where r->>'required'='true' and ((r->>'complete') is distinct from 'true' or (r->>'available') is distinct from 'true')) into v_requirements_ok;
  if v_requirements_ok and v_eligible and p_scope='select' then update public.mss_security_sessions set authorised_modes=array(select distinct unnest(authorised_modes||p_mode_id)),authorised_policy_versions=authorised_policy_versions||jsonb_build_object(p_mode_id,p.policy_version) where session_id=p_session_id and user_id=v_uid and revoked_at is null and expires_at>now(); end if;
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,mode_id,outcome,metadata) values(v_uid,v_uid,'mode.authorization.checked',p_mode_id,
    case when v_requirements_ok and v_eligible then 'allowed' else 'denied' end,jsonb_build_object('policyVersion',p.policy_version,'scope',p_scope));
  return jsonb_build_object('authorized',coalesce(v_requirements_ok and v_eligible,false),'modeId',p_mode_id,'policyVersion',p.policy_version,'requirements',req,'ageVerificationAvailable',coalesce(p.age_verification_available,false),'creationLimit',p.max_assistants);
end $$;

create or replace function public.alex_save_my_config(
  p_mode_id text,p_mode_version text,p_role_id text,p_role_version text,p_policy_version integer,p_device_control jsonb,p_assistant_id uuid
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid text := auth.jwt() ->> 'sub'; v_auth jsonb; p public.mss_mode_policies%rowtype; a public.mss_assistant_registry%rowtype; draft_count integer;
begin
  if auth.role()<>'authenticated' or nullif(v_uid,'') is null then raise exception 'authentication_required' using errcode='42501'; end if;
  v_uid := public.malvin_require_active_account(null);
  if p_assistant_id is null then raise exception 'assistant_identity_required' using errcode='22023'; end if;
  v_auth := public.mss_authorize_mode(p_mode_id);
  if coalesce((v_auth->>'authorized')::boolean,false) is not true then raise exception 'mss_clearance_required' using errcode='42501', detail=v_auth::text; end if;
  select * into p from public.mss_mode_policies where mode_id=p_mode_id for update;
  if not found or p.policy_version<>(v_auth->>'policyVersion')::integer then raise exception 'stale_security_policy' using errcode='42501'; end if;
  if coalesce(p_mode_version,'') !~ '^\d+\.\d+\.\d+$' or p_policy_version<1 then raise exception 'invalid_version' using errcode='22023'; end if;
  if jsonb_typeof(p_device_control)<>'object' or length(p_device_control::text)>4000 then raise exception 'invalid_device_preferences' using errcode='22023'; end if;
  if p_device_control->>'requireVerbalAuthorization'<>'true' or p_device_control->>'requireAdditionalConfirmation'<>'true' then raise exception 'device_control_requires_authorisation' using errcode='22023'; end if;
  insert into public.alex_user_configs(user_id,intelligence_mode_id,intelligence_mode_version,role_id,role_version,vin_policy_version,device_control)
  values(v_uid,p_mode_id,p_mode_version,nullif(p_role_id,''),nullif(p_role_version,''),p_policy_version,p_device_control)
  on conflict(user_id) do update set intelligence_mode_id=excluded.intelligence_mode_id,intelligence_mode_version=excluded.intelligence_mode_version,
    role_id=excluded.role_id,role_version=excluded.role_version,vin_policy_version=excluded.vin_policy_version,device_control=excluded.device_control,updated_at=now();
  perform pg_advisory_xact_lock(hashtextextended('assistant-registry:'||v_uid,0));
  select * into a from public.mss_assistant_registry where assistant_id=p_assistant_id for update;
  if found then
    if a.user_id<>v_uid then raise exception 'assistant_owned_by_another_account' using errcode='42501'; end if;
    if a.status='archived' then
      select count(*) into draft_count from public.mss_assistant_registry where user_id=v_uid and status='draft';
      if draft_count>=p.max_drafts then raise exception 'assistant_draft_limit' using errcode='42501'; end if;
      update public.mss_assistant_registry set status='draft',updated_at=now() where assistant_id=p_assistant_id;
    else update public.mss_assistant_registry set updated_at=now() where assistant_id=p_assistant_id; end if;
  else
    select count(*) into draft_count from public.mss_assistant_registry where user_id=v_uid and status='draft';
    if draft_count>=p.max_drafts then raise exception 'assistant_draft_limit' using errcode='42501'; end if;
    insert into public.mss_assistant_registry(assistant_id,user_id,status) values(p_assistant_id,v_uid,'draft');
  end if;
  return jsonb_build_object('ok',true,'modeId',p_mode_id,'policyVersion',p.policy_version,'assistantId',p_assistant_id);
end $$;

create or replace function public.alex_reserve_my_cloud_vins(p_request_id uuid,p_estimated_vins integer)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid text := auth.jwt() ->> 'sub';
  v_period date := date_trunc('month', timezone('utc', statement_timestamp()))::date;
  v_mode text;
  v_allowance bigint;
  v_used bigint;
  v_reserved bigint;
  v_rows integer;
  v_auth jsonb;
  v_session jsonb;
begin
  if auth.role() <> 'authenticated' or nullif(v_uid, '') is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  v_uid := public.malvin_require_active_account(null);
  v_session := public.mss_resolve_session();
  v_auth := public.mss_authorize_mode('spindle_0_3',(v_session->>'sessionId')::uuid,'ongoing');
  if coalesce((v_auth->>'authorized')::boolean,false) is not true then raise exception 'mss_clearance_required' using errcode = '42501'; end if;
  if p_request_id is null or p_estimated_vins < 1 or p_estimated_vins > 60000 then raise exception 'invalid_reservation' using errcode = '22023'; end if;
  select intelligence_mode_id into v_mode from public.alex_user_configs where user_id = v_uid;
  if v_mode is distinct from 'spindle_0_3' then raise exception 'connected_mode_required' using errcode = '42501'; end if;
  insert into public.alex_monthly_cloud_usage (user_id, period_start, allowance_vins)
  select v_uid, v_period, monthly_cloud_allowance from public.alex_intelligence_modes where mode_id = 'spindle_0_3' and enabled
  on conflict (user_id, period_start) do nothing;
  insert into public.alex_cloud_reservations (request_id, user_id, period_start, reserved_vins, status)
  values (p_request_id, v_uid, v_period, p_estimated_vins, 'reserved') on conflict (request_id) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return (select jsonb_build_object('ok', status = 'reserved' or status = 'settled', 'duplicate', true, 'status', status, 'reservedVins', reserved_vins)
      from public.alex_cloud_reservations where request_id = p_request_id and user_id = v_uid);
  end if;
  update public.alex_monthly_cloud_usage set reserved_vins = reserved_vins + p_estimated_vins, updated_at = now()
  where user_id = v_uid and period_start = v_period and used_vins + reserved_vins + p_estimated_vins <= allowance_vins
  returning allowance_vins, used_vins, reserved_vins into v_allowance, v_used, v_reserved;
  if not found then
    update public.alex_cloud_reservations set status = 'rejected', error_code = 'cloud_allowance_exhausted', completed_at = now() where request_id = p_request_id;
    select allowance_vins, used_vins, reserved_vins into v_allowance, v_used, v_reserved from public.alex_monthly_cloud_usage where user_id = v_uid and period_start = v_period;
    return jsonb_build_object('ok', false, 'code', 'cloud_allowance_exhausted', 'allowance', v_allowance, 'used', v_used, 'remaining', greatest(0, v_allowance - v_used - v_reserved));
  end if;
  return jsonb_build_object('ok', true, 'periodStart', v_period, 'reservedVins', p_estimated_vins, 'remaining', greatest(0, v_allowance - v_used - v_reserved));
end $$;

create or replace function public.mss_authorize_package_export(p_user_id text,p_session_id uuid,p_assistant_id uuid,p_request_id uuid,p_mode_id text,p_sha256 text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare p public.mss_mode_policies%rowtype; prior public.mss_creation_requests%rowtype; s public.mss_security_sessions%rowtype; u public.mss_user_security%rowtype; a public.mss_assistant_registry%rowtype; used_count integer; v_issue_count integer; limits public.mss_rate_limit_policies%rowtype;
begin
  if auth.role()<>'service_role' then raise exception 'service_role_required' using errcode='42501'; end if;
  perform public.malvin_require_active_account(p_user_id);
  if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' or p_request_id is null or p_assistant_id is null then raise exception 'invalid_package_export' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('mss-export:'||p_user_id, 0));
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
  select * into limits from public.mss_rate_limit_policies where policy_key='package_export';
  if not found then raise exception 'export_policy_unavailable' using errcode='55000'; end if;
  insert into public.mss_captcha_rate_limits(bucket_key,limit_kind,window_started_at,issue_count) values('u:'||p_user_id,'export',now(),1)
  on conflict(bucket_key,limit_kind) do update set issue_count=case when mss_captcha_rate_limits.window_started_at<now()-make_interval(secs=>limits.issue_window_seconds) then 1 else mss_captcha_rate_limits.issue_count+1 end,
    window_started_at=case when mss_captcha_rate_limits.window_started_at<now()-make_interval(secs=>limits.issue_window_seconds) then now() else mss_captcha_rate_limits.window_started_at end,updated_at=now()
  returning mss_captcha_rate_limits.issue_count into v_issue_count;
  if v_issue_count>limits.max_issues_per_window then raise exception 'package_export_rate_limited' using errcode='42900'; end if;
  if a.status='draft' then
    select count(*) into used_count from public.mss_assistant_registry where user_id=p_user_id and status='active';
    if used_count>=p.max_assistants then raise exception 'assistant_creation_limit' using errcode='42501'; end if;
    update public.mss_assistant_registry set status='active',first_exported_at=coalesce(first_exported_at,now()),updated_at=now() where assistant_id=p_assistant_id;
  end if;
  insert into public.mss_creation_requests(request_id,user_id,assistant_id,mode_id,package_sha256,status,policy_version) values(p_request_id,p_user_id,p_assistant_id,p_mode_id,p_sha256,'authorized',p.policy_version);
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,mode_id,outcome,metadata) values(p_user_id,p_user_id,'package.export.authorized',p_mode_id,'allowed',jsonb_build_object('sha256',p_sha256,'requestId',p_request_id));
  return jsonb_build_object('authorized',true,'duplicate',false,'requestId',p_request_id);
end $$;

create or replace function public.mss_accept_agreement(p_version text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_uid text:=auth.jwt()->>'sub'; v_mode text;
begin
  if auth.role()<>'authenticated' or nullif(v_uid,'') is null then raise exception 'authentication_required' using errcode='42501'; end if;
  v_uid := public.malvin_require_active_account(null);
  select p.mode_id into v_mode from public.mss_mode_policies p join public.mss_policy_documents d on d.mode_id=p.mode_id and d.agreement_version=p.agreement_version
    where p.enabled and p.mode_id in ('spindle_0_2','spindle_0_3') and p.agreement_version=p_version and d.publication_status='published';
  if v_mode is null then raise exception 'agreement_version_stale' using errcode='22023'; end if;
  insert into public.mss_agreement_acceptances(user_id,agreement_version) values(v_uid,p_version) on conflict do nothing;
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,mode_id,outcome,metadata) values(v_uid,v_uid,'agreement.accepted',v_mode,'changed',jsonb_build_object('version',p_version));
  return jsonb_build_object('accepted',true,'version',p_version,'modeId',v_mode);
end $$;

-- Administrative RPCs share the same active-account lock so a concurrent
-- restriction cannot race a protected operation after its eligibility check.
create or replace function public.mss_require_admin_step_up(p_permission text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := auth.jwt();
  v_uid text := public.malvin_require_active_account(null);
  v_auth_time bigint;
  v_issuer text := coalesce(auth.jwt()->>'iss','');
  v_provider text := coalesce(auth.jwt()->'firebase'->>'sign_in_provider',auth.jwt()->>'provider','');
begin
  if auth.role() <> 'authenticated'
    or nullif(v_uid,'') is null
    or v_issuer <> 'https://securetoken.google.com/malvin-df21d'
    or nullif(v_provider,'') is null
    or v_provider = 'anonymous'
    or coalesce(v_claims->>'auth_time','') !~ '^\d{1,12}$'
  then
    raise exception 'authentication_required' using errcode='42501';
  end if;

  v_auth_time := (v_claims->>'auth_time')::bigint;

  if p_permission not in ('viewVinAnalytics','manageVinPolicies','viewMssSecurity','reviewMssEligibility','manageMssSecurity')
    or not exists (
      select 1 from public.alex_admin_memberships a
      where a.user_id=v_uid and a.active and p_permission=any(a.permissions)
    )
  then
    raise exception 'admin_permission_required' using errcode='42501';
  end if;

  if not exists (
    select 1
    from public.mss_security_sessions s
    join public.mss_totp_credentials t on t.user_id=s.user_id
    where s.user_id=v_uid
      and s.revoked_at is null
      and s.expires_at>pg_catalog.now()
      and s.admin_step_up_until>pg_catalog.now()
      and s.totp_verified_until>pg_catalog.now()
      and s.auth_time=v_auth_time
      and s.issuer=v_issuer
      and s.auth_provider=v_provider
      and t.enabled_at is not null
      and (t.blocked_until is null or t.blocked_until<=pg_catalog.now())
  ) then
    raise exception 'mss_admin_step_up_required' using errcode='42501';
  end if;

  return v_uid;
end;
$$;

commit;

