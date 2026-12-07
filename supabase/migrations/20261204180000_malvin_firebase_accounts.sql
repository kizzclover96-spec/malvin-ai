-- Firebase remains the sole user authentication system. This profile table
-- maps Firebase string UIDs to Malvin backend records; it does not create
-- Supabase Auth users or duplicate passwords.

create table if not exists public.malvin_accounts (
  firebase_uid text primary key check (length(firebase_uid) between 1 and 128),
  email text,
  email_verified boolean not null default false,
  display_name text,
  account_created_at timestamptz not null default now(),
  last_sign_in_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  account_status text not null default 'active' check (account_status in ('active','restricted','disabled')),
  restrictions jsonb not null default '[]'::jsonb check (jsonb_typeof(restrictions)='array')
);
comment on table public.malvin_accounts is 'Backend-owned Malvin account profiles keyed by the verified Firebase UID.';
comment on column public.malvin_accounts.firebase_uid is 'Firebase Authentication UID (string); never a Supabase auth.users UUID.';
alter table public.malvin_accounts enable row level security;
revoke all on public.malvin_accounts from public, anon, authenticated;
grant select,insert,update,delete on public.malvin_accounts to service_role;

-- Preserve profiles for any rows created before this migration is applied.
do $$
declare r record;
begin
  for r in
    select * from (values
      ('alex_user_configs','user_id'),('alex_analytics_consents','user_id'),
      ('alex_local_usage_reports','user_id'),('alex_monthly_cloud_usage','user_id'),
      ('alex_cloud_reservations','user_id'),('alex_cloud_vin_ledger','user_id'),
      ('alex_admin_memberships','user_id'),('mss_user_security','user_id'),
      ('mav_verification_sessions','user_id'),('mav_verification_attempts','user_id'),
      ('mav_rate_limits','user_id'),('mss_agreement_acceptances','user_id'),
      ('mss_security_sessions','user_id'),('mss_captcha_challenges','user_id'),
      ('mss_totp_pending','user_id'),('mss_totp_credentials','user_id'),
      ('mss_totp_recovery_codes','user_id'),('mss_assistant_registry','user_id'),
      ('mss_creation_requests','user_id'),('mss_security_audit','actor_user_id'),
      ('mss_security_audit','subject_user_id')
    ) as refs(table_name,column_name)
  loop
    if to_regclass(format('public.%I',r.table_name)) is not null then
      execute format(
        'insert into public.malvin_accounts(firebase_uid) select distinct %I from public.%I where %I is not null on conflict(firebase_uid) do nothing',
        r.column_name,r.table_name,r.column_name
      );
    end if;
  end loop;
end $$;

-- Each specialised record keeps its existing table and RLS policy, with an
-- explicit FK back to the central Firebase identity. The IDs remain text.
do $$
declare r record; constraint_name text;
begin
  for r in
    select * from (values
      ('alex_user_configs','user_id'),('alex_analytics_consents','user_id'),
      ('alex_local_usage_reports','user_id'),('alex_monthly_cloud_usage','user_id'),
      ('alex_cloud_reservations','user_id'),('alex_cloud_vin_ledger','user_id'),
      ('alex_admin_memberships','user_id'),('mss_user_security','user_id'),
      ('mav_verification_sessions','user_id'),('mav_verification_attempts','user_id'),
      ('mav_rate_limits','user_id'),('mss_agreement_acceptances','user_id'),
      ('mss_security_sessions','user_id'),('mss_captcha_challenges','user_id'),
      ('mss_totp_pending','user_id'),('mss_totp_credentials','user_id'),
      ('mss_totp_recovery_codes','user_id'),('mss_assistant_registry','user_id'),
      ('mss_creation_requests','user_id'),('mss_security_audit','actor_user_id'),
      ('mss_security_audit','subject_user_id')
    ) as refs(table_name,column_name)
  loop
    if to_regclass(format('public.%I',r.table_name)) is not null then
      constraint_name := format('malvin_account_%s_%s_fk',r.table_name,r.column_name);
      if not exists(select 1 from pg_constraint where conname=constraint_name) then
        execute format('alter table public.%I add constraint %I foreign key (%I) references public.malvin_accounts(firebase_uid) on delete restrict not valid',r.table_name,constraint_name,r.column_name);
      end if;
      execute format('alter table public.%I validate constraint %I',r.table_name,constraint_name);
    end if;
  end loop;
end $$;

create or replace function public.malvin_ensure_account(
  p_user_id text,p_email text,p_email_verified boolean,p_display_name text
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_account public.malvin_accounts%rowtype; v_created boolean:=false;
begin
  if auth.role()<>'service_role' then raise exception 'service_role_required' using errcode='42501'; end if;
  if p_user_id is null or length(p_user_id) not between 1 and 128 then raise exception 'invalid_firebase_uid' using errcode='22023'; end if;
  insert into public.malvin_accounts(firebase_uid,email,email_verified,display_name)
  values(p_user_id,nullif(left(p_email,320),''),coalesce(p_email_verified,false),nullif(left(p_display_name,160),''))
  on conflict(firebase_uid) do nothing returning * into v_account;
  if found then
    v_created:=true;
  else
    update public.malvin_accounts set
      email=coalesce(nullif(left(p_email,320),''),email),
      email_verified=case when nullif(left(p_email,320),'') is not null then coalesce(p_email_verified,false) else email_verified end,
      display_name=coalesce(nullif(left(p_display_name,160),''),display_name),updated_at=now()
    where firebase_uid=p_user_id returning * into v_account;
  end if;
  return jsonb_build_object(
    'firebase_uid',v_account.firebase_uid,'email',v_account.email,
    'email_verified',v_account.email_verified,'display_name',v_account.display_name,
    'account_created_at',v_account.account_created_at,'last_sign_in_at',v_account.last_sign_in_at,
    'account_status',v_account.account_status,'restrictions',v_account.restrictions,'created',v_created
  );
end $$;

create or replace function public.malvin_record_account_signin(p_user_id text)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if auth.role()<>'service_role' then raise exception 'service_role_required' using errcode='42501'; end if;
  update public.malvin_accounts set last_sign_in_at=now(),updated_at=now() where firebase_uid=p_user_id;
  return found;
end $$;

create or replace function public.malvin_admin_set_account_status(p_subject_user_id text,p_status text,p_restrictions jsonb,p_reason_code text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_uid text:=auth.jwt()->>'sub'; v_account public.malvin_accounts%rowtype;
begin
  if auth.role()<>'authenticated' or not exists(select 1 from public.alex_admin_memberships where user_id=v_uid and active and 'manageMssSecurity'=any(permissions)) then raise exception 'mss_policy_admin_required' using errcode='42501'; end if;
  if not exists(select 1 from public.mss_security_sessions s where s.user_id=v_uid and s.revoked_at is null and s.expires_at>now() and s.admin_step_up_until>now()
    and s.auth_time=nullif(auth.jwt()->>'auth_time','')::bigint and s.issuer=coalesce(auth.jwt()->>'iss','') and s.auth_provider=coalesce(auth.jwt()->'firebase'->>'sign_in_provider',auth.jwt()->>'provider','unknown')) then raise exception 'mss_admin_step_up_required' using errcode='42501'; end if;
  if p_subject_user_id is null or length(p_subject_user_id) not between 1 and 128 or p_status is null or p_status not in ('active','restricted','disabled') or p_reason_code is null or p_reason_code !~ '^[a-z0-9_.-]{1,64}$' or p_restrictions is null or jsonb_typeof(p_restrictions)<>'array' or jsonb_array_length(p_restrictions)>20 then raise exception 'invalid_account_status_change' using errcode='22023'; end if;
  update public.malvin_accounts set account_status=p_status,restrictions=p_restrictions,updated_at=now() where firebase_uid=p_subject_user_id returning * into v_account;
  if not found then raise exception 'malvin_account_not_found' using errcode='P0002'; end if;
  insert into public.mss_security_audit(actor_user_id,subject_user_id,event_type,outcome,metadata)
    values(v_uid,p_subject_user_id,'account.status.changed','updated',jsonb_build_object('status',p_status,'reasonCode',p_reason_code));
  return jsonb_build_object('updated',true,'firebaseUid',v_account.firebase_uid,'accountStatus',v_account.account_status,'restrictions',v_account.restrictions);
end $$;

revoke all on function public.malvin_ensure_account(text,text,boolean,text),public.malvin_record_account_signin(text),public.malvin_admin_set_account_status(text,text,jsonb,text) from public,anon;
revoke all on function public.malvin_ensure_account(text,text,boolean,text),public.malvin_record_account_signin(text) from authenticated;
grant execute on function public.malvin_ensure_account(text,text,boolean,text),public.malvin_record_account_signin(text) to service_role;
revoke all on function public.malvin_admin_set_account_status(text,text,jsonb,text) from service_role;
grant execute on function public.malvin_admin_set_account_status(text,text,jsonb,text) to authenticated;
