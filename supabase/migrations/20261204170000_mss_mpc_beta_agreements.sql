-- Incremental MPC policy documents. The existing MSS clearance and acceptance
-- tables remain authoritative; this adds versioned, read-only agreement text.
create table if not exists public.mss_policy_documents (
  mode_id text not null references public.mss_mode_policies(mode_id),
  agreement_version text not null,
  document jsonb not null check (jsonb_typeof(document)='object'),
  publication_status text not null default 'published' check (publication_status in ('draft','published','withdrawn')),
  published_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (mode_id, agreement_version)
);
alter table public.mss_policy_documents enable row level security;
revoke all on public.mss_policy_documents from public, anon, authenticated;
grant select,insert,update,delete on public.mss_policy_documents to service_role;

insert into public.mss_policy_documents(mode_id,agreement_version,publication_status,published_at,document) values
('spindle_0_2','spindle-0.2-beta-v1','published',now(),jsonb_build_object(
  'title','Spindle 0.02 · Offline Intelligence Agreement',
  'overview','Spindle 0.02 is designed for smartphone-assisted offline intelligence and practical local workflows. Actual capabilities depend on the released app, supported phone and installed resources.',
  'advantages',jsonb_build_array('Can reduce internet dependency for supported local features.','Supports local knowledge and configured context when those features are available.','Can assist with everyday organisation, study and practical workflows.'),
  'limitations',jsonb_build_array('Offline reasoning is more limited than cloud-assisted reasoning.','Current online information is unavailable while offline.','Performance depends on compatible smartphone hardware and installed resources.'),
  'risks',jsonb_build_array('AI responses may be incorrect or incomplete.','Commands can be misunderstood; review consequential actions.','Do not rely on automated assistance as the sole basis for important decisions.'),
  'privacy',jsonb_build_array('Local processing may reduce data sent to online services for features that actually run locally.','Connectivity-dependent services may still process data under their published terms.'),
  'recommendedUsage','Choose this mode when supported offline assistance, study, personal organisation or everyday local workflows are useful. Basic may be a better fit for simple hardware functions.',
  'terms',jsonb_build_array('Malvin may update this agreement when capabilities or risks materially change.','Acceptance applies only to Malvin Studio selection and creation; it does not add security requirements to a transferred Ale-X.','This system does not replace qualified medical, legal, financial or other professional judgement.'),
  'capabilityStatus',jsonb_build_object('available',jsonb_build_array('Studio configuration and mode selection are available subject to MSS clearance.'),'beta',jsonb_build_array('Offline assistant capabilities depend on the current app/firmware and configured local resources.'),'planned',jsonb_build_array('Unreleased capabilities must not be assumed operational.'))
)),
('spindle_0_3','spindle-0.3-beta-v1','published',now(),jsonb_build_object(
  'title','Spindle 0.3 · Cloud Intelligence Agreement',
  'overview','Spindle 0.3 is intended for cloud-assisted reasoning and extended workflows. Cloud features require connectivity, available services and applicable Cloud Vin allowance.',
  'advantages',jsonb_build_array('Supports more complex cloud-assisted reasoning when the provider is available.','Can assist with research, planning, analysis and extended conversational workflows.','May provide broader context handling than local-only operation.'),
  'limitations',jsonb_build_array('Cloud processing requires an internet connection and available cloud services.','Usage is subject to Cloud Vin allowances and service interruptions.','Outputs can be inaccurate, incomplete or out of date.'),
  'risks',jsonb_build_array('Review AI outputs, especially before consequential actions.','Consider the sensitivity of information before using online features.','Advanced reasoning does not make automated decisions authoritative.'),
  'privacy',jsonb_build_array('Cloud requests may be processed by configured online providers under their applicable terms.','Avoid submitting sensitive information unless the service is approved for that data.'),
  'recommendedUsage','Choose this mode for recurring complex reasoning, research, business planning and extended workflows. Do not select it solely because it is the highest mode.',
  'terms',jsonb_build_array('Spindle 0.3 requires the Malvin account security checks, age threshold and mandatory TOTP configured by Malvin.','Malvin may update this agreement when capabilities or risks materially change.','This agreement does not waive statutory responsibilities or replace qualified professional judgement.'),
  'capabilityStatus',jsonb_build_object('available',jsonb_build_array('Cloud request routing and usage checks are enforced by the Malvin backend when configured.'),'beta',jsonb_build_array('Assistant experiences and available tools may change during beta.'),'planned',jsonb_build_array('Unreleased capabilities must not be treated as operational or relied upon.'))
)) on conflict(mode_id,agreement_version) do nothing;

update public.mss_mode_policies set agreement_version='spindle-0.2-beta-v1',policy_version=greatest(policy_version,2),updated_at=now() where mode_id='spindle_0_2';
update public.mss_mode_policies set agreement_version='spindle-0.3-beta-v1',require_totp=true,policy_version=greatest(policy_version,2),updated_at=now() where mode_id='spindle_0_3';

create or replace function public.mss_get_policy_document(p_mode_id text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_uid text:=auth.jwt()->>'sub'; v_version text; v_doc jsonb;
begin
  if auth.role()<>'authenticated' or nullif(v_uid,'') is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if p_mode_id not in ('spindle_0_2','spindle_0_3') then raise exception 'policy_document_unavailable' using errcode='22023'; end if;
  select agreement_version into v_version from public.mss_mode_policies where mode_id=p_mode_id and enabled;
  select document into v_doc from public.mss_policy_documents where mode_id=p_mode_id and agreement_version=v_version and publication_status='published';
  if v_doc is null then raise exception 'policy_document_unavailable' using errcode='42501'; end if;
  return jsonb_build_object('modeId',p_mode_id,'version',v_version,'document',v_doc);
end $$;

create or replace function public.mss_mpc_admin_summary()
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_uid text:=auth.jwt()->>'sub';
begin
  if auth.role()<>'authenticated' or not exists(select 1 from public.alex_admin_memberships where user_id=v_uid and active and 'manageMssSecurity'=any(permissions)) then raise exception 'mss_policy_admin_required' using errcode='42501'; end if;
  if not exists(select 1 from public.mss_security_sessions s where s.user_id=v_uid and s.revoked_at is null and s.expires_at>now() and s.admin_step_up_until>now()
    and s.auth_time=nullif(auth.jwt()->>'auth_time','')::bigint and s.issuer=coalesce(auth.jwt()->>'iss','') and s.auth_provider=coalesce(auth.jwt()->'firebase'->>'sign_in_provider',auth.jwt()->>'provider','unknown')) then raise exception 'mss_admin_step_up_required' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('modeId',d.mode_id,'version',d.agreement_version,'status',d.publication_status,'publishedAt',d.published_at,'acceptances',(select count(*) from public.mss_agreement_acceptances a where a.agreement_version=d.agreement_version)) order by d.mode_id,d.agreement_version) from public.mss_policy_documents d),'[]'::jsonb);
end $$;

create or replace function public.mss_accept_agreement(p_version text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_uid text:=auth.jwt()->>'sub'; v_mode text;
begin
  if auth.role()<>'authenticated' or nullif(v_uid,'') is null then raise exception 'authentication_required' using errcode='42501'; end if;
  select p.mode_id into v_mode from public.mss_mode_policies p join public.mss_policy_documents d on d.mode_id=p.mode_id and d.agreement_version=p.agreement_version
    where p.enabled and p.mode_id in ('spindle_0_2','spindle_0_3') and p.agreement_version=p_version and d.publication_status='published';
  if v_mode is null then raise exception 'agreement_version_stale' using errcode='22023'; end if;
  insert into public.mss_agreement_acceptances(user_id,agreement_version) values(v_uid,p_version) on conflict do nothing;
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,mode_id,outcome,metadata) values(v_uid,v_uid,'agreement.accepted',v_mode,'changed',jsonb_build_object('version',p_version));
  return jsonb_build_object('accepted',true,'version',p_version,'modeId',v_mode);
end $$;

create or replace function public.mss_admin_update_policy(p_mode_id text,p_policy_version integer,p_enabled boolean,p_max_assistants integer,p_max_drafts integer,p_minimum_age smallint,p_require_captcha boolean,p_require_verified_email boolean,p_require_account_eligibility boolean,p_require_totp boolean,p_agreement_version text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_uid text:=auth.jwt()->>'sub'; prior public.mss_mode_policies%rowtype; v_agreement text;
begin
  if auth.role()<>'authenticated' or not exists(select 1 from public.alex_admin_memberships where user_id=v_uid and active and 'manageMssSecurity'=any(permissions)) then raise exception 'mss_policy_admin_required' using errcode='42501'; end if;
  if not exists(select 1 from public.mss_security_sessions s where s.user_id=v_uid and s.revoked_at is null and s.expires_at>now() and s.admin_step_up_until>now()
    and s.auth_time=nullif(auth.jwt()->>'auth_time','')::bigint and s.issuer=coalesce(auth.jwt()->>'iss','') and s.auth_provider=coalesce(auth.jwt()->'firebase'->>'sign_in_provider',auth.jwt()->>'provider','unknown')) then raise exception 'mss_admin_step_up_required' using errcode='42501'; end if;
  select * into prior from public.mss_mode_policies where mode_id=p_mode_id for update;
  if not found or p_policy_version<=prior.policy_version or p_max_assistants not between 1 and 100 or p_max_drafts not between 0 and 100 or p_mode_id not in ('basic','spindle_0_2','spindle_0_3') then raise exception 'invalid_or_stale_policy' using errcode='22023'; end if;
  if (p_mode_id='basic' and p_minimum_age is not null) or (p_mode_id in ('spindle_0_2','spindle_0_3') and (p_minimum_age is null or p_minimum_age not between 13 and 120)) then raise exception 'invalid_age_threshold' using errcode='22023'; end if;
  v_agreement:=case p_mode_id when 'spindle_0_2' then coalesce(nullif(p_agreement_version,''),prior.agreement_version) when 'spindle_0_3' then coalesce(nullif(p_agreement_version,''),prior.agreement_version) else null end;
  if v_agreement is not null and not exists(select 1 from public.mss_policy_documents where mode_id=p_mode_id and agreement_version=v_agreement and publication_status='published') then raise exception 'agreement_document_not_published' using errcode='22023'; end if;
  update public.mss_mode_policies set policy_version=p_policy_version,enabled=p_enabled,max_assistants=p_max_assistants,max_drafts=p_max_drafts,minimum_age=p_minimum_age,
    require_captcha=p_require_captcha,require_verified_email=p_require_verified_email,require_account_eligibility=p_require_account_eligibility,
    require_totp=case when p_mode_id='spindle_0_3' then true else p_require_totp end,agreement_version=v_agreement,updated_at=now() where mode_id=p_mode_id;
  insert into public.mss_security_audit(actor_user_id,event_type,mode_id,outcome,metadata) values(v_uid,'policy.updated',p_mode_id,'changed',jsonb_build_object('version',p_policy_version,'enabled',p_enabled,'agreementVersion',v_agreement));
  return jsonb_build_object('updated',true,'modeId',p_mode_id,'policyVersion',p_policy_version,'agreementVersion',v_agreement);
end $$;

revoke all on function public.mss_get_policy_document(text),public.mss_mpc_admin_summary(),public.mss_accept_agreement(text),public.mss_admin_update_policy(text,integer,boolean,integer,integer,smallint,boolean,boolean,boolean,boolean,text) from public,anon,authenticated;
grant execute on function public.mss_get_policy_document(text),public.mss_accept_agreement(text) to authenticated;
grant execute on function public.mss_mpc_admin_summary(),public.mss_admin_update_policy(text,integer,boolean,integer,integer,smallint,boolean,boolean,boolean,boolean,text) to authenticated;
