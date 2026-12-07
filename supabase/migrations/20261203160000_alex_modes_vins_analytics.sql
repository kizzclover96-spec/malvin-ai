-- Ale-X modes, server-authoritative Cloud Vins, consented aggregate analytics,
-- versioned Vin policy, and device-control configuration contracts.
-- Firebase Auth must be connected as a Supabase third-party auth provider.

create table if not exists public.alex_intelligence_modes (
  mode_id text primary key check (mode_id in ('basic', 'spindle_0_2', 'spindle_0_3')),
  display_name text not null,
  mode_version text not null,
  monthly_local_benchmark bigint not null default 0 check (monthly_local_benchmark >= 0),
  monthly_cloud_allowance bigint not null default 0 check (monthly_cloud_allowance >= 0),
  local_enforcement text not null default 'none' check (local_enforcement = 'none'),
  capabilities jsonb not null default '[]'::jsonb check (jsonb_typeof(capabilities) = 'array'),
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.alex_intelligence_modes (mode_id, display_name, mode_version, monthly_local_benchmark, monthly_cloud_allowance, capabilities)
values
  ('basic', 'Basic', '1.0.0', 20000, 0, '["standalone_offline","configured_commands","bounded_calculation"]'),
  ('spindle_0_2', 'Spindle 0.02', '1.0.0', 40000, 0, '["basic","phone_local_intelligence"]'),
  ('spindle_0_3', 'Spindle 0.3', '1.0.0', 0, 60000, '["spindle_0_2","authenticated_cloud_intelligence"]')
on conflict (mode_id) do update set
  display_name = excluded.display_name,
  mode_version = excluded.mode_version,
  monthly_local_benchmark = excluded.monthly_local_benchmark,
  monthly_cloud_allowance = excluded.monthly_cloud_allowance,
  capabilities = excluded.capabilities,
  updated_at = now();

create table if not exists public.alex_vin_policies (
  policy_version integer not null check (policy_version > 0),
  operation_id text not null check (operation_id ~ '^[a-z][a-z0-9_]{0,63}$'),
  category text not null check (category in ('local', 'cloud', 'zero-essential')),
  mode_id text references public.alex_intelligence_modes(mode_id),
  model_id text not null default '*',
  base_vins integer not null default 0 check (base_vins >= 0),
  input_vins_per_1k numeric(12,4) not null default 0 check (input_vins_per_1k >= 0),
  output_vins_per_1k numeric(12,4) not null default 0 check (output_vins_per_1k >= 0),
  input_usd_per_million numeric(14,8) check (input_usd_per_million is null or input_usd_per_million >= 0),
  output_usd_per_million numeric(14,8) check (output_usd_per_million is null or output_usd_per_million >= 0),
  essential_zero boolean not null default false,
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (policy_version, operation_id, model_id),
  check (not essential_zero or (category = 'zero-essential' and base_vins = 0 and input_vins_per_1k = 0 and output_vins_per_1k = 0))
);

insert into public.alex_vin_policies (policy_version, operation_id, category, mode_id, model_id, base_vins, input_vins_per_1k, output_vins_per_1k, input_usd_per_million, output_usd_per_million, essential_zero)
values
  (1, 'wake_word_activation', 'local', null, '*', 0, 0, 0, null, null, false),
  (1, 'basic_greeting', 'local', 'basic', '*', 1, 0, 0, null, null, false),
  (1, 'predefined_offline_command', 'local', null, '*', 2, 0, 0, null, null, false),
  (1, 'basic_calculation', 'local', null, '*', 2, 0, 0, null, null, false),
  (1, 'offline_dictionary_lookup', 'local', 'spindle_0_2', '*', 3, 0, 0, null, null, false),
  (1, 'personal_memory_retrieval', 'local', null, '*', 5, 0, 0, null, null, false),
  (1, 'role_specific_assistance', 'local', null, '*', 5, 0, 0, null, null, false),
  (1, 'offline_contextual_response', 'local', 'spindle_0_2', '*', 10, 0, 0, null, null, false),
  (1, 'advanced_offline_reasoning', 'local', 'spindle_0_2', '*', 20, 0, 0, null, null, false),
  (1, 'basic_usb_command', 'local', 'basic', '*', 3, 0, 0, null, null, false),
  (1, 'supported_computer_workflow', 'local', 'spindle_0_2', '*', 25, 0, 0, null, null, false),
  (1, 'unsuccessful_local_request', 'local', null, '*', 1, 0, 0, null, null, false),
  (1, 'emergency_or_safety', 'zero-essential', null, '*', 0, 0, 0, null, null, true),
  (1, 'cloud_conversation', 'cloud', 'spindle_0_3', 'gemini-2.5-flash', 30, 10, 20, null, null, false)
on conflict (policy_version, operation_id, model_id) do nothing;

create table if not exists public.alex_user_configs (
  user_id text primary key,
  intelligence_mode_id text not null references public.alex_intelligence_modes(mode_id),
  intelligence_mode_version text not null,
  role_id text,
  role_version text,
  vin_policy_version integer not null default 1 check (vin_policy_version > 0),
  device_control jsonb not null default '{}'::jsonb check (jsonb_typeof(device_control) = 'object'),
  updated_at timestamptz not null default now()
);

create table if not exists public.alex_analytics_consents (
  id bigint generated always as identity primary key,
  user_id text not null,
  status text not null check (status in ('granted', 'denied')),
  changed_at timestamptz not null default now()
);
create index if not exists alex_analytics_consents_latest_idx on public.alex_analytics_consents (user_id, changed_at desc, id desc);

create table if not exists public.alex_local_usage_reports (
  user_id text not null,
  report_id text not null check (report_id ~ '^[a-zA-Z0-9:_-]{1,100}$'),
  period_start date not null,
  local_vins bigint not null check (local_vins >= 0),
  interactions bigint not null check (interactions >= 0),
  successful_interactions bigint not null check (successful_interactions >= 0),
  failed_interactions bigint not null check (failed_interactions >= 0),
  active_days integer not null check (active_days between 0 and 31),
  by_mode jsonb not null default '{}'::jsonb check (jsonb_typeof(by_mode) = 'object'),
  by_role jsonb not null default '{}'::jsonb check (jsonb_typeof(by_role) = 'object'),
  by_capability jsonb not null default '{}'::jsonb check (jsonb_typeof(by_capability) = 'object'),
  policy_versions integer[] not null default '{}',
  reporting_status text not null check (reporting_status in ('estimated_local_clock', 'unassigned', 'incomplete')),
  received_at timestamptz not null default now(),
  primary key (user_id, report_id)
);

create table if not exists public.alex_monthly_cloud_usage (
  user_id text not null,
  period_start date not null,
  allowance_vins bigint not null check (allowance_vins >= 0),
  used_vins bigint not null default 0 check (used_vins >= 0),
  reserved_vins bigint not null default 0 check (reserved_vins >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, period_start)
);

create table if not exists public.alex_cloud_reservations (
  request_id uuid primary key,
  user_id text not null,
  period_start date not null,
  reserved_vins integer not null check (reserved_vins > 0),
  actual_vins integer,
  status text not null check (status in ('reserved', 'settled', 'released', 'rejected')),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  error_code text,
  foreign key (user_id, period_start) references public.alex_monthly_cloud_usage(user_id, period_start)
);
create index if not exists alex_cloud_reservations_user_period_idx on public.alex_cloud_reservations (user_id, period_start, status);

create table if not exists public.alex_cloud_vin_ledger (
  id bigint generated always as identity primary key,
  request_id uuid not null unique references public.alex_cloud_reservations(request_id),
  user_id text not null,
  period_start date not null,
  cloud_vins integer not null check (cloud_vins >= 0),
  policy_version integer not null,
  model_id text not null,
  provider_input_tokens integer,
  provider_output_tokens integer,
  provider_cost_usd numeric(14,8),
  cost_status text not null check (cost_status in ('measured', 'unavailable')),
  created_at timestamptz not null default now()
);

create table if not exists public.alex_admin_memberships (
  user_id text primary key,
  permissions text[] not null default '{}',
  active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.alex_intelligence_modes enable row level security;
alter table public.alex_vin_policies enable row level security;
alter table public.alex_user_configs enable row level security;
alter table public.alex_analytics_consents enable row level security;
alter table public.alex_local_usage_reports enable row level security;
alter table public.alex_monthly_cloud_usage enable row level security;
alter table public.alex_cloud_reservations enable row level security;
alter table public.alex_cloud_vin_ledger enable row level security;
alter table public.alex_admin_memberships enable row level security;

drop policy if exists alex_modes_read on public.alex_intelligence_modes;
create policy alex_modes_read on public.alex_intelligence_modes for select to anon, authenticated using (enabled);
drop policy if exists alex_vin_policies_read on public.alex_vin_policies;
create policy alex_vin_policies_read on public.alex_vin_policies for select to anon, authenticated using (active);
drop policy if exists alex_user_configs_read_own on public.alex_user_configs;
create policy alex_user_configs_read_own on public.alex_user_configs for select to authenticated using (user_id = (auth.jwt() ->> 'sub'));
drop policy if exists alex_local_reports_read_own on public.alex_local_usage_reports;
create policy alex_local_reports_read_own on public.alex_local_usage_reports for select to authenticated using (user_id = (auth.jwt() ->> 'sub'));
-- No client write policies on allowances, reservations, ledgers, consents, or admin membership.
revoke all on public.alex_intelligence_modes, public.alex_vin_policies, public.alex_user_configs,
  public.alex_analytics_consents, public.alex_local_usage_reports, public.alex_monthly_cloud_usage,
  public.alex_cloud_reservations, public.alex_cloud_vin_ledger, public.alex_admin_memberships
from anon, authenticated;
grant select on public.alex_intelligence_modes, public.alex_vin_policies to anon, authenticated;
grant select on public.alex_user_configs, public.alex_local_usage_reports to authenticated;

create or replace function public.alex_save_my_config(
  p_mode_id text,
  p_mode_version text,
  p_role_id text,
  p_role_version text,
  p_policy_version integer,
  p_device_control jsonb
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid text := auth.jwt() ->> 'sub';
begin
  if auth.role() <> 'authenticated' or nullif(v_uid, '') is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if p_mode_id not in ('basic', 'spindle_0_2', 'spindle_0_3') then raise exception 'invalid_mode' using errcode = '22023'; end if;
  if coalesce(p_mode_version, '') !~ '^\d+\.\d+\.\d+$' or p_policy_version < 1 then raise exception 'invalid_version' using errcode = '22023'; end if;
  if jsonb_typeof(p_device_control) <> 'object' or length(p_device_control::text) > 4000 then raise exception 'invalid_device_preferences' using errcode = '22023'; end if;
  if p_device_control ->> 'requireVerbalAuthorization' <> 'true' or p_device_control ->> 'requireAdditionalConfirmation' <> 'true' then raise exception 'device_control_requires_authorisation' using errcode = '22023'; end if;
  insert into public.alex_user_configs (user_id, intelligence_mode_id, intelligence_mode_version, role_id, role_version, vin_policy_version, device_control)
  values (v_uid, p_mode_id, p_mode_version, nullif(p_role_id, ''), nullif(p_role_version, ''), p_policy_version, p_device_control)
  on conflict (user_id) do update set
    intelligence_mode_id = excluded.intelligence_mode_id,
    intelligence_mode_version = excluded.intelligence_mode_version,
    role_id = excluded.role_id,
    role_version = excluded.role_version,
    vin_policy_version = excluded.vin_policy_version,
    device_control = excluded.device_control,
    updated_at = now();
  return jsonb_build_object('ok', true, 'modeId', p_mode_id, 'modeVersion', p_mode_version, 'policyVersion', p_policy_version);
end $$;

create or replace function public.alex_set_my_analytics_consent(p_status text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid text := auth.jwt() ->> 'sub';
begin
  if auth.role() <> 'authenticated' or nullif(v_uid, '') is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if p_status not in ('granted', 'denied') then raise exception 'invalid_consent' using errcode = '22023'; end if;
  insert into public.alex_analytics_consents (user_id, status) values (v_uid, p_status);
  if p_status = 'denied' then delete from public.alex_local_usage_reports where user_id = v_uid; end if;
  return jsonb_build_object('status', p_status, 'changedAt', now());
end $$;

create or replace function public.alex_submit_my_local_report(
  p_report_id text, p_period_start date, p_local_vins bigint, p_interactions bigint,
  p_successful bigint, p_failed bigint, p_active_days integer,
  p_by_mode jsonb, p_by_role jsonb, p_by_capability jsonb,
  p_policy_versions integer[], p_reporting_status text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid text := auth.jwt() ->> 'sub';
begin
  if auth.role() <> 'authenticated' or nullif(v_uid, '') is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if coalesce((select c.status from public.alex_analytics_consents c where c.user_id = v_uid order by c.changed_at desc, c.id desc limit 1), 'denied') <> 'granted' then
    raise exception 'analytics_consent_required' using errcode = '42501';
  end if;
  if p_report_id !~ '^[a-zA-Z0-9:_-]{1,100}$' or p_local_vins < 0 or p_interactions < 0 or p_successful < 0 or p_failed < 0 or p_active_days not between 0 and 31 then raise exception 'invalid_report' using errcode = '22023'; end if;
  if p_successful + p_failed > p_interactions or jsonb_typeof(p_by_mode) <> 'object' or jsonb_typeof(p_by_role) <> 'object' or jsonb_typeof(p_by_capability) <> 'object' then raise exception 'invalid_report_shape' using errcode = '22023'; end if;
  insert into public.alex_local_usage_reports (user_id, report_id, period_start, local_vins, interactions, successful_interactions, failed_interactions, active_days, by_mode, by_role, by_capability, policy_versions, reporting_status)
  values (v_uid, p_report_id, date_trunc('month', p_period_start)::date, p_local_vins, p_interactions, p_successful, p_failed, p_active_days, p_by_mode, p_by_role, p_by_capability, coalesce(p_policy_versions, '{}'), p_reporting_status)
  on conflict (user_id, report_id) do update set
    local_vins = excluded.local_vins, interactions = excluded.interactions,
    successful_interactions = excluded.successful_interactions, failed_interactions = excluded.failed_interactions,
    active_days = excluded.active_days, by_mode = excluded.by_mode, by_role = excluded.by_role,
    by_capability = excluded.by_capability, policy_versions = excluded.policy_versions,
    reporting_status = excluded.reporting_status, received_at = now();
  return jsonb_build_object('ok', true, 'reportId', p_report_id, 'idempotent', true);
end $$;

create or replace function public.alex_reserve_my_cloud_vins(p_request_id uuid, p_estimated_vins integer)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid text := auth.jwt() ->> 'sub';
  v_period date := date_trunc('month', timezone('utc', statement_timestamp()))::date;
  v_mode text;
  v_allowance bigint;
  v_used bigint;
  v_reserved bigint;
  v_rows integer;
begin
  if auth.role() <> 'authenticated' or nullif(v_uid, '') is null then raise exception 'authentication_required' using errcode = '42501'; end if;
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
  update public.alex_monthly_cloud_usage
  set reserved_vins = reserved_vins + p_estimated_vins, updated_at = now()
  where user_id = v_uid and period_start = v_period
    and used_vins + reserved_vins + p_estimated_vins <= allowance_vins
  returning allowance_vins, used_vins, reserved_vins into v_allowance, v_used, v_reserved;
  if not found then
    update public.alex_cloud_reservations set status = 'rejected', error_code = 'cloud_allowance_exhausted', completed_at = now() where request_id = p_request_id;
    select allowance_vins, used_vins, reserved_vins into v_allowance, v_used, v_reserved from public.alex_monthly_cloud_usage where user_id = v_uid and period_start = v_period;
    return jsonb_build_object('ok', false, 'code', 'cloud_allowance_exhausted', 'allowance', v_allowance, 'used', v_used, 'remaining', greatest(0, v_allowance - v_used - v_reserved));
  end if;
  return jsonb_build_object('ok', true, 'periodStart', v_period, 'reservedVins', p_estimated_vins, 'remaining', greatest(0, v_allowance - v_used - v_reserved));
end $$;

create or replace function public.alex_finalize_cloud_vins(
  p_request_id uuid, p_user_id text, p_actual_vins integer, p_policy_version integer,
  p_model_id text, p_input_tokens integer, p_output_tokens integer, p_cost_usd numeric, p_cost_status text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.alex_cloud_reservations%rowtype; a public.alex_monthly_cloud_usage%rowtype;
begin
  if auth.role() <> 'service_role' then raise exception 'service_role_required' using errcode = '42501'; end if;
  if p_actual_vins < 0 or p_policy_version < 1 or p_input_tokens < 0 or p_output_tokens < 0 or p_cost_status not in ('measured', 'unavailable') then raise exception 'invalid_settlement' using errcode = '22023'; end if;
  select * into r from public.alex_cloud_reservations where request_id = p_request_id and user_id = p_user_id for update;
  if not found then raise exception 'reservation_not_found' using errcode = 'P0002'; end if;
  if r.status <> 'reserved' then
    select * into a from public.alex_monthly_cloud_usage where user_id = p_user_id and period_start = r.period_start;
    return jsonb_build_object('ok', r.status = 'settled' or r.status = 'released', 'duplicate', true, 'actualVins', coalesce(r.actual_vins, 0), 'remaining', greatest(0, a.allowance_vins - a.used_vins - a.reserved_vins));
  end if;
  if p_actual_vins > r.reserved_vins then raise exception 'settlement_exceeds_reservation' using errcode = '22023'; end if;
  select * into a from public.alex_monthly_cloud_usage where user_id = p_user_id and period_start = r.period_start for update;
  update public.alex_monthly_cloud_usage set reserved_vins = greatest(0, reserved_vins - r.reserved_vins), used_vins = used_vins + p_actual_vins, updated_at = now()
  where user_id = p_user_id and period_start = r.period_start returning * into a;
  update public.alex_cloud_reservations set actual_vins = p_actual_vins, status = case when p_actual_vins = 0 then 'released' else 'settled' end, completed_at = now() where request_id = p_request_id;
  insert into public.alex_cloud_vin_ledger (request_id, user_id, period_start, cloud_vins, policy_version, model_id, provider_input_tokens, provider_output_tokens, provider_cost_usd, cost_status)
  values (p_request_id, p_user_id, r.period_start, p_actual_vins, p_policy_version, p_model_id, p_input_tokens, p_output_tokens, p_cost_usd, p_cost_status)
  on conflict (request_id) do nothing;
  return jsonb_build_object('ok', true, 'actualVins', p_actual_vins, 'allowance', a.allowance_vins, 'used', a.used_vins, 'remaining', greatest(0, a.allowance_vins - a.used_vins - a.reserved_vins));
end $$;

create or replace function public.alex_my_vin_usage()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid text := auth.jwt() ->> 'sub'; v_period date := date_trunc('month', timezone('utc', statement_timestamp()))::date; u public.alex_monthly_cloud_usage%rowtype;
begin
  if auth.role() <> 'authenticated' or nullif(v_uid, '') is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  select * into u from public.alex_monthly_cloud_usage where user_id = v_uid and period_start = v_period;
  return jsonb_build_object('periodStart', v_period, 'localVins', coalesce((select local_vins from public.alex_local_usage_reports where user_id = v_uid and period_start = v_period order by received_at desc limit 1), 0), 'cloudVins', coalesce(u.used_vins, 0), 'cloudAllowance', coalesce(u.allowance_vins, (select monthly_cloud_allowance from public.alex_intelligence_modes where mode_id = 'spindle_0_3')), 'cloudRemaining', greatest(0, coalesce(u.allowance_vins, (select monthly_cloud_allowance from public.alex_intelligence_modes where mode_id = 'spindle_0_3')) - coalesce(u.used_vins, 0) - coalesce(u.reserved_vins, 0)), 'syncStatus', case when u.user_id is null then 'Cloud usage is not yet synchronised for this period.' else 'Cloud allowance and consumption are read from the verified server ledger.' end);
end $$;

create or replace function public.alex_admin_vin_analytics(p_period_start date default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid text := auth.jwt() ->> 'sub'; v_period date := date_trunc('month', coalesce(p_period_start, timezone('utc', statement_timestamp())::date))::date;
begin
  if auth.role() <> 'authenticated' or not exists (select 1 from public.alex_admin_memberships a where a.user_id = v_uid and a.active and ('viewVinAnalytics' = any(a.permissions))) then raise exception 'admin_permission_required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'periodStart', v_period,
    'activeUsers', (select count(distinct user_id) from public.alex_local_usage_reports where period_start = v_period),
    'localVins', coalesce((select sum(local_vins) from public.alex_local_usage_reports where period_start = v_period), 0),
    'cloudVins', coalesce((select sum(l.cloud_vins) from public.alex_cloud_vin_ledger l where l.period_start = v_period and exists (select 1 from public.alex_analytics_consents c where c.user_id = l.user_id and c.status = 'granted' and c.changed_at <= l.created_at and not exists (select 1 from public.alex_analytics_consents newer where newer.user_id = c.user_id and (newer.changed_at, newer.id) > (c.changed_at, c.id)))), 0),
    'cloudInteractions', (select count(*) from public.alex_cloud_vin_ledger l where l.period_start = v_period and l.cloud_vins > 0 and exists (select 1 from public.alex_analytics_consents c where c.user_id = l.user_id and c.status = 'granted' and c.changed_at <= l.created_at and not exists (select 1 from public.alex_analytics_consents newer where newer.user_id = c.user_id and (newer.changed_at, newer.id) > (c.changed_at, c.id)))),
    'combinedVins', coalesce((select sum(local_vins) from public.alex_local_usage_reports where period_start = v_period), 0) + coalesce((select sum(l.cloud_vins) from public.alex_cloud_vin_ledger l where l.period_start = v_period and exists (select 1 from public.alex_analytics_consents c where c.user_id = l.user_id and c.status = 'granted' and c.changed_at <= l.created_at and not exists (select 1 from public.alex_analytics_consents newer where newer.user_id = c.user_id and (newer.changed_at, newer.id) > (c.changed_at, c.id)))), 0),
    'interactions', coalesce((select sum(interactions) from public.alex_local_usage_reports where period_start = v_period), 0) + (select count(*) from public.alex_cloud_vin_ledger l where l.period_start = v_period and l.cloud_vins > 0 and exists (select 1 from public.alex_analytics_consents c where c.user_id = l.user_id and c.status = 'granted' and c.changed_at <= l.created_at and not exists (select 1 from public.alex_analytics_consents newer where newer.user_id = c.user_id and (newer.changed_at, newer.id) > (c.changed_at, c.id)))),
    'successes', coalesce((select sum(successful_interactions) from public.alex_local_usage_reports where period_start = v_period), 0),
    'failures', coalesce((select sum(failed_interactions) from public.alex_local_usage_reports where period_start = v_period), 0),
    'byMode', coalesce((select jsonb_object_agg(k, v) from (select mode_id k, sum(vins) v from (select e.key mode_id, sum(e.value::numeric) vins from public.alex_local_usage_reports r cross join lateral jsonb_each_text(r.by_mode) e where r.period_start = v_period group by e.key union all select coalesce(p.mode_id, 'unknown'), sum(l.cloud_vins)::numeric from public.alex_cloud_vin_ledger l join public.alex_vin_policies p on p.policy_version = l.policy_version and p.model_id = l.model_id and p.operation_id = 'cloud_conversation' where l.period_start = v_period and exists (select 1 from public.alex_analytics_consents c where c.user_id = l.user_id and c.status = 'granted' and c.changed_at <= l.created_at and not exists (select 1 from public.alex_analytics_consents newer where newer.user_id = c.user_id and (newer.changed_at, newer.id) > (c.changed_at, c.id))) group by p.mode_id) usage group by mode_id) x), '{}'::jsonb),
    'byRole', coalesce((select jsonb_object_agg(k, v) from (select e.key k, sum(e.value::numeric) v from public.alex_local_usage_reports r cross join lateral jsonb_each_text(r.by_role) e where r.period_start = v_period group by e.key) x), '{}'::jsonb),
    'byCapability', coalesce((select jsonb_object_agg(k, v) from (select e.key k, sum(e.value::numeric) v from public.alex_local_usage_reports r cross join lateral jsonb_each_text(r.by_capability) e where r.period_start = v_period group by e.key) x), '{}'::jsonb),
    'providerCostUsd', coalesce((select sum(l.provider_cost_usd) from public.alex_cloud_vin_ledger l where l.period_start = v_period and l.cost_status = 'measured' and exists (select 1 from public.alex_analytics_consents c where c.user_id = l.user_id and c.status = 'granted' and c.changed_at <= l.created_at and not exists (select 1 from public.alex_analytics_consents newer where newer.user_id = c.user_id and (newer.changed_at, newer.id) > (c.changed_at, c.id)))), 0),
    'providerCostStatus', case when not exists (select 1 from public.alex_cloud_vin_ledger l where l.period_start = v_period and exists (select 1 from public.alex_analytics_consents c where c.user_id = l.user_id and c.status = 'granted' and c.changed_at <= l.created_at and not exists (select 1 from public.alex_analytics_consents newer where newer.user_id = c.user_id and (newer.changed_at, newer.id) > (c.changed_at, c.id)))) then 'no_data' when exists (select 1 from public.alex_cloud_vin_ledger l where l.period_start = v_period and l.cost_status = 'unavailable' and exists (select 1 from public.alex_analytics_consents c where c.user_id = l.user_id and c.status = 'granted' and c.changed_at <= l.created_at and not exists (select 1 from public.alex_analytics_consents newer where newer.user_id = c.user_id and (newer.changed_at, newer.id) > (c.changed_at, c.id)))) then 'incomplete' else 'measured' end
  );
end $$;

create or replace function public.alex_admin_update_vin_policy(
  p_policy_version integer, p_operation_id text, p_category text, p_mode_id text, p_model_id text,
  p_base_vins integer, p_input_vins_per_1k numeric, p_output_vins_per_1k numeric,
  p_input_usd_per_million numeric, p_output_usd_per_million numeric, p_essential_zero boolean default false
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid text := auth.jwt() ->> 'sub';
begin
  if auth.role() <> 'authenticated' or not exists (select 1 from public.alex_admin_memberships a where a.user_id = v_uid and a.active and ('manageVinPolicies' = any(a.permissions))) then raise exception 'policy_admin_permission_required' using errcode = '42501'; end if;
  if p_policy_version < 1 or p_operation_id !~ '^[a-z][a-z0-9_]{0,63}$' or p_category not in ('local', 'cloud', 'zero-essential') or p_base_vins < 0 or p_input_vins_per_1k < 0 or p_output_vins_per_1k < 0 then raise exception 'invalid_policy' using errcode = '22023'; end if;
  update public.alex_vin_policies set active = false where operation_id = p_operation_id and model_id = coalesce(p_model_id, '*') and active;
  insert into public.alex_vin_policies (policy_version, operation_id, category, mode_id, model_id, base_vins, input_vins_per_1k, output_vins_per_1k, input_usd_per_million, output_usd_per_million, essential_zero, active)
  values (p_policy_version, p_operation_id, p_category, p_mode_id, coalesce(p_model_id, '*'), p_base_vins, p_input_vins_per_1k, p_output_vins_per_1k, p_input_usd_per_million, p_output_usd_per_million, coalesce(p_essential_zero, false), true);
  return jsonb_build_object('ok', true, 'operationId', p_operation_id, 'policyVersion', p_policy_version);
end $$;

revoke all on function public.alex_save_my_config(text, text, text, text, integer, jsonb) from public, anon;
revoke all on function public.alex_set_my_analytics_consent(text) from public, anon;
revoke all on function public.alex_submit_my_local_report(text, date, bigint, bigint, bigint, bigint, integer, jsonb, jsonb, jsonb, integer[], text) from public, anon;
revoke all on function public.alex_reserve_my_cloud_vins(uuid, integer) from public, anon;
revoke all on function public.alex_finalize_cloud_vins(uuid, text, integer, integer, text, integer, integer, numeric, text) from public, anon, authenticated;
revoke all on function public.alex_my_vin_usage() from public, anon;
revoke all on function public.alex_admin_vin_analytics(date) from public, anon;
revoke all on function public.alex_admin_update_vin_policy(integer, text, text, text, text, integer, numeric, numeric, numeric, numeric, boolean) from public, anon;
grant execute on function public.alex_save_my_config(text, text, text, text, integer, jsonb) to authenticated;
grant execute on function public.alex_set_my_analytics_consent(text) to authenticated;
grant execute on function public.alex_submit_my_local_report(text, date, bigint, bigint, bigint, bigint, integer, jsonb, jsonb, jsonb, integer[], text) to authenticated;
grant execute on function public.alex_reserve_my_cloud_vins(uuid, integer) to authenticated;
grant execute on function public.alex_finalize_cloud_vins(uuid, text, integer, integer, text, integer, integer, numeric, text) to service_role;
grant execute on function public.alex_my_vin_usage() to authenticated;
grant execute on function public.alex_admin_vin_analytics(date) to authenticated;
grant execute on function public.alex_admin_update_vin_policy(integer, text, text, text, text, integer, numeric, numeric, numeric, numeric, boolean) to authenticated;
