-- Malvin Security System (MSS): website/backend-only Spindle authorization.
-- Does not alter ANTP, firmware or smartphone protocols. Fail closed by default.

create table if not exists public.mss_mode_policies (
  mode_id text primary key check (mode_id in ('basic','spindle_0_2','spindle_0_3')),
  policy_version integer not null check (policy_version > 0),
  enabled boolean not null default true,
  require_captcha boolean not null default true,
  require_verified_email boolean not null default true,
  require_account_eligibility boolean not null default true,
  minimum_age smallint check (minimum_age is null or minimum_age between 13 and 120),
  age_verification_available boolean not null default false,
  require_totp boolean not null default false,
  agreement_version text,
  max_assistants integer not null default 3 check (max_assistants between 1 and 100),
  max_drafts integer not null default 3 check (max_drafts between 0 and 100),
  updated_at timestamptz not null default now()
);

insert into public.mss_mode_policies (mode_id, policy_version, require_captcha, require_verified_email, require_account_eligibility, minimum_age, age_verification_available, require_totp, agreement_version, max_assistants)
values
  ('basic', 1, true, true, true, null, false, false, null, 3),
  ('spindle_0_2', 1, true, true, true, 16, false, false, null, 3),
  ('spindle_0_3', 1, true, true, true, 18, false, true, 'spindle-0.3-advanced-v1', 3)
on conflict (mode_id) do nothing;

create table if not exists public.mss_user_security (
  user_id text primary key,
  eligibility_status text not null default 'eligible' check (eligibility_status in ('pending','eligible','rejected','suspended')),
  risk_status text not null default 'clear' check (risk_status in ('unassessed','clear','review','blocked')),
  eligibility_reviewed_at timestamptz,
  eligibility_reviewed_by text,
  age_verification_status text not null default 'unavailable' check (age_verification_status in ('unavailable','unverified','verified','insufficient_age','unable_to_verify','expired','revoked')),
  age_verified_level smallint check (age_verified_level is null or age_verified_level between 13 and 120),
  age_attestation_method text,
  age_attestation_method_version integer,
  age_assurance_level text check (age_assurance_level is null or age_assurance_level in ('substantial','high')),
  age_verified_at timestamptz,
  age_policy_version integer,
  age_attestation_expires_at timestamptz,
  age_attestation_revoked_at timestamptz,
  age_audit_reference uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((age_verification_status = 'verified') = (age_verified_level is not null))
);

-- MAV keeps one canonical current attestation on mss_user_security. These
-- protected registries hold method policy and short-lived workflow metadata,
-- never identity documents, OCR, full DOB or biometric information.
create table if not exists public.mav_verification_methods (
  method_id text primary key check (method_id in ('de_eid_age','first_party_document','manual_review')),
  display_name text not null,
  method_category text not null check (method_category in ('government_eid','first_party_document','protected_manual_review')),
  availability_status text not null default 'method_unavailable' check (availability_status in ('method_unavailable','available','disabled')),
  approved boolean not null default false,
  assurance_level text check (assurance_level is null or assurance_level in ('substantial','high')),
  attestation_ttl_seconds integer check (attestation_ttl_seconds is null or attestation_ttl_seconds between 60 and 31536000),
  supported_thresholds smallint[] not null default '{16,18}' check (supported_thresholds <@ array[16,18]::smallint[]),
  requirements jsonb not null default '{}'::jsonb check (jsonb_typeof(requirements)='object'),
  unavailable_reason text not null,
  method_version integer not null default 1 check (method_version>0),
  updated_at timestamptz not null default now(),
  check ((availability_status='available') = approved),
  check (not approved or assurance_level is not null)
);
insert into public.mav_verification_methods(method_id,display_name,method_category,availability_status,approved,assurance_level,requirements,unavailable_reason) values
  ('de_eid_age','German eID age check','government_eid','method_unavailable',false,null,'{"ageOnly":true,"requiresAuthorizationCertificate":true,"requiresEidServer":true}'::jsonb,'Malvin has no approved eID authorization certificate, eID server connection or assurance-tested integration.'),
  ('first_party_document','Malvin document review','first_party_document','method_unavailable',false,null,'{"documentUploadEnabled":false,"biometricsEnabled":false}'::jsonb,'Document authenticity and applicant ownership cannot yet be reliably established with approved controls.'),
  ('manual_review','Protected manual review','protected_manual_review','method_unavailable',false,null,'{"reviewerApprovalEnabled":false}'::jsonb,'No evidence standard or reviewer workflow currently supports a reliable age decision.')
on conflict(method_id) do nothing;

create table if not exists public.mav_verification_sessions (
  verification_id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  user_id text not null,
  -- The RPC verifies this ID against MSS claims/session state at every transition.
  mss_session_id uuid not null,
  mode_id text not null references public.mss_mode_policies(mode_id),
  requested_threshold smallint not null check (requested_threshold in (16,18)),
  method_id text not null references public.mav_verification_methods(method_id),
  method_version integer not null,
  policy_version integer not null,
  status text not null check (status in ('not_started','method_unavailable','awaiting_verification','processing','manual_review_required','verified','insufficient_age','unable_to_verify','expired','cancelled','revoked')),
  expires_at timestamptz not null,
  completed_at timestamptz,
  audit_reference uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists mav_one_active_session_per_user on public.mav_verification_sessions(user_id)
  where status in ('awaiting_verification','processing','manual_review_required');
create index if not exists mav_sessions_user_created_idx on public.mav_verification_sessions(user_id,created_at desc);

create table if not exists public.mav_verification_attempts (
  attempt_id bigint generated always as identity primary key,
  user_id text not null,
  verification_id uuid references public.mav_verification_sessions(verification_id),
  method_id text references public.mav_verification_methods(method_id),
  outcome text not null check (outcome in ('session_created','method_unavailable','expired','cancelled','rate_limited','verification_failed','verified','insufficient_age','unable_to_verify','revoked')),
  created_at timestamptz not null default now()
);
create index if not exists mav_attempts_user_recent_idx on public.mav_verification_attempts(user_id,created_at desc);

create table if not exists public.mav_rate_limits (
  user_id text not null,
  limit_key text not null check (limit_key in ('session_create','verification_failure')),
  window_started_at timestamptz not null,
  request_count integer not null default 0 check (request_count>=0),
  blocked_until timestamptz,
  updated_at timestamptz not null default now(),
  primary key(user_id,limit_key)
);

create table if not exists public.mss_agreement_acceptances (
  user_id text not null,
  agreement_version text not null,
  accepted_at timestamptz not null default now(),
  primary key (user_id, agreement_version)
);

create table if not exists public.mss_security_sessions (
  session_id uuid primary key default gen_random_uuid(),
  user_id text not null,
  auth_time bigint not null,
  issuer text not null,
  auth_provider text not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  captcha_verified_until timestamptz,
  totp_verified_until timestamptz,
  admin_step_up_until timestamptz,
  authorised_modes text[] not null default '{}',
  authorised_policy_versions jsonb not null default '{}'::jsonb check (jsonb_typeof(authorised_policy_versions)='object'),
  created_at timestamptz not null default now(),
  unique(user_id,auth_time,issuer,auth_provider)
);
create index if not exists mss_security_sessions_user_active_idx on public.mss_security_sessions(user_id,expires_at) where revoked_at is null;

create table if not exists public.mss_captcha_challenges (
  challenge_id uuid primary key,
  user_id text not null,
  session_id uuid not null references public.mss_security_sessions(session_id),
  ip_bucket text not null,
  purpose text not null check (purpose in ('mode:basic','mode:spindle_0_2','mode:spindle_0_3')),
  answer_digest text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  attempts smallint not null default 0 check (attempts between 0 and 5),
  created_at timestamptz not null default now()
);
create index if not exists mss_captcha_owner_created_idx on public.mss_captcha_challenges(user_id, purpose, created_at desc);

create table if not exists public.mss_captcha_rate_limits (
  bucket_key text not null,
  limit_kind text not null check (limit_kind in ('issue','failure','export')),
  window_started_at timestamptz not null,
  issue_count integer not null default 0,
  failure_count integer not null default 0,
  blocked_until timestamptz,
  updated_at timestamptz not null default now(),
  primary key(bucket_key, limit_kind)
);

create table if not exists public.mss_rate_limit_policies (
  policy_key text primary key,
  max_issues_per_window integer not null check (max_issues_per_window between 1 and 1000),
  issue_window_seconds integer not null check (issue_window_seconds between 1 and 86400),
  max_failures_per_window integer not null check (max_failures_per_window between 1 and 1000),
  failure_window_seconds integer not null check (failure_window_seconds between 1 and 86400),
  max_attempts_per_challenge integer not null check (max_attempts_per_challenge between 1 and 5),
  lockout_seconds integer not null check (lockout_seconds between 1 and 604800),
  updated_at timestamptz not null default now()
);
insert into public.mss_rate_limit_policies(policy_key,max_issues_per_window,issue_window_seconds,max_failures_per_window,failure_window_seconds,max_attempts_per_challenge,lockout_seconds)
values('captcha',12,60,8,900,5,900) on conflict(policy_key) do nothing;
insert into public.mss_rate_limit_policies(policy_key,max_issues_per_window,issue_window_seconds,max_failures_per_window,failure_window_seconds,max_attempts_per_challenge,lockout_seconds)
values('package_export',6,60,6,900,1,900) on conflict(policy_key) do nothing;

create table if not exists public.mss_totp_pending (
  user_id text primary key,
  session_id uuid not null references public.mss_security_sessions(session_id),
  enrollment_id uuid not null default gen_random_uuid(),
  expected_credential_version integer not null default 1,
  replacement_authorized boolean not null default false,
  secret_ciphertext text not null,
  expires_at timestamptz not null,
  failed_attempts smallint not null default 0 check (failed_attempts between 0 and 10),
  blocked_until timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.mss_totp_credentials (
  user_id text primary key,
  secret_ciphertext text not null,
  enabled_at timestamptz not null default now(),
  credential_version integer not null default 1,
  last_accepted_step bigint not null default 0,
  failed_attempts smallint not null default 0 check (failed_attempts between 0 and 10),
  blocked_until timestamptz
);

create table if not exists public.mss_totp_recovery_codes (
  user_id text not null,
  credential_version integer not null,
  code_digest text not null check (code_digest ~ '^[0-9a-f]{64}$'),
  used_at timestamptz,
  created_at timestamptz not null default now(),
  primary key(user_id,credential_version,code_digest)
);

create table if not exists public.mss_assistant_registry (
  assistant_id uuid primary key,
  user_id text not null,
  status text not null default 'draft' check (status in ('draft','active','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  first_exported_at timestamptz
);
create index if not exists mss_assistant_registry_owner_status_idx on public.mss_assistant_registry(user_id,status);

create table if not exists public.mss_creation_requests (
  request_id uuid primary key,
  user_id text not null,
  assistant_id uuid not null references public.mss_assistant_registry(assistant_id),
  mode_id text not null references public.mss_mode_policies(mode_id),
  package_sha256 text not null check (package_sha256 ~ '^[0-9a-f]{64}$'),
  status text not null check (status in ('authorized','completed','rejected')),
  policy_version integer not null,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists mss_creation_user_mode_idx on public.mss_creation_requests(user_id, mode_id, status);

create table if not exists public.mss_security_audit (
  id bigint generated always as identity primary key,
  actor_user_id text,
  subject_user_id text,
  event_type text not null check (event_type ~ '^[a-z][a-z0-9_.-]{1,63}$'),
  mode_id text,
  outcome text not null check (outcome in ('allowed','denied','pending','changed','failed')),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object' and octet_length(metadata::text) <= 2000),
  occurred_at timestamptz not null default now()
);
create index if not exists mss_security_audit_recent_idx on public.mss_security_audit(occurred_at desc);

alter table public.mss_mode_policies enable row level security;
alter table public.mss_user_security enable row level security;
alter table public.mss_agreement_acceptances enable row level security;
alter table public.mss_security_sessions enable row level security;
alter table public.mss_captcha_challenges enable row level security;
alter table public.mss_captcha_rate_limits enable row level security;
alter table public.mss_rate_limit_policies enable row level security;
alter table public.mss_totp_pending enable row level security;
alter table public.mss_totp_credentials enable row level security;
alter table public.mss_totp_recovery_codes enable row level security;
alter table public.mss_assistant_registry enable row level security;
alter table public.mss_creation_requests enable row level security;
alter table public.mss_security_audit enable row level security;
alter table public.mav_verification_methods enable row level security;
alter table public.mav_verification_sessions enable row level security;
alter table public.mav_verification_attempts enable row level security;
alter table public.mav_rate_limits enable row level security;

revoke all on public.mss_mode_policies, public.mss_user_security, public.mss_agreement_acceptances,
  public.mss_captcha_challenges, public.mss_captcha_rate_limits, public.mss_rate_limit_policies, public.mss_totp_pending,
  public.mss_security_sessions,
  public.mss_totp_credentials, public.mss_totp_recovery_codes, public.mss_assistant_registry, public.mss_creation_requests, public.mss_security_audit,
  public.mav_verification_methods, public.mav_verification_sessions, public.mav_verification_attempts, public.mav_rate_limits from anon, authenticated;
grant select, insert, update, delete on public.mss_mode_policies, public.mss_user_security,
  public.mss_agreement_acceptances, public.mss_captcha_challenges, public.mss_captcha_rate_limits, public.mss_rate_limit_policies,
  public.mss_security_sessions,
  public.mss_totp_pending, public.mss_totp_credentials, public.mss_totp_recovery_codes, public.mss_assistant_registry, public.mss_creation_requests,
  public.mss_security_audit to service_role;
grant select, insert, update, delete on public.mav_verification_methods, public.mav_verification_sessions, public.mav_verification_attempts, public.mav_rate_limits to service_role;
grant usage, select on sequence public.mav_verification_attempts_attempt_id_seq to service_role;
revoke update, delete, truncate on public.mss_security_audit from service_role;
grant select, insert on public.mss_security_audit to service_role;
grant usage, select on sequence public.mss_security_audit_id_seq to service_role;

create or replace function public.mss_prevent_audit_mutation()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'mss_audit_is_append_only' using errcode='42501';
end $$;
drop trigger if exists mss_security_audit_no_mutation on public.mss_security_audit;
create trigger mss_security_audit_no_mutation before update or delete on public.mss_security_audit
for each row execute function public.mss_prevent_audit_mutation();

create or replace function public.mav_age_eligible(p_user_id text,p_minimum_age smallint)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select p_minimum_age is null or exists (
    select 1 from public.mss_user_security u
    join public.mav_verification_methods m on m.method_id=u.age_attestation_method
    where u.user_id=p_user_id and u.age_verification_status='verified'
      and u.age_verified_level>=p_minimum_age and u.age_attestation_revoked_at is null
      and (u.age_attestation_expires_at is null or u.age_attestation_expires_at>now())
      and u.age_verified_at is not null and u.age_policy_version is not null
      and u.age_assurance_level in ('substantial','high')
      and m.approved and m.availability_status='available'
      and m.assurance_level=u.age_assurance_level
      and m.method_version=u.age_attestation_method_version
      -- The verifier must attest the achieved threshold. A valid 18+ proof
      -- therefore satisfies a 16+ request even when that verifier only
      -- issues 18+ attestations.
      and u.age_verified_level=any(m.supported_thresholds)
  )
$$;

create or replace function public.mss_get_mode_policies()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.role() <> 'authenticated' or nullif(auth.jwt() ->> 'sub','') is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'modeId', mode_id, 'policyVersion', policy_version, 'enabled', enabled,
    'requireCaptcha', require_captcha, 'requireVerifiedEmail', require_verified_email,
    'requireAccountEligibility', require_account_eligibility, 'requireTotp', require_totp,
    'requirements', jsonb_build_array(
      jsonb_build_object('id','captcha','required',require_captcha),
      jsonb_build_object('id','email','required',require_verified_email),
      jsonb_build_object('id','eligibility','required',require_account_eligibility),
      jsonb_build_object('id','age','required',minimum_age is not null,'minimumAge',minimum_age,'available',age_verification_available),
      jsonb_build_object('id','totp','required',require_totp),
      jsonb_build_object('id','agreement','required',agreement_version is not null,'version',agreement_version)
    ), 'creationLimit', max_assistants, 'draftLimit', max_drafts
  ) order by case mode_id when 'basic' then 1 when 'spindle_0_2' then 2 else 3 end) from public.mss_mode_policies where enabled), '[]'::jsonb);
end $$;

create or replace function public.mss_resolve_session()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid text:=auth.jwt()->>'sub'; v_auth_time bigint; v_issuer text:=coalesce(auth.jwt()->>'iss',''); v_provider text:=coalesce(auth.jwt()->'firebase'->>'sign_in_provider',auth.jwt()->>'provider','unknown'); s public.mss_security_sessions%rowtype;
begin
  if auth.role()<>'authenticated' or nullif(v_uid,'') is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if coalesce(auth.jwt()->>'auth_time','') !~ '^\d{1,12}$' then raise exception 'trusted_auth_time_missing' using errcode='42501'; end if;
  v_auth_time:=(auth.jwt()->>'auth_time')::bigint;
  insert into public.mss_security_sessions(user_id,auth_time,issuer,auth_provider,expires_at) values(v_uid,v_auth_time,v_issuer,v_provider,now()+interval '12 hours') on conflict(user_id,auth_time,issuer,auth_provider) do nothing;
  select * into s from public.mss_security_sessions where user_id=v_uid and auth_time=v_auth_time and issuer=v_issuer and auth_provider=v_provider;
  if not found or s.revoked_at is not null or s.expires_at<=now() then raise exception 'security_session_expired' using errcode='42501'; end if;
  delete from public.mss_security_sessions where user_id=v_uid and expires_at<now()-interval '30 days';
  return jsonb_build_object('sessionId',s.session_id,'expiresAt',s.expires_at);
end $$;

create or replace function public.mss_active_session_matches(p_user_id text,p_session_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists(select 1 from public.mss_security_sessions s where s.session_id=p_session_id and s.user_id=p_user_id and s.revoked_at is null and s.expires_at>now()
    and s.auth_time=nullif(auth.jwt()->>'auth_time','')::bigint and s.issuer=coalesce(auth.jwt()->>'iss','')
    and s.auth_provider=coalesce(auth.jwt()->'firebase'->>'sign_in_provider',auth.jwt()->>'provider','unknown'))
$$;

drop function if exists public.mss_authorize_mode(text);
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

create or replace function public.mss_authorize_mode(p_mode_id text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare s jsonb;
begin
  s:=public.mss_resolve_session();
  return public.mss_authorize_mode(p_mode_id,(s->>'sessionId')::uuid,'select');
end $$;

create or replace function public.mss_request_eligibility_review()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid text := auth.jwt() ->> 'sub';
begin
  if auth.role()<>'authenticated' or nullif(v_uid,'') is null then raise exception 'authentication_required' using errcode='42501'; end if;
  insert into public.mss_user_security(user_id,eligibility_status) values(v_uid,'pending') on conflict(user_id) do nothing;
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,outcome) values(v_uid,v_uid,'eligibility.review.requested','pending');
  return jsonb_build_object('status',(select eligibility_status from public.mss_user_security where user_id=v_uid),'message','Your account review request is recorded. Access stays locked until an authorized Malvin review is complete.');
end $$;

create or replace function public.mss_accept_agreement(p_version text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid text := auth.jwt() ->> 'sub'; v_expected text;
begin
  if auth.role()<>'authenticated' or nullif(v_uid,'') is null then raise exception 'authentication_required' using errcode='42501'; end if;
  select agreement_version into v_expected from public.mss_mode_policies where mode_id='spindle_0_3' and enabled;
  if v_expected is null or p_version is distinct from v_expected then raise exception 'agreement_version_stale' using errcode='22023'; end if;
  insert into public.mss_agreement_acceptances(user_id,agreement_version) values(v_uid,p_version) on conflict do nothing;
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,mode_id,outcome,metadata) values(v_uid,v_uid,'agreement.accepted','spindle_0_3','changed',jsonb_build_object('version',p_version));
  return jsonb_build_object('accepted',true,'version',p_version);
end $$;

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

create or replace function public.mav_start_verification(p_mode_id text,p_method_id text,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid text:=auth.jwt()->>'sub'; v_session jsonb; p public.mss_mode_policies%rowtype; m public.mav_verification_methods%rowtype; prior public.mav_verification_sessions%rowtype; u public.mss_user_security%rowtype; n integer; blocked timestamptz; v_status text;
begin
  if auth.role()<>'authenticated' or nullif(v_uid,'') is null or p_request_id is null or p_mode_id not in ('spindle_0_2','spindle_0_3') then raise exception 'invalid_mav_request' using errcode='22023'; end if;
  v_session:=public.mss_resolve_session();
  select * into p from public.mss_mode_policies where mode_id=p_mode_id and enabled;
  if not found or p.minimum_age is null or p.minimum_age not in (16,18) then raise exception 'age_policy_unavailable' using errcode='42501'; end if;
  select * into m from public.mav_verification_methods where method_id=p_method_id;
  if not found then raise exception 'verification_method_unsupported' using errcode='22023'; end if;
  select * into u from public.mss_user_security where user_id=v_uid;
  if found and (u.eligibility_status in ('rejected','suspended') or u.risk_status in ('review','blocked')) then raise exception 'account_restricted' using errcode='42501'; end if;
  if public.mav_age_eligible(v_uid,p.minimum_age) then return jsonb_build_object('status','verified','alreadyVerified',true,'verifiedThreshold',u.age_verified_level); end if;
  if not (p.minimum_age=any(m.supported_thresholds)) then raise exception 'verification_method_unsupported' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('mav-session:'||v_uid,0));
  update public.mav_verification_sessions set status='expired',completed_at=coalesce(completed_at,now()),updated_at=now() where user_id=v_uid and status in ('awaiting_verification','processing','manual_review_required') and expires_at<=now();
  select * into prior from public.mav_verification_sessions where request_id=p_request_id;
  if found then
    if prior.user_id<>v_uid or prior.mode_id<>p_mode_id or prior.method_id<>p_method_id then raise exception 'mav_request_id_reused' using errcode='23505'; end if;
    return jsonb_build_object('verificationId',prior.verification_id,'status',prior.status,'expiresAt',prior.expires_at,'requestedThreshold',prior.requested_threshold,'alreadyVerified',false);
  end if;
  select blocked_until into blocked from public.mav_rate_limits where user_id=v_uid and limit_key='session_create' for update;
  if blocked>now() then
    insert into public.mav_verification_attempts(user_id,method_id,outcome) values(v_uid,p_method_id,'rate_limited');
    return jsonb_build_object('status','unable_to_verify','code','mav_rate_limited','retryAt',blocked);
  end if;
  insert into public.mav_rate_limits(user_id,limit_key,window_started_at,request_count) values(v_uid,'session_create',now(),1)
    on conflict(user_id,limit_key) do update set request_count=case when mav_rate_limits.window_started_at<now()-interval '1 hour' then 1 else mav_rate_limits.request_count+1 end,
      window_started_at=case when mav_rate_limits.window_started_at<now()-interval '1 hour' then now() else mav_rate_limits.window_started_at end,updated_at=now() returning request_count into n;
  if n>5 then
    update public.mav_rate_limits set blocked_until=now()+interval '1 hour',updated_at=now() where user_id=v_uid and limit_key='session_create';
    insert into public.mav_verification_attempts(user_id,method_id,outcome) values(v_uid,p_method_id,'rate_limited');
    return jsonb_build_object('status','unable_to_verify','code','mav_rate_limited','retryAt',now()+interval '1 hour');
  end if;
  v_status:=case when not p.age_verification_available or not m.approved or m.availability_status<>'available' then 'method_unavailable' else 'awaiting_verification' end;
  insert into public.mav_verification_sessions(request_id,user_id,mss_session_id,mode_id,requested_threshold,method_id,method_version,policy_version,status,expires_at,completed_at)
    values(p_request_id,v_uid,(v_session->>'sessionId')::uuid,p_mode_id,p.minimum_age,p_method_id,m.method_version,p.policy_version,v_status,now()+interval '10 minutes',case when v_status='method_unavailable' then now() else null end)
    returning * into prior;
  insert into public.mav_verification_attempts(user_id,verification_id,method_id,outcome) values(v_uid,prior.verification_id,p_method_id,case when v_status='method_unavailable' then 'method_unavailable' else 'session_created' end);
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,mode_id,outcome,metadata) values(v_uid,v_uid,'mav.session.created',p_mode_id,case when v_status='method_unavailable' then 'denied' else 'pending' end,jsonb_build_object('methodId',p_method_id,'requestedThreshold',p.minimum_age,'status',v_status));
  return jsonb_build_object('verificationId',prior.verification_id,'status',prior.status,'expiresAt',prior.expires_at,'requestedThreshold',prior.requested_threshold,'alreadyVerified',false);
end $$;

create or replace function public.mav_cancel_verification(p_verification_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid text:=auth.jwt()->>'sub'; v_session jsonb; r public.mav_verification_sessions%rowtype;
begin
  if auth.role()<>'authenticated' or nullif(v_uid,'') is null then raise exception 'authentication_required' using errcode='42501'; end if;
  v_session:=public.mss_resolve_session();
  update public.mav_verification_sessions set status='cancelled',completed_at=now(),updated_at=now()
    where verification_id=p_verification_id and user_id=v_uid and mss_session_id=(v_session->>'sessionId')::uuid and status in ('awaiting_verification','processing','manual_review_required') returning * into r;
  if not found then return jsonb_build_object('cancelled',false,'code','verification_session_not_active'); end if;
  insert into public.mav_verification_attempts(user_id,verification_id,method_id,outcome) values(v_uid,r.verification_id,r.method_id,'cancelled');
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,mode_id,outcome,metadata) values(v_uid,v_uid,'mav.session.cancelled',r.mode_id,'changed',jsonb_build_object('verificationId',r.verification_id));
  return jsonb_build_object('cancelled',true,'status','cancelled');
end $$;

create or replace function public.mav_get_verification_status(p_verification_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid text:=auth.jwt()->>'sub'; v_session jsonb; r public.mav_verification_sessions%rowtype;
begin
  if auth.role()<>'authenticated' or nullif(v_uid,'') is null then raise exception 'authentication_required' using errcode='42501'; end if;
  v_session:=public.mss_resolve_session();
  update public.mav_verification_sessions set status='expired',completed_at=coalesce(completed_at,now()),updated_at=now()
    where verification_id=p_verification_id and user_id=v_uid and mss_session_id=(v_session->>'sessionId')::uuid and status in ('awaiting_verification','processing','manual_review_required') and expires_at<=now();
  select * into r from public.mav_verification_sessions where verification_id=p_verification_id and user_id=v_uid and mss_session_id=(v_session->>'sessionId')::uuid;
  if not found then return jsonb_build_object('status','unable_to_verify','code','verification_session_not_found'); end if;
  return jsonb_build_object('verificationId',r.verification_id,'status',r.status,'requestedThreshold',r.requested_threshold,'expiresAt',r.expires_at,'completedAt',r.completed_at);
end $$;

-- Internal result sink for a future approved verifier only. No user/Edge route
-- calls this routine today; it refuses results while seeded methods stay off.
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

create or replace function public.mav_admin_revoke_attestation(p_subject_user_id text,p_reason_code text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid text:=auth.jwt()->>'sub';
begin
  if auth.role()<>'authenticated' or not exists(select 1 from public.alex_admin_memberships where user_id=v_uid and active and 'manageMssSecurity'=any(permissions)) then raise exception 'mss_policy_admin_required' using errcode='42501'; end if;
  if not exists(select 1 from public.mss_security_sessions s where s.user_id=v_uid and s.revoked_at is null and s.expires_at>now() and s.admin_step_up_until>now() and s.auth_time=nullif(auth.jwt()->>'auth_time','')::bigint and s.issuer=coalesce(auth.jwt()->>'iss','') and s.auth_provider=coalesce(auth.jwt()->'firebase'->>'sign_in_provider',auth.jwt()->>'provider','unknown')) then raise exception 'mss_admin_step_up_required' using errcode='42501'; end if;
  if p_subject_user_id is null or p_subject_user_id !~ '^[A-Za-z0-9_-]{1,128}$' or p_reason_code is null or p_reason_code !~ '^[a-z0-9_.-]{1,64}$' then raise exception 'invalid_mav_revocation' using errcode='22023'; end if;
  update public.mss_user_security set age_verification_status='revoked',age_verified_level=null,age_attestation_revoked_at=now(),updated_at=now() where user_id=p_subject_user_id and age_verification_status='verified';
  if not found then
    insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,outcome,metadata) values(v_uid,p_subject_user_id,'mav.attestation.revoke_not_found','denied',jsonb_build_object('reasonCode',p_reason_code));
    return jsonb_build_object('revoked',false,'code','active_attestation_not_found');
  end if;
  update public.mss_security_sessions set revoked_at=now() where user_id=p_subject_user_id and revoked_at is null;
  update public.mav_verification_sessions set status='revoked',completed_at=now(),updated_at=now() where user_id=p_subject_user_id and status in ('awaiting_verification','processing','manual_review_required');
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,outcome,metadata) values(v_uid,p_subject_user_id,'mav.attestation.revoked','changed',jsonb_build_object('reasonCode',p_reason_code));
  return jsonb_build_object('revoked',true);
end $$;

create or replace function public.mss_captcha_issue(p_user_id text,p_session_id uuid,p_ip_bucket text,p_challenge_id uuid,p_purpose text,p_answer_digest text,p_expires_at timestamptz)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare b text; n integer; buckets text[]; policy public.mss_rate_limit_policies%rowtype;
begin
  if auth.role()<>'service_role' then raise exception 'service_role_required' using errcode='42501'; end if;
  if not exists(select 1 from public.mss_security_sessions where session_id=p_session_id and user_id=p_user_id and revoked_at is null and expires_at>now()) then raise exception 'security_session_invalid' using errcode='42501'; end if;
  if p_purpose is null or p_purpose not in ('mode:basic','mode:spindle_0_2','mode:spindle_0_3') or p_expires_at is null or p_expires_at<=now() or p_expires_at>now()+interval '15 seconds' or p_answer_digest is null or p_answer_digest !~ '^[0-9a-f]{64}$' then raise exception 'invalid_captcha_challenge' using errcode='22023'; end if;
  select * into policy from public.mss_rate_limit_policies where policy_key='captcha';
  if not found then raise exception 'captcha_policy_unavailable' using errcode='55000'; end if;
  if exists(select 1 from public.mss_captcha_rate_limits where (bucket_key='u:'||p_user_id or (nullif(p_ip_bucket,'') is not null and bucket_key='i:'||p_ip_bucket)) and limit_kind='failure' and blocked_until>now()) then raise exception 'captcha_rate_limited' using errcode='42900'; end if;
  delete from public.mss_captcha_challenges where expires_at<now()-interval '1 day' or used_at<now()-interval '1 day';
  -- Serialise per-user issue activity; per-IP row upserts are atomic independently.
  perform pg_advisory_xact_lock(hashtextextended('captcha:'||p_user_id, 0));
  update public.mss_captcha_challenges set used_at=now() where session_id=p_session_id and purpose=p_purpose and used_at is null;
  buckets:=array['u:'||p_user_id]; if nullif(p_ip_bucket,'') is not null then buckets:=array_append(buckets,'i:'||p_ip_bucket); end if;
  foreach b in array buckets loop
    insert into public.mss_captcha_rate_limits(bucket_key,limit_kind,window_started_at,issue_count) values(b,'issue',now(),1)
    on conflict(bucket_key,limit_kind) do update set issue_count=case when mss_captcha_rate_limits.window_started_at < now()-make_interval(secs=>policy.issue_window_seconds) then 1 else mss_captcha_rate_limits.issue_count+1 end,
      window_started_at=case when mss_captcha_rate_limits.window_started_at < now()-make_interval(secs=>policy.issue_window_seconds) then now() else mss_captcha_rate_limits.window_started_at end,updated_at=now()
    returning issue_count into n;
    if n > policy.max_issues_per_window then raise exception 'captcha_rate_limited' using errcode='42900'; end if;
  end loop;
  insert into public.mss_captcha_challenges(challenge_id,user_id,session_id,ip_bucket,purpose,answer_digest,expires_at) values(p_challenge_id,p_user_id,p_session_id,p_ip_bucket,p_purpose,p_answer_digest,p_expires_at);
  return jsonb_build_object('issued',true,'expiresAt',p_expires_at);
end $$;

create or replace function public.mss_captcha_verify(p_user_id text,p_session_id uuid,p_ip_bucket text,p_challenge_id uuid,p_purpose text,p_answer_digest text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.mss_captcha_challenges%rowtype; fail_count integer; b text; buckets text[]; policy public.mss_rate_limit_policies%rowtype;
begin
  if auth.role()<>'service_role' then raise exception 'service_role_required' using errcode='42501'; end if;
  if not exists(select 1 from public.mss_security_sessions where session_id=p_session_id and user_id=p_user_id and revoked_at is null and expires_at>now()) then raise exception 'security_session_invalid' using errcode='42501'; end if;
  select * into policy from public.mss_rate_limit_policies where policy_key='captcha';
  if not found then raise exception 'captcha_policy_unavailable' using errcode='55000'; end if;
  perform pg_advisory_xact_lock(hashtextextended('captcha:'||p_user_id, 0));
  if exists(select 1 from public.mss_captcha_rate_limits where (bucket_key='u:'||p_user_id or (nullif(p_ip_bucket,'') is not null and bucket_key='i:'||p_ip_bucket)) and limit_kind='failure' and blocked_until>now()) then return jsonb_build_object('verified',false,'code','captcha_rate_limited'); end if;
  select * into c from public.mss_captcha_challenges where challenge_id=p_challenge_id and user_id=p_user_id and session_id=p_session_id and purpose=p_purpose for update;
  if not found then return jsonb_build_object('verified',false,'code','challenge_invalid'); end if;
  if c.used_at is not null then return jsonb_build_object('verified',false,'code','challenge_replayed'); end if;
  if c.expires_at<=now() then update public.mss_captcha_challenges set used_at=now() where challenge_id=p_challenge_id; return jsonb_build_object('verified',false,'code','challenge_expired'); end if;
  if c.ip_bucket<>p_ip_bucket or c.attempts>=policy.max_attempts_per_challenge or c.answer_digest<>p_answer_digest then
    update public.mss_captcha_challenges set attempts=least(attempts+1,policy.max_attempts_per_challenge),used_at=case when attempts+1>=policy.max_attempts_per_challenge then now() else used_at end where challenge_id=p_challenge_id;
    buckets:=array['u:'||p_user_id]; if nullif(p_ip_bucket,'') is not null then buckets:=array_append(buckets,'i:'||p_ip_bucket); end if;
    foreach b in array buckets loop
      insert into public.mss_captcha_rate_limits(bucket_key,limit_kind,window_started_at,failure_count) values(b,'failure',now(),1)
      on conflict(bucket_key,limit_kind) do update set failure_count=case when mss_captcha_rate_limits.window_started_at<now()-make_interval(secs=>policy.failure_window_seconds) then 1 else mss_captcha_rate_limits.failure_count+1 end,
        window_started_at=case when mss_captcha_rate_limits.window_started_at<now()-make_interval(secs=>policy.failure_window_seconds) then now() else mss_captcha_rate_limits.window_started_at end,
        blocked_until=case when (case when mss_captcha_rate_limits.window_started_at<now()-make_interval(secs=>policy.failure_window_seconds) then 1 else mss_captcha_rate_limits.failure_count+1 end)>=policy.max_failures_per_window then now()+make_interval(secs=>policy.lockout_seconds) else mss_captcha_rate_limits.blocked_until end,updated_at=now()
      returning failure_count into fail_count;
    end loop;
    insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,outcome,metadata) values(p_user_id,p_user_id,'captcha.verification.failed','failed',jsonb_build_object('attempt',c.attempts+1,'purpose',p_purpose));
    return jsonb_build_object('verified',false,'remainingAttempts',greatest(0,policy.max_attempts_per_challenge-c.attempts-1));
  end if;
  update public.mss_captcha_challenges set used_at=now() where challenge_id=p_challenge_id;
  -- Success never clears shared IP or account lockouts; counters expire only by their configured window.
  update public.mss_security_sessions set captcha_verified_until=now()+interval '15 minutes' where session_id=p_session_id and user_id=p_user_id;
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,outcome) values(p_user_id,p_user_id,'captcha.verified','allowed');
  return jsonb_build_object('verified',true);
end $$;

create or replace function public.mss_captcha_accessible_alternative(p_purpose text,p_session_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid text:=auth.jwt()->>'sub'; v_auth_time bigint;
begin
  if auth.role()<>'authenticated' or nullif(v_uid,'') is null or p_purpose is null or p_purpose not in ('mode:basic','mode:spindle_0_2','mode:spindle_0_3') then raise exception 'authentication_required' using errcode='42501'; end if;
  if not public.mss_active_session_matches(v_uid,p_session_id) or coalesce((auth.jwt()->>'email_verified')::boolean,false) is not true then raise exception 'accessible_alternative_unavailable' using errcode='42501'; end if;
  v_auth_time:=(auth.jwt()->>'auth_time')::bigint;
  if v_auth_time < extract(epoch from now())::bigint-300 then raise exception 'recent_primary_auth_required' using errcode='42501'; end if;
  if exists(select 1 from public.mss_user_security where user_id=v_uid and (eligibility_status in ('rejected','suspended') or risk_status in ('review','blocked'))) then raise exception 'account_restricted' using errcode='42501'; end if;
  update public.mss_security_sessions set captcha_verified_until=now()+interval '2 minutes' where session_id=p_session_id and user_id=v_uid;
  update public.mss_captcha_challenges set used_at=now() where session_id=p_session_id and purpose=p_purpose and used_at is null;
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,outcome,metadata) values(v_uid,v_uid,'captcha.accessible_alternative.used','allowed',jsonb_build_object('purpose',p_purpose));
  return jsonb_build_object('verified',true,'method','recent_verified_email_sign_in','validForSeconds',120);
end $$;

-- Remove pre-hardening overloads so previously granted RPC entry points cannot remain callable.
drop function if exists public.mss_totp_activate(text,text,bigint);
drop function if exists public.mss_authorize_package_export(text,uuid,text,text);
create or replace function public.mss_totp_activate(p_user_id text,p_session_id uuid,p_enrollment_id uuid,p_secret_ciphertext text,p_step bigint,p_recovery_digests text[])
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare pending public.mss_totp_pending%rowtype; credential public.mss_totp_credentials%rowtype; v_version integer; d text;
begin
  if auth.role()<>'service_role' then raise exception 'service_role_required' using errcode='42501'; end if;
  if length(p_secret_ciphertext)<40 or length(p_secret_ciphertext)>1024 or p_enrollment_id is null or p_step<0 or cardinality(p_recovery_digests) not between 8 and 12 then raise exception 'invalid_totp_secret' using errcode='22023'; end if;
  if (select count(distinct value) from unnest(p_recovery_digests) value)<>cardinality(p_recovery_digests) then raise exception 'duplicate_recovery_digest' using errcode='22023'; end if;
  foreach d in array p_recovery_digests loop if d !~ '^[0-9a-f]{64}$' then raise exception 'invalid_recovery_digest' using errcode='22023'; end if; end loop;
  if not exists(select 1 from public.mss_security_sessions where session_id=p_session_id and user_id=p_user_id and revoked_at is null and expires_at>now()) then raise exception 'security_session_invalid' using errcode='42501'; end if;
  select * into pending from public.mss_totp_pending where user_id=p_user_id and session_id=p_session_id and enrollment_id=p_enrollment_id and expires_at>now() and secret_ciphertext=p_secret_ciphertext for update;
  if not found then raise exception 'totp_enrollment_stale' using errcode='42501'; end if;
  select * into credential from public.mss_totp_credentials where user_id=p_user_id for update;
  if found then
    if not pending.replacement_authorized or pending.expected_credential_version<>credential.credential_version+1 then raise exception 'totp_replacement_not_authorized' using errcode='42501'; end if;
    v_version:=credential.credential_version+1;
    update public.mss_totp_credentials set secret_ciphertext=p_secret_ciphertext,last_accepted_step=p_step,credential_version=v_version,enabled_at=now(),failed_attempts=0,blocked_until=null where user_id=p_user_id;
    update public.mss_security_sessions set revoked_at=now() where user_id=p_user_id and session_id<>p_session_id and revoked_at is null;
  else
    if pending.replacement_authorized or pending.expected_credential_version<>1 then raise exception 'totp_replacement_not_authorized' using errcode='42501'; end if;
    v_version:=1;
    insert into public.mss_totp_credentials(user_id,secret_ciphertext,last_accepted_step,credential_version) values(p_user_id,p_secret_ciphertext,p_step,v_version);
  end if;
  delete from public.mss_totp_pending where user_id=p_user_id and enrollment_id=p_enrollment_id;
  delete from public.mss_totp_recovery_codes where user_id=p_user_id;
  insert into public.mss_totp_recovery_codes(user_id,credential_version,code_digest) select p_user_id,v_version,rec.digest from unnest(p_recovery_digests) as rec(digest);
  update public.mss_security_sessions set authorised_modes='{}',authorised_policy_versions='{}'::jsonb,captcha_verified_until=null,totp_verified_until=now()+interval '10 minutes',admin_step_up_until=now()+interval '10 minutes' where session_id=p_session_id and user_id=p_user_id;
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,mode_id,outcome,metadata) values(p_user_id,p_user_id,case when credential.user_id is null then 'totp.enrolled' else 'totp.replaced' end,'spindle_0_3','changed',jsonb_build_object('credentialVersion',v_version));
  return jsonb_build_object('enabled',true,'credentialVersion',v_version);
end $$;

create or replace function public.mss_totp_consume_recovery_code(p_user_id text,p_session_id uuid,p_code_digest text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare consumed integer;
begin
  if auth.role()<>'service_role' then raise exception 'service_role_required' using errcode='42501'; end if;
  if p_code_digest is null or p_code_digest !~ '^[0-9a-f]{64}$' or not exists(select 1 from public.mss_security_sessions where session_id=p_session_id and user_id=p_user_id and revoked_at is null and expires_at>now()) then raise exception 'security_session_invalid' using errcode='42501'; end if;
  update public.mss_totp_recovery_codes r set used_at=now() from public.mss_totp_credentials c where r.user_id=p_user_id and r.credential_version=c.credential_version and c.user_id=r.user_id and r.code_digest=p_code_digest and r.used_at is null;
  get diagnostics consumed=row_count;
  if consumed<>1 then return jsonb_build_object('consumed',false); end if;
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,mode_id,outcome) values(p_user_id,p_user_id,'totp.recovery_code.used','spindle_0_3','changed');
  return jsonb_build_object('consumed',true);
end $$;

create or replace function public.mss_totp_consume_step(p_user_id text,p_session_id uuid,p_step bigint,p_scope text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.mss_totp_credentials%rowtype;
begin
  if auth.role()<>'service_role' then raise exception 'service_role_required' using errcode='42501'; end if;
  if p_scope not in ('select','admin','replacement') or not exists(select 1 from public.mss_security_sessions where session_id=p_session_id and user_id=p_user_id and revoked_at is null and expires_at>now()) then raise exception 'security_session_invalid' using errcode='42501'; end if;
  select * into t from public.mss_totp_credentials where user_id=p_user_id for update;
  if not found or t.blocked_until>now() or p_step<=t.last_accepted_step then return jsonb_build_object('verified',false,'code','totp_replay_or_blocked'); end if;
  update public.mss_totp_credentials set last_accepted_step=p_step,failed_attempts=0 where user_id=p_user_id;
  update public.mss_security_sessions set totp_verified_until=now()+interval '10 minutes',admin_step_up_until=case when p_scope='admin' then now()+interval '10 minutes' else admin_step_up_until end where session_id=p_session_id and user_id=p_user_id;
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,mode_id,outcome) values(p_user_id,p_user_id,'totp.verified','spindle_0_3','allowed');
  return jsonb_build_object('verified',true,'validUntil',now()+interval '10 minutes');
end $$;

create or replace function public.mss_totp_record_failure(p_user_id text,p_enrollment boolean)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare n integer; until_at timestamptz;
begin
  if auth.role()<>'service_role' then raise exception 'service_role_required' using errcode='42501'; end if;
  if p_enrollment then
    update public.mss_totp_pending set failed_attempts=least(failed_attempts+1,10),blocked_until=case when failed_attempts+1>=5 then now()+interval '15 minutes' else blocked_until end where user_id=p_user_id returning failed_attempts,blocked_until into n,until_at;
  else
    update public.mss_totp_credentials set failed_attempts=least(failed_attempts+1,10),blocked_until=case when failed_attempts+1>=5 then now()+interval '15 minutes' else blocked_until end where user_id=p_user_id returning failed_attempts,blocked_until into n,until_at;
  end if;
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,mode_id,outcome,metadata) values(p_user_id,p_user_id,'totp.verification.failed','spindle_0_3','failed',jsonb_build_object('attempts',n));
  return jsonb_build_object('failedAttempts',n,'blockedUntil',until_at);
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

create or replace function public.mss_complete_package_export(p_user_id text,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.mss_creation_requests%rowtype;
begin
  if auth.role()<>'service_role' then raise exception 'service_role_required' using errcode='42501'; end if;
  update public.mss_creation_requests set status='completed',completed_at=coalesce(completed_at,now()) where request_id=p_request_id and user_id=p_user_id and status in ('authorized','completed') returning * into r;
  if not found then raise exception 'export_authorization_missing' using errcode='42501'; end if;
  return jsonb_build_object('completed',true,'requestId',r.request_id);
end $$;

create or replace function public.mss_admin_centre()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid text := auth.jwt()->>'sub';
begin
  if auth.role()<>'authenticated' or not exists(select 1 from public.alex_admin_memberships where user_id=v_uid and active and 'viewMssSecurity'=any(permissions)) then raise exception 'mss_admin_required' using errcode='42501'; end if;
  if not exists(select 1 from public.mss_security_sessions s where s.user_id=v_uid and s.revoked_at is null and s.expires_at>now() and s.admin_step_up_until>now()
    and s.auth_time=nullif(auth.jwt()->>'auth_time','')::bigint and s.issuer=coalesce(auth.jwt()->>'iss','') and s.auth_provider=coalesce(auth.jwt()->'firebase'->>'sign_in_provider',auth.jwt()->>'provider','unknown')) then raise exception 'mss_admin_step_up_required' using errcode='42501'; end if;
  return jsonb_build_object(
    'policies',(select coalesce(jsonb_agg(to_jsonb(p) order by p.mode_id),'[]'::jsonb) from public.mss_mode_policies p),
    'pendingReviews',(select count(*) from public.mss_user_security where eligibility_status='pending'),
    'pendingQueue',(select coalesce(jsonb_agg(jsonb_build_object('userId',user_id,'createdAt',created_at) order by created_at),'[]'::jsonb) from (select user_id,created_at from public.mss_user_security where eligibility_status='pending' order by created_at limit 100) q),
    'mav',jsonb_build_object(
      'methods',(select coalesce(jsonb_agg(jsonb_build_object('methodId',method_id,'displayName',display_name,'category',method_category,'availabilityStatus',availability_status,'approved',approved,'assuranceLevel',assurance_level,'supportedThresholds',supported_thresholds,'unavailableReason',unavailable_reason) order by method_id),'[]'::jsonb) from public.mav_verification_methods),
      'activeAttestations',(select count(*) from public.mss_user_security where age_verification_status='verified' and age_attestation_revoked_at is null and (age_attestation_expires_at is null or age_attestation_expires_at>now())),
      'expiredAttestations',(select count(*) from public.mss_user_security where age_verification_status='verified' and age_attestation_expires_at<=now() and age_attestation_revoked_at is null),
      'revokedAttestations',(select count(*) from public.mss_user_security where age_verification_status='revoked' or age_attestation_revoked_at is not null),
      'attestations',(select coalesce(jsonb_agg(jsonb_build_object('userId',user_id,'status',case when age_attestation_revoked_at is not null then 'revoked' when age_attestation_expires_at<=now() then 'expired' else age_verification_status end,'verifiedThreshold',age_verified_level,'methodId',age_attestation_method,'assuranceLevel',age_assurance_level,'verifiedAt',age_verified_at,'expiresAt',age_attestation_expires_at) order by age_verified_at desc),'[]'::jsonb) from (select user_id,age_verification_status,age_verified_level,age_attestation_method,age_assurance_level,age_verified_at,age_attestation_expires_at,age_attestation_revoked_at from public.mss_user_security where age_verification_status='verified' or age_attestation_revoked_at is not null order by age_verified_at desc nulls last limit 100) q),
      'pendingManualReviews',(select count(*) from public.mav_verification_sessions where status='manual_review_required'),
      'sessionStats',(select coalesce(jsonb_agg(jsonb_build_object('status',status,'count',count) order by status),'[]'::jsonb) from (select status,count(*)::integer count from public.mav_verification_sessions group by status) q),
      'attemptStats',(select coalesce(jsonb_agg(jsonb_build_object('outcome',outcome,'count',count) order by outcome),'[]'::jsonb) from (select outcome,count(*)::integer count from public.mav_verification_attempts group by outcome) q),
      'recentAttempts',(select coalesce(jsonb_agg(jsonb_build_object('methodId',method_id,'outcome',outcome,'occurredAt',created_at) order by created_at desc),'[]'::jsonb) from (select method_id,outcome,created_at from public.mav_verification_attempts order by created_at desc limit 50) q)
    ),
    'recentEvents',(select coalesce(jsonb_agg(jsonb_build_object('eventType',event_type,'modeId',mode_id,'outcome',outcome,'occurredAt',occurred_at) order by occurred_at desc),'[]'::jsonb) from (select event_type,mode_id,outcome,occurred_at from public.mss_security_audit order by occurred_at desc limit 50) x)
  );
end $$;

create or replace function public.mss_admin_update_policy(p_mode_id text,p_policy_version integer,p_enabled boolean,p_max_assistants integer,p_max_drafts integer,p_minimum_age smallint,p_require_captcha boolean,p_require_verified_email boolean,p_require_account_eligibility boolean,p_require_totp boolean,p_agreement_version text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid text := auth.jwt()->>'sub'; prior public.mss_mode_policies%rowtype;
begin
  if auth.role()<>'authenticated' or not exists(select 1 from public.alex_admin_memberships where user_id=v_uid and active and 'manageMssSecurity'=any(permissions)) then raise exception 'mss_policy_admin_required' using errcode='42501'; end if;
  if not exists(select 1 from public.mss_security_sessions s where s.user_id=v_uid and s.revoked_at is null and s.expires_at>now() and s.admin_step_up_until>now()
    and s.auth_time=nullif(auth.jwt()->>'auth_time','')::bigint and s.issuer=coalesce(auth.jwt()->>'iss','') and s.auth_provider=coalesce(auth.jwt()->'firebase'->>'sign_in_provider',auth.jwt()->>'provider','unknown')) then raise exception 'mss_admin_step_up_required' using errcode='42501'; end if;
  select * into prior from public.mss_mode_policies where mode_id=p_mode_id for update;
  if not found or p_policy_version<=prior.policy_version or p_max_assistants not between 1 and 100 or p_max_drafts not between 0 and 100 or p_mode_id not in ('basic','spindle_0_2','spindle_0_3') then raise exception 'invalid_or_stale_policy' using errcode='22023'; end if;
  if (p_mode_id='basic' and p_minimum_age is not null) or (p_mode_id in ('spindle_0_2','spindle_0_3') and (p_minimum_age is null or p_minimum_age not between 13 and 120)) then raise exception 'invalid_age_threshold' using errcode='22023'; end if;
  update public.mss_mode_policies set policy_version=p_policy_version,enabled=p_enabled,max_assistants=p_max_assistants,max_drafts=p_max_drafts,minimum_age=p_minimum_age,
    require_captcha=p_require_captcha,require_verified_email=p_require_verified_email,require_account_eligibility=p_require_account_eligibility,
    require_totp=case when p_mode_id='spindle_0_3' then true else p_require_totp end,
    agreement_version=case when p_mode_id='spindle_0_3' then coalesce(nullif(p_agreement_version,''),'spindle-0.3-advanced-v1') else nullif(p_agreement_version,'') end,
    updated_at=now() where mode_id=p_mode_id;
  insert into public.mss_security_audit(actor_user_id,event_type,mode_id,outcome,metadata) values(v_uid,'policy.updated',p_mode_id,'changed',jsonb_build_object('version',p_policy_version,'enabled',p_enabled));
  return jsonb_build_object('updated',true,'modeId',p_mode_id,'policyVersion',p_policy_version);
end $$;

create or replace function public.mss_admin_review_eligibility(p_subject_user_id text,p_status text,p_risk_status text,p_reason_code text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid text := auth.jwt()->>'sub';
begin
  if auth.role()<>'authenticated' or not exists(select 1 from public.alex_admin_memberships where user_id=v_uid and active and 'reviewMssEligibility'=any(permissions)) then raise exception 'mss_review_permission_required' using errcode='42501'; end if;
  if not exists(select 1 from public.mss_security_sessions s where s.user_id=v_uid and s.revoked_at is null and s.expires_at>now() and s.admin_step_up_until>now()
    and s.auth_time=nullif(auth.jwt()->>'auth_time','')::bigint and s.issuer=coalesce(auth.jwt()->>'iss','') and s.auth_provider=coalesce(auth.jwt()->'firebase'->>'sign_in_provider',auth.jwt()->>'provider','unknown')) then raise exception 'mss_admin_step_up_required' using errcode='42501'; end if;
  if p_subject_user_id=v_uid then raise exception 'self_approval_forbidden' using errcode='42501'; end if;
  if p_status not in ('eligible','rejected','suspended') or p_risk_status not in ('clear','review','blocked') or p_reason_code !~ '^[a-z0-9_.-]{1,64}$' then raise exception 'invalid_review' using errcode='22023'; end if;
  insert into public.mss_user_security(user_id,eligibility_status,risk_status,eligibility_reviewed_at,eligibility_reviewed_by) values(p_subject_user_id,p_status,p_risk_status,now(),v_uid)
  on conflict(user_id) do update set eligibility_status=excluded.eligibility_status,risk_status=excluded.risk_status,eligibility_reviewed_at=now(),eligibility_reviewed_by=v_uid,updated_at=now();
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,outcome,metadata) values(v_uid,p_subject_user_id,'eligibility.reviewed',case when p_status='eligible' and p_risk_status='clear' then 'allowed' else 'denied' end,jsonb_build_object('status',p_status,'riskStatus',p_risk_status,'reasonCode',p_reason_code));
  if p_status in ('suspended','rejected') or p_risk_status='blocked' then update public.mss_security_sessions set revoked_at=now() where user_id=p_subject_user_id and revoked_at is null; end if;
  return jsonb_build_object('reviewed',true,'status',p_status,'riskStatus',p_risk_status);
end $$;

drop function if exists public.alex_save_my_config(text,text,text,text,integer,jsonb);
create or replace function public.alex_save_my_config(
  p_mode_id text,p_mode_version text,p_role_id text,p_role_version text,p_policy_version integer,p_device_control jsonb,p_assistant_id uuid
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid text := auth.jwt() ->> 'sub'; v_auth jsonb; p public.mss_mode_policies%rowtype; a public.mss_assistant_registry%rowtype; draft_count integer;
begin
  if auth.role()<>'authenticated' or nullif(v_uid,'') is null then raise exception 'authentication_required' using errcode='42501'; end if;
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

revoke all on function public.mss_get_mode_policies(), public.mss_resolve_session(), public.mss_active_session_matches(text,uuid), public.mss_authorize_mode(text), public.mss_authorize_mode(text,uuid,text), public.mss_captcha_accessible_alternative(text,uuid), public.mss_request_eligibility_review(), public.mss_accept_agreement(text),
  public.mss_captcha_issue(text,uuid,text,uuid,text,text,timestamptz), public.mss_captcha_verify(text,uuid,text,uuid,text,text), public.mss_totp_activate(text,uuid,uuid,text,bigint,text[]), public.mss_totp_consume_recovery_code(text,uuid,text), public.mss_totp_consume_step(text,uuid,bigint,text), public.mss_totp_record_failure(text,boolean),
  public.mss_authorize_package_export(text,uuid,uuid,uuid,text,text), public.mss_complete_package_export(text,uuid), public.mss_admin_centre(), public.mss_admin_update_policy(text,integer,boolean,integer,integer,smallint,boolean,boolean,boolean,boolean,text), public.mss_admin_review_eligibility(text,text,text,text),
  public.mav_age_eligible(text,smallint), public.mav_get_my_status(), public.mav_start_verification(text,text,uuid), public.mav_cancel_verification(uuid), public.mav_get_verification_status(uuid), public.mav_complete_verification(uuid,text,smallint,text,uuid,timestamptz), public.mav_admin_revoke_attestation(text,text)
from public, anon, authenticated;
grant execute on function public.mss_get_mode_policies(), public.mss_resolve_session(), public.mss_authorize_mode(text), public.mss_authorize_mode(text,uuid,text), public.mss_captcha_accessible_alternative(text,uuid), public.mss_request_eligibility_review(), public.mss_accept_agreement(text), public.mss_admin_centre(), public.mss_admin_update_policy(text,integer,boolean,integer,integer,smallint,boolean,boolean,boolean,boolean,text), public.mss_admin_review_eligibility(text,text,text,text), public.alex_save_my_config(text,text,text,text,integer,jsonb,uuid), public.mav_get_my_status(), public.mav_start_verification(text,text,uuid), public.mav_cancel_verification(uuid), public.mav_get_verification_status(uuid), public.mav_admin_revoke_attestation(text,text) to authenticated;
grant execute on function public.mss_captcha_issue(text,uuid,text,uuid,text,text,timestamptz), public.mss_captcha_verify(text,uuid,text,uuid,text,text), public.mss_totp_activate(text,uuid,uuid,text,bigint,text[]), public.mss_totp_consume_recovery_code(text,uuid,text), public.mss_totp_consume_step(text,uuid,bigint,text), public.mss_totp_record_failure(text,boolean), public.mss_authorize_package_export(text,uuid,uuid,uuid,text,text), public.mss_complete_package_export(text,uuid), public.mav_complete_verification(uuid,text,smallint,text,uuid,timestamptz) to service_role;

-- Ensure no direct client can bypass the policy/creation RPCs.
revoke all on function public.alex_save_my_config(text,text,text,text,integer,jsonb,uuid) from public, anon;
grant execute on function public.alex_save_my_config(text,text,text,text,integer,jsonb,uuid) to authenticated;
revoke all on function public.mav_age_eligible(text,smallint) from public, anon, authenticated;
revoke all on function public.mav_complete_verification(uuid,text,smallint,text,uuid,timestamptz) from public, anon, authenticated;
