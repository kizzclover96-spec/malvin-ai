-- Final administrative authorization layer. This migration intentionally
-- follows the account, MSS/TOTP and MPC migrations because the initial Vin
-- migration is ordered before the MSS session tables exist.

-- SECURITY DEFINER routines use pinned paths and schema-qualified relations.
-- Prevent API roles (including grants inherited through PUBLIC) from adding
-- shadow objects to the exposed schema.
revoke create on schema public from public, anon, authenticated, service_role;

create or replace function public.mss_require_admin_step_up(p_permission text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := auth.jwt();
  v_uid text := auth.jwt()->>'sub';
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

  if not exists (
    select 1 from public.malvin_accounts a
    where a.firebase_uid=v_uid and a.account_status='active'
  ) then
    raise exception 'malvin_account_not_active' using errcode='42501';
  end if;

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

revoke all on function public.mss_require_admin_step_up(text) from public, anon, authenticated, service_role;

create or replace function public.alex_admin_vin_analytics(p_period_start date default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := public.mss_require_admin_step_up('viewVinAnalytics');
  v_period date := pg_catalog.date_trunc('month', coalesce(p_period_start, pg_catalog.timezone('utc', pg_catalog.statement_timestamp())::date))::date;
begin
  return pg_catalog.jsonb_build_object(
    'periodStart', v_period,
    'activeUsers', (select count(distinct r.user_id) from public.alex_local_usage_reports r where r.period_start=v_period),
    'localVins', coalesce((select sum(r.local_vins) from public.alex_local_usage_reports r where r.period_start=v_period),0),
    'cloudVins', coalesce((select sum(l.cloud_vins) from public.alex_cloud_vin_ledger l where l.period_start=v_period and exists (
      select 1 from public.alex_analytics_consents c where c.user_id=l.user_id and c.status='granted' and c.changed_at<=l.created_at and not exists (
        select 1 from public.alex_analytics_consents newer where newer.user_id=c.user_id and (newer.changed_at,newer.id)>(c.changed_at,c.id)
      )
    )),0),
    'cloudInteractions', (select count(*) from public.alex_cloud_vin_ledger l where l.period_start=v_period and l.cloud_vins>0 and exists (
      select 1 from public.alex_analytics_consents c where c.user_id=l.user_id and c.status='granted' and c.changed_at<=l.created_at and not exists (
        select 1 from public.alex_analytics_consents newer where newer.user_id=c.user_id and (newer.changed_at,newer.id)>(c.changed_at,c.id)
      )
    )),
    'combinedVins', coalesce((select sum(r.local_vins) from public.alex_local_usage_reports r where r.period_start=v_period),0) + coalesce((select sum(l.cloud_vins) from public.alex_cloud_vin_ledger l where l.period_start=v_period and exists (
      select 1 from public.alex_analytics_consents c where c.user_id=l.user_id and c.status='granted' and c.changed_at<=l.created_at and not exists (
        select 1 from public.alex_analytics_consents newer where newer.user_id=c.user_id and (newer.changed_at,newer.id)>(c.changed_at,c.id)
      )
    )),0),
    'interactions', coalesce((select sum(r.interactions) from public.alex_local_usage_reports r where r.period_start=v_period),0) + (select count(*) from public.alex_cloud_vin_ledger l where l.period_start=v_period and l.cloud_vins>0 and exists (
      select 1 from public.alex_analytics_consents c where c.user_id=l.user_id and c.status='granted' and c.changed_at<=l.created_at and not exists (
        select 1 from public.alex_analytics_consents newer where newer.user_id=c.user_id and (newer.changed_at,newer.id)>(c.changed_at,c.id)
      )
    )),
    'successes', coalesce((select sum(r.successful_interactions) from public.alex_local_usage_reports r where r.period_start=v_period),0),
    'failures', coalesce((select sum(r.failed_interactions) from public.alex_local_usage_reports r where r.period_start=v_period),0),
    'byMode', coalesce((select pg_catalog.jsonb_object_agg(x.mode_id,x.vins) from (
      select u.mode_id,pg_catalog.sum(u.vins) as vins from (
        select e.key as mode_id,pg_catalog.sum(e.value::numeric) as vins from public.alex_local_usage_reports r cross join lateral pg_catalog.jsonb_each_text(r.by_mode) e where r.period_start=v_period group by e.key
        union all
        select coalesce(p.mode_id,'unknown'),pg_catalog.sum(l.cloud_vins)::numeric from public.alex_cloud_vin_ledger l join public.alex_vin_policies p on p.policy_version=l.policy_version and p.model_id=l.model_id and p.operation_id='cloud_conversation' where l.period_start=v_period and exists (
          select 1 from public.alex_analytics_consents c where c.user_id=l.user_id and c.status='granted' and c.changed_at<=l.created_at and not exists (
            select 1 from public.alex_analytics_consents newer where newer.user_id=c.user_id and (newer.changed_at,newer.id)>(c.changed_at,c.id)
          )
        ) group by p.mode_id
      ) u group by u.mode_id
    ) x),'{}'::jsonb),
    'byRole', coalesce((select pg_catalog.jsonb_object_agg(x.role_id,x.vins) from (select e.key as role_id,pg_catalog.sum(e.value::numeric) as vins from public.alex_local_usage_reports r cross join lateral pg_catalog.jsonb_each_text(r.by_role) e where r.period_start=v_period group by e.key) x),'{}'::jsonb),
    'byCapability', coalesce((select pg_catalog.jsonb_object_agg(x.capability,x.vins) from (select e.key as capability,pg_catalog.sum(e.value::numeric) as vins from public.alex_local_usage_reports r cross join lateral pg_catalog.jsonb_each_text(r.by_capability) e where r.period_start=v_period group by e.key) x),'{}'::jsonb),
    'providerCostUsd', coalesce((select pg_catalog.sum(l.provider_cost_usd) from public.alex_cloud_vin_ledger l where l.period_start=v_period and l.cost_status='measured' and exists (
      select 1 from public.alex_analytics_consents c where c.user_id=l.user_id and c.status='granted' and c.changed_at<=l.created_at and not exists (
        select 1 from public.alex_analytics_consents newer where newer.user_id=c.user_id and (newer.changed_at,newer.id)>(c.changed_at,c.id)
      )
    )),0),
    'providerCostStatus', case
      when not exists (select 1 from public.alex_cloud_vin_ledger l where l.period_start=v_period and exists (select 1 from public.alex_analytics_consents c where c.user_id=l.user_id and c.status='granted' and c.changed_at<=l.created_at and not exists (select 1 from public.alex_analytics_consents newer where newer.user_id=c.user_id and (newer.changed_at,newer.id)>(c.changed_at,c.id)))) then 'no_data'
      when exists (select 1 from public.alex_cloud_vin_ledger l where l.period_start=v_period and l.cost_status='unavailable' and exists (select 1 from public.alex_analytics_consents c where c.user_id=l.user_id and c.status='granted' and c.changed_at<=l.created_at and not exists (select 1 from public.alex_analytics_consents newer where newer.user_id=c.user_id and (newer.changed_at,newer.id)>(c.changed_at,c.id)))) then 'incomplete'
      else 'measured' end
  );
end;
$$;

create or replace function public.alex_admin_update_vin_policy(
  p_policy_version integer, p_operation_id text, p_category text, p_mode_id text, p_model_id text,
  p_base_vins integer, p_input_vins_per_1k numeric, p_output_vins_per_1k numeric,
  p_input_usd_per_million numeric, p_output_usd_per_million numeric, p_essential_zero boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid text := public.mss_require_admin_step_up('manageVinPolicies');
begin
  if p_policy_version < 1 or p_operation_id !~ '^[a-z][a-z0-9_]{0,63}$' or p_category not in ('local', 'cloud', 'zero-essential') or p_base_vins < 0 or p_input_vins_per_1k < 0 or p_output_vins_per_1k < 0 then raise exception 'invalid_policy' using errcode='22023'; end if;
  update public.alex_vin_policies set active=false where operation_id=p_operation_id and model_id=coalesce(p_model_id,'*') and active;
  insert into public.alex_vin_policies(policy_version,operation_id,category,mode_id,model_id,base_vins,input_vins_per_1k,output_vins_per_1k,input_usd_per_million,output_usd_per_million,essential_zero,active)
    values(p_policy_version,p_operation_id,p_category,p_mode_id,coalesce(p_model_id,'*'),p_base_vins,p_input_vins_per_1k,p_output_vins_per_1k,p_input_usd_per_million,p_output_usd_per_million,coalesce(p_essential_zero,false),true);
  return pg_catalog.jsonb_build_object('ok',true,'operationId',p_operation_id,'policyVersion',p_policy_version,'updatedBy',v_uid);
end;
$$;

create or replace function public.mav_admin_revoke_attestation(p_subject_user_id text,p_reason_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid text := public.mss_require_admin_step_up('manageMssSecurity');
begin
  if p_subject_user_id is null or p_subject_user_id !~ '^[A-Za-z0-9_-]{1,128}$' or p_reason_code is null or p_reason_code !~ '^[a-z0-9_.-]{1,64}$' then raise exception 'invalid_mav_revocation' using errcode='22023'; end if;
  update public.mss_user_security set age_verification_status='revoked',age_verified_level=null,age_attestation_revoked_at=pg_catalog.now(),updated_at=pg_catalog.now() where user_id=p_subject_user_id and age_verification_status='verified';
  if not found then
    insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,outcome,metadata) values(v_uid,p_subject_user_id,'mav.attestation.revoke_not_found','denied',pg_catalog.jsonb_build_object('reasonCode',p_reason_code));
    return pg_catalog.jsonb_build_object('revoked',false,'code','active_attestation_not_found');
  end if;
  update public.mss_security_sessions set revoked_at=pg_catalog.now() where user_id=p_subject_user_id and revoked_at is null;
  update public.mav_verification_sessions set status='revoked',completed_at=pg_catalog.now(),updated_at=pg_catalog.now() where user_id=p_subject_user_id and status in ('awaiting_verification','processing','manual_review_required');
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,outcome,metadata) values(v_uid,p_subject_user_id,'mav.attestation.revoked','changed',pg_catalog.jsonb_build_object('reasonCode',p_reason_code));
  return pg_catalog.jsonb_build_object('revoked',true);
end;
$$;

create or replace function public.mss_admin_centre()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid text := public.mss_require_admin_step_up('viewMssSecurity');
begin
  return coalesce((select pg_catalog.jsonb_build_object(
    'policies',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p) order by p.mode_id),'[]'::jsonb) from public.mss_mode_policies p),
    'pendingReviews',(select count(*) from public.mss_user_security where eligibility_status='pending'),
    'pendingQueue',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('userId',user_id,'createdAt',created_at) order by created_at),'[]'::jsonb) from (select user_id,created_at from public.mss_user_security where eligibility_status='pending' order by created_at limit 100) q),
    'mav',pg_catalog.jsonb_build_object(
      'methods',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('methodId',method_id,'displayName',display_name,'category',method_category,'availabilityStatus',availability_status,'approved',approved,'assuranceLevel',assurance_level,'supportedThresholds',supported_thresholds,'unavailableReason',unavailable_reason) order by method_id),'[]'::jsonb) from public.mav_verification_methods),
      'activeAttestations',(select count(*) from public.mss_user_security where age_verification_status='verified' and age_attestation_revoked_at is null and (age_attestation_expires_at is null or age_attestation_expires_at>pg_catalog.now())),
      'expiredAttestations',(select count(*) from public.mss_user_security where age_verification_status='verified' and age_attestation_expires_at<=pg_catalog.now() and age_attestation_revoked_at is null),
      'revokedAttestations',(select count(*) from public.mss_user_security where age_verification_status='revoked' or age_attestation_revoked_at is not null),
      'attestations',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('userId',user_id,'status',case when age_attestation_revoked_at is not null then 'revoked' when age_attestation_expires_at<=pg_catalog.now() then 'expired' else age_verification_status end,'verifiedThreshold',age_verified_level,'methodId',age_attestation_method,'assuranceLevel',age_assurance_level,'verifiedAt',age_verified_at,'expiresAt',age_attestation_expires_at) order by age_verified_at desc),'[]'::jsonb) from (select user_id,age_verification_status,age_verified_level,age_attestation_method,age_assurance_level,age_verified_at,age_attestation_expires_at,age_attestation_revoked_at from public.mss_user_security where age_verification_status='verified' or age_attestation_revoked_at is not null order by age_verified_at desc nulls last limit 100) q),
      'pendingManualReviews',(select count(*) from public.mav_verification_sessions where status='manual_review_required'),
      'sessionStats',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('status',status,'count',count) order by status),'[]'::jsonb) from (select status,count(*)::integer count from public.mav_verification_sessions group by status) q),
      'attemptStats',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('outcome',outcome,'count',count) order by outcome),'[]'::jsonb) from (select outcome,count(*)::integer count from public.mav_verification_attempts group by outcome) q),
      'recentAttempts',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('methodId',method_id,'outcome',outcome,'occurredAt',created_at) order by created_at desc),'[]'::jsonb) from (select method_id,outcome,created_at from public.mav_verification_attempts order by created_at desc limit 50) q)
    ),
    'recentEvents',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('eventType',event_type,'modeId',mode_id,'outcome',outcome,'occurredAt',occurred_at) order by occurred_at desc),'[]'::jsonb) from (select event_type,mode_id,outcome,occurred_at from public.mss_security_audit order by occurred_at desc limit 50) x)
  )),'{}'::jsonb);
end;
$$;

create or replace function public.mss_mpc_admin_summary()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid text := public.mss_require_admin_step_up('manageMssSecurity');
begin
  return coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('modeId',d.mode_id,'version',d.agreement_version,'status',d.publication_status,'publishedAt',d.published_at,'acceptances',(select count(*) from public.mss_agreement_acceptances a where a.agreement_version=d.agreement_version)) order by d.mode_id,d.agreement_version) from public.mss_policy_documents d),'[]'::jsonb);
end;
$$;

create or replace function public.mss_admin_update_policy(p_mode_id text,p_policy_version integer,p_enabled boolean,p_max_assistants integer,p_max_drafts integer,p_minimum_age smallint,p_require_captcha boolean,p_require_verified_email boolean,p_require_account_eligibility boolean,p_require_totp boolean,p_agreement_version text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid text := public.mss_require_admin_step_up('manageMssSecurity'); prior public.mss_mode_policies%rowtype; v_agreement text;
begin
  select * into prior from public.mss_mode_policies where mode_id=p_mode_id for update;
  if not found or p_policy_version<=prior.policy_version or p_max_assistants not between 1 and 100 or p_max_drafts not between 0 and 100 or p_mode_id not in ('basic','spindle_0_2','spindle_0_3') then raise exception 'invalid_or_stale_policy' using errcode='22023'; end if;
  if (p_mode_id='basic' and p_minimum_age is not null) or (p_mode_id in ('spindle_0_2','spindle_0_3') and (p_minimum_age is null or p_minimum_age not between 13 and 120)) then raise exception 'invalid_age_threshold' using errcode='22023'; end if;
  v_agreement:=case p_mode_id when 'spindle_0_2' then coalesce(nullif(p_agreement_version,''),prior.agreement_version) when 'spindle_0_3' then coalesce(nullif(p_agreement_version,''),prior.agreement_version) else null end;
  if v_agreement is not null and not exists(select 1 from public.mss_policy_documents where mode_id=p_mode_id and agreement_version=v_agreement and publication_status='published') then raise exception 'agreement_document_not_published' using errcode='22023'; end if;
  update public.mss_mode_policies set policy_version=p_policy_version,enabled=p_enabled,max_assistants=p_max_assistants,max_drafts=p_max_drafts,minimum_age=p_minimum_age,require_captcha=p_require_captcha,require_verified_email=p_require_verified_email,require_account_eligibility=p_require_account_eligibility,require_totp=case when p_mode_id='spindle_0_3' then true else p_require_totp end,agreement_version=v_agreement,updated_at=pg_catalog.now() where mode_id=p_mode_id;
  insert into public.mss_security_audit(actor_user_id,event_type,mode_id,outcome,metadata) values(v_uid,'policy.updated',p_mode_id,'changed',pg_catalog.jsonb_build_object('version',p_policy_version,'enabled',p_enabled,'agreementVersion',v_agreement));
  return pg_catalog.jsonb_build_object('updated',true,'modeId',p_mode_id,'policyVersion',p_policy_version,'agreementVersion',v_agreement);
end;
$$;

create or replace function public.mss_admin_review_eligibility(p_subject_user_id text,p_status text,p_risk_status text,p_reason_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid text := public.mss_require_admin_step_up('reviewMssEligibility');
begin
  if p_subject_user_id=v_uid then raise exception 'self_approval_forbidden' using errcode='42501'; end if;
  if p_status not in ('eligible','rejected','suspended') or p_risk_status not in ('clear','review','blocked') or p_reason_code !~ '^[a-z0-9_.-]{1,64}$' then raise exception 'invalid_review' using errcode='22023'; end if;
  insert into public.mss_user_security(user_id,eligibility_status,risk_status,eligibility_reviewed_at,eligibility_reviewed_by) values(p_subject_user_id,p_status,p_risk_status,pg_catalog.now(),v_uid)
  on conflict(user_id) do update set eligibility_status=excluded.eligibility_status,risk_status=excluded.risk_status,eligibility_reviewed_at=pg_catalog.now(),eligibility_reviewed_by=v_uid,updated_at=pg_catalog.now();
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,outcome,metadata) values(v_uid,p_subject_user_id,'eligibility.reviewed',case when p_status='eligible' and p_risk_status='clear' then 'allowed' else 'denied' end,pg_catalog.jsonb_build_object('status',p_status,'riskStatus',p_risk_status,'reasonCode',p_reason_code));
  if p_status in ('suspended','rejected') or p_risk_status='blocked' then update public.mss_security_sessions set revoked_at=pg_catalog.now() where user_id=p_subject_user_id and revoked_at is null; end if;
  return pg_catalog.jsonb_build_object('reviewed',true,'status',p_status,'riskStatus',p_risk_status);
end;
$$;

create or replace function public.malvin_admin_set_account_status(p_subject_user_id text,p_status text,p_restrictions jsonb,p_reason_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid text := public.mss_require_admin_step_up('manageMssSecurity'); v_account public.malvin_accounts%rowtype;
begin
  if p_subject_user_id is null or length(p_subject_user_id) not between 1 and 128 or p_status is null or p_status not in ('active','restricted','disabled') or p_reason_code is null or p_reason_code !~ '^[a-z0-9_.-]{1,64}$' or p_restrictions is null or jsonb_typeof(p_restrictions)<>'array' or jsonb_array_length(p_restrictions)>20 then raise exception 'invalid_account_status_change' using errcode='22023'; end if;
  update public.malvin_accounts set account_status=p_status,restrictions=p_restrictions,updated_at=pg_catalog.now() where firebase_uid=p_subject_user_id returning * into v_account;
  if not found then raise exception 'malvin_account_not_found' using errcode='P0002'; end if;
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,outcome,metadata) values(v_uid,p_subject_user_id,'account.status.changed','changed',pg_catalog.jsonb_build_object('status',p_status,'reasonCode',p_reason_code));
  if p_status <> 'active' then update public.mss_security_sessions set revoked_at=pg_catalog.now() where user_id=p_subject_user_id and revoked_at is null; end if;
  return pg_catalog.jsonb_build_object('updated',true,'firebaseUid',v_account.firebase_uid,'accountStatus',v_account.account_status,'restrictions',v_account.restrictions);
end;
$$;

-- Preserve the existing RPC boundary: browser Edge routes call these RPCs,
-- and direct Data API callers must satisfy the same database checks.
revoke all on function public.alex_admin_vin_analytics(date),public.alex_admin_update_vin_policy(integer,text,text,text,text,integer,numeric,numeric,numeric,numeric,boolean),public.mav_admin_revoke_attestation(text,text),public.mss_admin_centre(),public.mss_mpc_admin_summary(),public.mss_admin_update_policy(text,integer,boolean,integer,integer,smallint,boolean,boolean,boolean,boolean,text),public.mss_admin_review_eligibility(text,text,text,text),public.malvin_admin_set_account_status(text,text,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.alex_admin_vin_analytics(date),public.alex_admin_update_vin_policy(integer,text,text,text,text,integer,numeric,numeric,numeric,numeric,boolean),public.mav_admin_revoke_attestation(text,text),public.mss_admin_centre(),public.mss_mpc_admin_summary(),public.mss_admin_update_policy(text,integer,boolean,integer,integer,smallint,boolean,boolean,boolean,boolean,text),public.mss_admin_review_eligibility(text,text,text,text),public.malvin_admin_set_account_status(text,text,jsonb,text) to authenticated;

-- Account-status enforcement is installed after malvin_accounts and Firebase UID mapping.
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
