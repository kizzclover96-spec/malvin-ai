-- Phase 3 central reasoning, consented per-installation conversation history,
-- structured application actions, optional connection permissions and Cloud Vin
-- reservation through the existing Ale-X usage ledger.

alter table public.malvin_application_policies
  add column if not exists optional_permissions text[] not null default '{}';

create table if not exists public.malvin_reasoning_requests (
  installation_id uuid not null references public.malvin_installations(installation_id) on delete cascade,
  request_id uuid not null,
  connection_id uuid not null references public.malvin_app_connections(connection_id) on delete cascade,
  request_sha256 text not null check (request_sha256 ~ '^[a-f0-9]{64}$'),
  interaction_kind text not null check (interaction_kind in ('text','transcribed_speech')),
  status text not null check (status in ('processing','completed','failed')),
  response_json jsonb check (response_json is null or jsonb_typeof(response_json) = 'object'),
  cloud_reserved_vins integer check (cloud_reserved_vins is null or cloud_reserved_vins >= 0),
  cloud_policy_version integer check (cloud_policy_version is null or cloud_policy_version > 0),
  cloud_model_id text,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  primary key (installation_id, request_id)
);
create index if not exists malvin_reasoning_requests_rate_idx
  on public.malvin_reasoning_requests(installation_id, created_at desc);
alter table public.malvin_reasoning_requests
  add column if not exists cloud_reserved_vins integer check (cloud_reserved_vins is null or cloud_reserved_vins >= 0),
  add column if not exists cloud_policy_version integer check (cloud_policy_version is null or cloud_policy_version > 0),
  add column if not exists cloud_model_id text;

create table if not exists public.malvin_reasoning_conversations (
  conversation_id uuid primary key,
  user_id text not null,
  alex_id text not null,
  connection_id uuid not null references public.malvin_app_connections(connection_id) on delete cascade,
  installation_id uuid not null references public.malvin_installations(installation_id) on delete cascade,
  application_id text not null references public.malvin_registered_apps(application_id),
  status text not null default 'active' check (status in ('active','deleted')),
  created_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (conversation_id, installation_id)
);
create index if not exists malvin_reasoning_conversations_installation_idx
  on public.malvin_reasoning_conversations(installation_id, last_activity_at desc)
  where status = 'active';

create table if not exists public.malvin_reasoning_messages (
  message_id bigint generated always as identity primary key,
  conversation_id uuid not null references public.malvin_reasoning_conversations(conversation_id) on delete cascade,
  installation_id uuid not null references public.malvin_installations(installation_id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null check (char_length(content) between 1 and 12000),
  created_at timestamptz not null default now()
);
create index if not exists malvin_reasoning_messages_context_idx
  on public.malvin_reasoning_messages(conversation_id, created_at desc, message_id desc);

create table if not exists public.malvin_reasoning_actions (
  action_id uuid primary key,
  request_id uuid not null,
  conversation_id uuid not null references public.malvin_reasoning_conversations(conversation_id) on delete cascade,
  user_id text not null,
  alex_id text not null,
  connection_id uuid not null references public.malvin_app_connections(connection_id) on delete cascade,
  installation_id uuid not null references public.malvin_installations(installation_id) on delete cascade,
  application_id text not null references public.malvin_registered_apps(application_id),
  capability_id text not null check (capability_id ~ '^[a-z][a-z0-9_.-]{1,95}$'),
  required_permission text not null check (required_permission ~ '^[a-z][a-z0-9_.:-]{1,95}$'),
  parameters jsonb not null check (jsonb_typeof(parameters) = 'object'),
  confirmation_required boolean not null,
  status text not null check (status in ('proposed','awaiting_confirmation','authorized','executing','completed','failed','cancelled','expired')),
  result jsonb,
  result_sha256 text check (result_sha256 is null or result_sha256 ~ '^[a-f0-9]{64}$'),
  error_code text check (error_code is null or error_code ~ '^[A-Z0-9_.-]{1,80}$'),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (installation_id, request_id)
    references public.malvin_reasoning_requests(installation_id, request_id) on delete cascade
);
create index if not exists malvin_reasoning_actions_context_idx
  on public.malvin_reasoning_actions(installation_id, conversation_id, created_at desc);
create index if not exists malvin_reasoning_actions_pending_idx
  on public.malvin_reasoning_actions(installation_id, expires_at)
  where status in ('proposed','awaiting_confirmation','authorized','executing');

alter table public.malvin_reasoning_requests enable row level security;
alter table public.malvin_reasoning_conversations enable row level security;
alter table public.malvin_reasoning_messages enable row level security;
alter table public.malvin_reasoning_actions enable row level security;
revoke all on public.malvin_reasoning_requests, public.malvin_reasoning_conversations,
  public.malvin_reasoning_messages, public.malvin_reasoning_actions from public, anon, authenticated;

create or replace function public.malvin_purge_expired_reasoning_messages()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare v_deleted integer;
begin
  delete from public.malvin_reasoning_messages where created_at < now() - interval '30 days';
  get diagnostics v_deleted = row_count;
  return v_deleted;
end $$;
revoke all on function public.malvin_purge_expired_reasoning_messages() from public, anon, authenticated;
grant execute on function public.malvin_purge_expired_reasoning_messages() to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute 'select cron.unschedule(jobid) from cron.job where jobname = ''malvin-reasoning-history-retention''';
    execute 'select cron.schedule(''malvin-reasoning-history-retention'',''17 * * * *'',''select public.malvin_purge_expired_reasoning_messages();'')';
  end if;
end $$;

create or replace function public.malvin_set_connection_permission(
  p_connection_id uuid,
  p_permission text,
  p_enabled boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid text := auth.jwt() ->> 'sub';
  v_connection public.malvin_app_connections;
  v_policy public.malvin_application_policies;
begin
  if auth.role() <> 'authenticated' or nullif(v_uid, '') is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if p_connection_id is null or p_permission is null
    or p_permission !~ '^[a-z][a-z0-9_.:-]{1,95}$' or p_enabled is null then
    raise exception 'invalid_connection_permission' using errcode = '22023';
  end if;
  select * into v_connection from public.malvin_app_connections
    where connection_id = p_connection_id and user_id = v_uid for update;
  if v_connection.connection_id is null or v_connection.status <> 'active'
    or v_connection.installation_status <> 'installed' then
    raise exception 'connection_unavailable' using errcode = '42501';
  end if;
  select * into v_policy from public.malvin_application_policies
    where application_id = v_connection.application_id
      and policy_version = v_connection.policy_version and enabled;
  if v_policy.application_id is null or not (p_permission = any(v_policy.optional_permissions)) then
    raise exception 'optional_permission_not_approved' using errcode = '42501';
  end if;
  if p_enabled then
    insert into public.malvin_permission_grants (connection_id, permission, granted_at, revoked_at)
      values (p_connection_id, p_permission, now(), null)
      on conflict (connection_id, permission) do update set granted_at = now(), revoked_at = null;
    update public.malvin_session_authorizations
      set scope = array(select distinct unnest(scope || array[p_permission]::text[]))
      where connection_id = p_connection_id and status = 'active' and expires_at > now();
  else
    update public.malvin_permission_grants set revoked_at = now()
      where connection_id = p_connection_id and permission = p_permission and revoked_at is null;
    update public.malvin_session_authorizations
      set scope = array_remove(scope, p_permission)
      where connection_id = p_connection_id and status = 'active';
    if p_permission = 'conversation.history' then
      delete from public.malvin_reasoning_messages m
        using public.malvin_reasoning_conversations c
        where c.conversation_id = m.conversation_id
          and c.connection_id = p_connection_id;
    end if;
  end if;
  insert into public.malvin_connection_events (connection_id, user_id, event_type, event_data)
    values (p_connection_id, v_uid, 'connection_permission_changed',
      jsonb_build_object('permission', p_permission, 'enabled', p_enabled));
  return jsonb_build_object('connectionId', p_connection_id, 'permission', p_permission, 'enabled', p_enabled);
end $$;
revoke all on function public.malvin_set_connection_permission(uuid,text,boolean) from public, anon;
grant execute on function public.malvin_set_connection_permission(uuid,text,boolean) to authenticated;

create or replace function public.malvin_begin_reasoning_request(
  p_session_sha256 text,
  p_installation_id uuid,
  p_request_id uuid,
  p_request_sha256 text,
  p_interaction_kind text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_session public.malvin_session_authorizations;
  v_installation public.malvin_installations;
  v_connection public.malvin_app_connections;
  v_application public.malvin_registered_apps;
  v_policy public.malvin_application_policies;
  v_mode text;
  v_existing public.malvin_reasoning_requests;
  v_required_permission text;
begin
  if auth.role() <> 'service_role' then raise exception 'service_role_required' using errcode = '42501'; end if;
  if p_session_sha256 is null or p_session_sha256 !~ '^[a-f0-9]{64}$'
    or p_installation_id is null or p_request_id is null
    or p_request_sha256 is null or p_request_sha256 !~ '^[a-f0-9]{64}$'
    or p_interaction_kind not in ('text','transcribed_speech') then
    raise exception 'invalid_reasoning_request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_installation_id::text, 0));
  select * into v_session from public.malvin_session_authorizations
    where installation_id = p_installation_id and verifier_sha256 = p_session_sha256
      and status = 'active' and expires_at > now() for update;
  if v_session.session_id is null then raise exception 'reasoning_session_rejected' using errcode = '42501'; end if;
  select * into v_installation from public.malvin_installations
    where installation_id = p_installation_id and connection_id = v_session.connection_id
      and status = 'installed' for update;
  if v_installation.installation_id is null then raise exception 'installation_unavailable' using errcode = '42501'; end if;
  select * into v_connection from public.malvin_app_connections
    where connection_id = v_session.connection_id and status = 'active'
      and installation_status = 'installed' and (expires_at is null or expires_at > now()) for update;
  if v_connection.connection_id is null then raise exception 'connection_unavailable' using errcode = '42501'; end if;
  if not exists (
    select 1 from public.malvin_accounts a where a.firebase_uid = v_connection.user_id and a.account_status = 'active'
  ) then raise exception 'account_unavailable' using errcode = '42501'; end if;
  if not exists (
    select 1 from public.alex_digital_activations d
    where d.user_id = v_connection.user_id and d.alex_id = v_connection.alex_id and d.status = 'active'
  ) then raise exception 'alex_identity_unavailable' using errcode = '42501'; end if;
  select * into v_application from public.malvin_registered_apps
    where application_id = v_connection.application_id and enabled;
  select * into v_policy from public.malvin_application_policies
    where application_id = v_connection.application_id
      and policy_version = v_connection.policy_version and enabled;
  if v_application.application_id is null or v_policy.application_id is null then
    raise exception 'application_policy_unavailable' using errcode = '42501';
  end if;
  if exists (
    select 1 from unnest(v_policy.required_permissions) required(permission)
    where not exists (
      select 1 from public.malvin_permission_grants g
      where g.connection_id = v_connection.connection_id and g.permission = required.permission and g.revoked_at is null
    )
  ) then raise exception 'required_permission_revoked' using errcode = '42501'; end if;
  v_required_permission := case when p_interaction_kind = 'text' then 'text.respond' else 'speech.respond' end;
  if not (v_required_permission = any(v_session.scope)) or not exists (
    select 1 from public.malvin_permission_grants g
    where g.connection_id = v_connection.connection_id
      and g.permission = v_required_permission and g.revoked_at is null
  ) then raise exception 'reasoning_permission_denied' using errcode = '42501'; end if;
  select intelligence_mode_id into v_mode from public.alex_user_configs where user_id = v_connection.user_id;
  if v_mode is null then raise exception 'intelligence_mode_unavailable' using errcode = 'P0002'; end if;
  select * into v_existing from public.malvin_reasoning_requests
    where installation_id = p_installation_id and request_id = p_request_id for update;
  if v_existing.request_id is not null then
    if v_existing.request_sha256 <> p_request_sha256 then
      raise exception 'reasoning_request_id_conflict' using errcode = '23505';
    end if;
    if v_existing.status = 'completed' and v_existing.response_json is not null then
      return jsonb_build_object(
        'userId', v_connection.user_id,
        'alexId', v_connection.alex_id,
        'connectionId', v_connection.connection_id,
        'installationId', p_installation_id,
        'applicationId', v_connection.application_id,
        'policyVersion', v_connection.policy_version,
        'intelligenceModeId', v_mode,
        'permissions', coalesce((
          select jsonb_agg(g.permission order by g.permission)
          from public.malvin_permission_grants g
          where g.connection_id = v_connection.connection_id and g.revoked_at is null
        ), '[]'::jsonb),
        'replayed', true,
        'response', v_existing.response_json
      );
    end if;
    raise exception 'reasoning_request_replayed' using errcode = '23505';
  end if;
  if (select count(*) from public.malvin_reasoning_requests
      where installation_id = p_installation_id and created_at > now() - interval '1 minute') >= 20
    or (select count(*) from public.malvin_reasoning_requests
      where installation_id = p_installation_id and created_at > now() - interval '1 day') >= 500 then
    raise exception 'reasoning_rate_limited' using errcode = '53300';
  end if;
  insert into public.malvin_reasoning_requests (
    installation_id, request_id, connection_id, request_sha256, interaction_kind, status
  ) values (
    p_installation_id, p_request_id, v_connection.connection_id, p_request_sha256, p_interaction_kind, 'processing'
  );
  update public.malvin_app_connections set last_activity_at = now(), updated_at = now()
    where connection_id = v_connection.connection_id;
  return jsonb_build_object(
    'userId', v_connection.user_id,
    'alexId', v_connection.alex_id,
    'connectionId', v_connection.connection_id,
    'installationId', p_installation_id,
    'applicationId', v_connection.application_id,
    'policyVersion', v_connection.policy_version,
    'intelligenceModeId', v_mode,
    'permissions', coalesce((
      select jsonb_agg(g.permission order by g.permission)
      from public.malvin_permission_grants g
      where g.connection_id = v_connection.connection_id and g.revoked_at is null
    ), '[]'::jsonb)
  );
end $$;
revoke all on function public.malvin_begin_reasoning_request(text,uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.malvin_begin_reasoning_request(text,uuid,uuid,text,text) to service_role;

create or replace function public.malvin_finish_reasoning_request(
  p_session_sha256 text,
  p_installation_id uuid,
  p_request_id uuid,
  p_status text,
  p_response jsonb default null
) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_request public.malvin_reasoning_requests;
  v_session public.malvin_session_authorizations;
  v_connection public.malvin_app_connections;
begin
  if auth.role() <> 'service_role' then raise exception 'service_role_required' using errcode = '42501'; end if;
  if p_session_sha256 is null or p_session_sha256 !~ '^[a-f0-9]{64}$'
    or p_installation_id is null or p_request_id is null or p_status not in ('completed','failed') then
    raise exception 'invalid_reasoning_completion' using errcode = '22023';
  end if;
  if p_status = 'completed' and (
    p_response is null or jsonb_typeof(p_response) <> 'object'
    or octet_length(p_response::text) > 65536
  ) then raise exception 'invalid_reasoning_response' using errcode = '22023'; end if;
  select * into v_request from public.malvin_reasoning_requests
    where installation_id = p_installation_id and request_id = p_request_id for update;
  if v_request.request_id is null then raise exception 'reasoning_request_not_found' using errcode = 'P0002'; end if;
  if v_request.status <> 'processing' then return v_request.status = p_status; end if;
  if p_status = 'completed' then
    select * into v_session from public.malvin_session_authorizations
      where installation_id = p_installation_id and verifier_sha256 = p_session_sha256
        and status = 'active' and expires_at > now();
    select * into v_connection from public.malvin_app_connections
      where connection_id = v_request.connection_id and status = 'active'
        and installation_status = 'installed' and (expires_at is null or expires_at > now());
    if v_session.session_id is null or v_connection.connection_id is null
      or not exists (select 1 from public.malvin_installations
        where installation_id = p_installation_id and connection_id = v_connection.connection_id and status = 'installed')
      or not exists (select 1 from public.malvin_accounts
        where firebase_uid = v_connection.user_id and account_status = 'active')
      or not exists (select 1 from public.alex_digital_activations
        where user_id = v_connection.user_id and alex_id = v_connection.alex_id and status = 'active') then
      raise exception 'reasoning_authorization_revoked' using errcode = '42501';
    end if;
    if not ('intelligence.cloud' = any(v_session.scope))
      or not exists (select 1 from public.malvin_permission_grants g
        where g.connection_id = v_connection.connection_id
          and g.permission = 'intelligence.cloud' and g.revoked_at is null)
      or (select intelligence_mode_id from public.alex_user_configs where user_id = v_connection.user_id) is distinct from 'spindle_0_3'
      or not exists (select 1 from public.malvin_application_policies p
        where p.application_id = v_connection.application_id
          and p.policy_version = v_connection.policy_version and p.enabled
          and 'spindle_0_3' = any(p.supported_intelligence_modes)) then
      raise exception 'cloud_reasoning_authorization_revoked' using errcode = '42501';
    end if;
  end if;
  update public.malvin_reasoning_requests set status = p_status, completed_at = now(),
    response_json = case when p_status = 'completed' then p_response else null end
    where installation_id = p_installation_id and request_id = p_request_id;
  return true;
end $$;
revoke all on function public.malvin_finish_reasoning_request(text,uuid,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.malvin_finish_reasoning_request(text,uuid,uuid,text,jsonb) to service_role;

create or replace function public.malvin_assert_reasoning_session_live(
  p_session_sha256 text,
  p_installation_id uuid
) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.role() <> 'service_role' then raise exception 'service_role_required' using errcode = '42501'; end if;
  if not exists (
    select 1
    from public.malvin_session_authorizations s
    join public.malvin_installations i on i.installation_id = s.installation_id
    join public.malvin_app_connections c on c.connection_id = s.connection_id
    join public.malvin_accounts a on a.firebase_uid = c.user_id and a.account_status = 'active'
    join public.alex_digital_activations d on d.user_id = c.user_id and d.alex_id = c.alex_id and d.status = 'active'
    where s.installation_id = p_installation_id and s.verifier_sha256 = p_session_sha256
      and s.status = 'active' and s.expires_at > now()
      and i.connection_id = c.connection_id and i.status = 'installed'
      and c.status = 'active' and c.installation_status = 'installed'
      and (c.expires_at is null or c.expires_at > now())
  ) then raise exception 'reasoning_authorization_revoked' using errcode = '42501'; end if;
  return true;
end $$;
revoke all on function public.malvin_assert_reasoning_session_live(text,uuid) from public, anon, authenticated;
grant execute on function public.malvin_assert_reasoning_session_live(text,uuid) to service_role;

create or replace function public.malvin_ensure_reasoning_conversation(
  p_session_sha256 text,
  p_installation_id uuid,
  p_conversation_id uuid
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_session public.malvin_session_authorizations;
  v_installation public.malvin_installations;
  v_connection public.malvin_app_connections;
  v_conversation public.malvin_reasoning_conversations;
  v_history boolean;
begin
  if auth.role() <> 'service_role' then raise exception 'service_role_required' using errcode = '42501'; end if;
  if p_session_sha256 is null or p_session_sha256 !~ '^[a-f0-9]{64}$'
    or p_installation_id is null or p_conversation_id is null then
    raise exception 'invalid_conversation_request' using errcode = '22023';
  end if;
  select * into v_session from public.malvin_session_authorizations
    where installation_id = p_installation_id and verifier_sha256 = p_session_sha256
      and status = 'active' and expires_at > now();
  if v_session.session_id is null then raise exception 'reasoning_session_rejected' using errcode = '42501'; end if;
  perform public.malvin_assert_reasoning_session_live(p_session_sha256,p_installation_id);
  select * into v_installation from public.malvin_installations
    where installation_id = p_installation_id and connection_id = v_session.connection_id and status = 'installed';
  select * into v_connection from public.malvin_app_connections
    where connection_id = v_session.connection_id and status = 'active'
      and installation_status = 'installed' and (expires_at is null or expires_at > now());
  if v_installation.installation_id is null or v_connection.connection_id is null
    or not exists (select 1 from public.malvin_accounts where firebase_uid = v_connection.user_id and account_status = 'active') then
    raise exception 'connection_unavailable' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.malvin_reasoning_requests r
    where r.installation_id = p_installation_id and r.connection_id = v_connection.connection_id
      and r.status = 'processing' and r.created_at > now() - interval '2 minutes'
  ) then raise exception 'reasoning_request_required' using errcode = '42501'; end if;
  if not exists (select 1 from public.malvin_reasoning_conversations where conversation_id = p_conversation_id) then
    if (select count(*) from public.malvin_reasoning_conversations
        where installation_id = p_installation_id and status = 'active') >= 200 then
      raise exception 'conversation_limit_reached' using errcode = '54000';
    end if;
    insert into public.malvin_reasoning_conversations (
      conversation_id,user_id,alex_id,connection_id,installation_id,application_id
    ) values (
      p_conversation_id,v_connection.user_id,v_connection.alex_id,v_connection.connection_id,
      p_installation_id,v_connection.application_id
    );
  end if;
  select * into v_conversation from public.malvin_reasoning_conversations
    where conversation_id = p_conversation_id for update;
  if v_conversation.status <> 'active' or v_conversation.installation_id <> p_installation_id
    or v_conversation.connection_id <> v_connection.connection_id
    or v_conversation.user_id <> v_connection.user_id or v_conversation.alex_id <> v_connection.alex_id
    or v_conversation.application_id <> v_connection.application_id then
    raise exception 'conversation_scope_mismatch' using errcode = '42501';
  end if;
  select exists (
    select 1 from public.malvin_permission_grants g
    where g.connection_id = v_connection.connection_id
      and g.permission = 'conversation.history' and g.revoked_at is null
      and 'conversation.history' = any(v_session.scope)
  ) into v_history;
  update public.malvin_reasoning_conversations set last_activity_at = now()
    where conversation_id = p_conversation_id;
  return jsonb_build_object('conversationId', p_conversation_id, 'historyEnabled', v_history);
end $$;
revoke all on function public.malvin_ensure_reasoning_conversation(text,uuid,uuid) from public, anon, authenticated;
grant execute on function public.malvin_ensure_reasoning_conversation(text,uuid,uuid) to service_role;

create or replace function public.malvin_read_reasoning_history(
  p_session_sha256 text,
  p_installation_id uuid,
  p_conversation_id uuid
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_session public.malvin_session_authorizations; v_conversation public.malvin_reasoning_conversations;
begin
  if auth.role() <> 'service_role' then raise exception 'service_role_required' using errcode = '42501'; end if;
  select * into v_session from public.malvin_session_authorizations
    where installation_id = p_installation_id and verifier_sha256 = p_session_sha256
      and status = 'active' and expires_at > now();
  if v_session.session_id is null then raise exception 'reasoning_session_rejected' using errcode = '42501'; end if;
  perform public.malvin_assert_reasoning_session_live(p_session_sha256,p_installation_id);
  select * into v_conversation from public.malvin_reasoning_conversations
    where conversation_id = p_conversation_id and installation_id = p_installation_id
      and connection_id = v_session.connection_id and status = 'active';
  if v_conversation.conversation_id is null then raise exception 'conversation_scope_mismatch' using errcode = '42501'; end if;
  if not exists (
    select 1 from public.malvin_permission_grants g
    where g.connection_id = v_session.connection_id
      and g.permission = 'conversation.history' and g.revoked_at is null
      and 'conversation.history' = any(v_session.scope)
  ) then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('role',q.role,'text',q.content) order by q.created_at, q.message_id)
    from (
      select m.role,m.content,m.created_at,m.message_id
      from public.malvin_reasoning_messages m
      where m.conversation_id = p_conversation_id and m.installation_id = p_installation_id
      order by m.created_at desc,m.message_id desc limit 12
    ) q
  ), '[]'::jsonb);
end $$;
revoke all on function public.malvin_read_reasoning_history(text,uuid,uuid) from public, anon, authenticated;
grant execute on function public.malvin_read_reasoning_history(text,uuid,uuid) to service_role;

create or replace function public.malvin_save_reasoning_turn(
  p_session_sha256 text,
  p_installation_id uuid,
  p_conversation_id uuid,
  p_user_text text,
  p_assistant_text text
) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare v_session public.malvin_session_authorizations; v_conversation public.malvin_reasoning_conversations;
begin
  if auth.role() <> 'service_role' then raise exception 'service_role_required' using errcode = '42501'; end if;
  if p_user_text is null or char_length(p_user_text) not between 1 and 12000
    or p_assistant_text is null or char_length(p_assistant_text) not between 1 and 6000 then
    raise exception 'invalid_conversation_turn' using errcode = '22023';
  end if;
  select * into v_session from public.malvin_session_authorizations
    where installation_id = p_installation_id and verifier_sha256 = p_session_sha256
      and status = 'active' and expires_at > now() for update;
  if v_session.session_id is null then raise exception 'reasoning_session_rejected' using errcode = '42501'; end if;
  perform public.malvin_assert_reasoning_session_live(p_session_sha256,p_installation_id);
  select * into v_conversation from public.malvin_reasoning_conversations
    where conversation_id = p_conversation_id and installation_id = p_installation_id
      and connection_id = v_session.connection_id and status = 'active' for update;
  if v_conversation.conversation_id is null then raise exception 'conversation_scope_mismatch' using errcode = '42501'; end if;
  if not exists (
    select 1 from public.malvin_permission_grants g
    where g.connection_id = v_session.connection_id
      and g.permission = 'conversation.history' and g.revoked_at is null
      and 'conversation.history' = any(v_session.scope)
  ) then raise exception 'conversation_history_consent_required' using errcode = '42501'; end if;
  delete from public.malvin_reasoning_messages
    where conversation_id = p_conversation_id and created_at < now() - interval '30 days';
  insert into public.malvin_reasoning_messages (conversation_id,installation_id,role,content)
    values (p_conversation_id,p_installation_id,'user',p_user_text),
           (p_conversation_id,p_installation_id,'assistant',p_assistant_text);
  delete from public.malvin_reasoning_messages
    where message_id in (
      select message_id from public.malvin_reasoning_messages
      where conversation_id = p_conversation_id
      order by created_at desc,message_id desc offset 200
    );
  update public.malvin_reasoning_conversations set last_activity_at = now()
    where conversation_id = p_conversation_id;
  return true;
end $$;
revoke all on function public.malvin_save_reasoning_turn(text,uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.malvin_save_reasoning_turn(text,uuid,uuid,text,text) to service_role;

create or replace function public.malvin_delete_reasoning_conversation(
  p_session_sha256 text,
  p_installation_id uuid,
  p_conversation_id uuid
) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare v_session public.malvin_session_authorizations; v_conversation public.malvin_reasoning_conversations;
begin
  if auth.role() <> 'service_role' then raise exception 'service_role_required' using errcode = '42501'; end if;
  select * into v_session from public.malvin_session_authorizations
    where installation_id = p_installation_id and verifier_sha256 = p_session_sha256
      and status = 'active' and expires_at > now() for update;
  if v_session.session_id is null then raise exception 'reasoning_session_rejected' using errcode = '42501'; end if;
  perform public.malvin_assert_reasoning_session_live(p_session_sha256,p_installation_id);
  select * into v_conversation from public.malvin_reasoning_conversations
    where conversation_id = p_conversation_id and installation_id = p_installation_id
      and connection_id = v_session.connection_id and status = 'active' for update;
  if v_conversation.conversation_id is null then raise exception 'conversation_scope_mismatch' using errcode = '42501'; end if;
  delete from public.malvin_reasoning_messages where conversation_id = p_conversation_id;
  delete from public.malvin_reasoning_actions where conversation_id = p_conversation_id;
  update public.malvin_reasoning_conversations
    set status = 'deleted', deleted_at = now(), last_activity_at = now()
    where conversation_id = p_conversation_id;
  return true;
end $$;
revoke all on function public.malvin_delete_reasoning_conversation(text,uuid,uuid) from public, anon, authenticated;
grant execute on function public.malvin_delete_reasoning_conversation(text,uuid,uuid) to service_role;

create or replace function public.malvin_create_reasoning_actions(
  p_session_sha256 text,
  p_installation_id uuid,
  p_request_id uuid,
  p_conversation_id uuid,
  p_actions jsonb
) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_session public.malvin_session_authorizations;
  v_connection public.malvin_app_connections;
  v_policy public.malvin_application_policies;
  v_request public.malvin_reasoning_requests;
  v_item jsonb;
  v_capability jsonb;
  v_action_id uuid;
  v_permission text;
  v_confirmed boolean;
  v_expected_confirmation boolean;
  v_status text;
begin
  if auth.role() <> 'service_role' then raise exception 'service_role_required' using errcode = '42501'; end if;
  if p_session_sha256 is null or p_session_sha256 !~ '^[a-f0-9]{64}$'
    or p_installation_id is null or p_request_id is null or p_conversation_id is null
    or jsonb_typeof(p_actions) <> 'array' or jsonb_array_length(p_actions) > 4 then
    raise exception 'invalid_reasoning_actions' using errcode = '22023';
  end if;
  select * into v_session from public.malvin_session_authorizations
    where installation_id = p_installation_id and verifier_sha256 = p_session_sha256
      and status = 'active' and expires_at > now() for update;
  if v_session.session_id is null then raise exception 'reasoning_session_rejected' using errcode = '42501'; end if;
  select * into v_connection from public.malvin_app_connections
    where connection_id = v_session.connection_id and status = 'active'
      and installation_status = 'installed' and (expires_at is null or expires_at > now()) for update;
  if v_connection.connection_id is null
    or not exists (select 1 from public.malvin_installations
      where installation_id = p_installation_id and connection_id = v_connection.connection_id and status = 'installed')
    or not exists (select 1 from public.malvin_accounts
      where firebase_uid = v_connection.user_id and account_status = 'active')
    or not exists (select 1 from public.alex_digital_activations
      where user_id = v_connection.user_id and alex_id = v_connection.alex_id and status = 'active') then
    raise exception 'connection_unavailable' using errcode = '42501';
  end if;
  select * into v_request from public.malvin_reasoning_requests
    where installation_id = p_installation_id and request_id = p_request_id
      and connection_id = v_connection.connection_id and status = 'processing' for update;
  if v_request.request_id is null then raise exception 'reasoning_request_unavailable' using errcode = '42501'; end if;
  if not exists (select 1 from public.malvin_reasoning_conversations
    where conversation_id = p_conversation_id and installation_id = p_installation_id
      and connection_id = v_connection.connection_id and status = 'active') then
    raise exception 'conversation_scope_mismatch' using errcode = '42501';
  end if;
  select * into v_policy from public.malvin_application_policies
    where application_id = v_connection.application_id
      and policy_version = v_connection.policy_version and enabled;
  if v_policy.application_id is null then raise exception 'application_policy_unavailable' using errcode = '42501'; end if;
  for v_item in select value from jsonb_array_elements(p_actions) loop
    if jsonb_typeof(v_item) <> 'object'
      or v_item ->> 'actionId' !~ '^[0-9a-f-]{36}$'
      or jsonb_typeof(v_item -> 'parameters') <> 'object'
      or jsonb_typeof(v_item -> 'confirmationRequired') <> 'boolean'
      or v_item ->> 'status' not in ('proposed','awaiting_confirmation')
      or (v_item ->> 'expiresAt')::timestamptz <= now()
      or (v_item ->> 'expiresAt')::timestamptz > now() + interval '3 minutes' then
      raise exception 'invalid_reasoning_action' using errcode = '22023';
    end if;
    v_action_id := (v_item ->> 'actionId')::uuid;
    v_permission := v_item ->> 'requiredPermission';
    select capability into v_capability
      from jsonb_array_elements(v_policy.approved_capabilities) capability
      where capability ->> 'id' = v_item ->> 'capability'
        and capability ->> 'operational' = 'true'
        and capability ->> 'requiredPermission' = v_permission;
    if v_capability is null or v_permission is null
      or not (v_permission = any(v_session.scope))
      or not exists (select 1 from public.malvin_permission_grants g
        where g.connection_id = v_connection.connection_id
          and g.permission = v_permission and g.revoked_at is null) then
      raise exception 'action_permission_denied' using errcode = '42501';
    end if;
    v_expected_confirmation := coalesce((v_capability ->> 'requiresConfirmation')::boolean, false)
      or coalesce(v_policy.integration_policy_document -> 'requiredConfirmations' ? (v_item ->> 'capability'), false);
    v_confirmed := (v_item ->> 'confirmationRequired')::boolean;
    if v_confirmed <> v_expected_confirmation then
      raise exception 'action_confirmation_policy_mismatch' using errcode = '42501';
    end if;
    v_status := case when v_confirmed then 'awaiting_confirmation' else 'proposed' end;
    if v_item ->> 'status' <> v_status then
      raise exception 'action_status_policy_mismatch' using errcode = '22023';
    end if;
    insert into public.malvin_reasoning_actions (
      action_id,request_id,conversation_id,user_id,alex_id,connection_id,installation_id,
      application_id,capability_id,required_permission,parameters,confirmation_required,status,expires_at
    ) values (
      v_action_id,p_request_id,p_conversation_id,v_connection.user_id,v_connection.alex_id,
      v_connection.connection_id,p_installation_id,v_connection.application_id,
      v_item ->> 'capability',v_permission,v_item -> 'parameters',v_confirmed,v_status,
      (v_item ->> 'expiresAt')::timestamptz
    );
  end loop;
  return true;
end $$;
revoke all on function public.malvin_create_reasoning_actions(text,uuid,uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.malvin_create_reasoning_actions(text,uuid,uuid,uuid,jsonb) to service_role;

create or replace function public.malvin_transition_reasoning_action(
  p_session_sha256 text,
  p_installation_id uuid,
  p_action_id uuid,
  p_operation text,
  p_confirmed boolean default null,
  p_result jsonb default null,
  p_result_sha256 text default null,
  p_error_code text default null
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_session public.malvin_session_authorizations;
  v_connection public.malvin_app_connections;
  v_action public.malvin_reasoning_actions;
  v_policy public.malvin_application_policies;
  v_capability jsonb;
  v_next_status text;
begin
  if auth.role() <> 'service_role' then raise exception 'service_role_required' using errcode = '42501'; end if;
  if p_session_sha256 is null or p_session_sha256 !~ '^[a-f0-9]{64}$'
    or p_installation_id is null or p_action_id is null
    or p_operation not in ('confirm','start','result','cancel') then
    raise exception 'invalid_action_transition' using errcode = '22023';
  end if;
  select * into v_session from public.malvin_session_authorizations
    where installation_id = p_installation_id and verifier_sha256 = p_session_sha256
      and status = 'active' and expires_at > now() for update;
  if v_session.session_id is null then raise exception 'reasoning_session_rejected' using errcode = '42501'; end if;
  select * into v_connection from public.malvin_app_connections
    where connection_id = v_session.connection_id and status = 'active'
      and installation_status = 'installed' and (expires_at is null or expires_at > now());
  if v_connection.connection_id is null
    or not exists (select 1 from public.malvin_installations
      where installation_id = p_installation_id and connection_id = v_connection.connection_id and status = 'installed')
    or not exists (select 1 from public.malvin_accounts
      where firebase_uid = v_connection.user_id and account_status = 'active')
    or not exists (select 1 from public.alex_digital_activations
      where user_id = v_connection.user_id and alex_id = v_connection.alex_id and status = 'active') then
    raise exception 'connection_unavailable' using errcode = '42501';
  end if;
  select * into v_action from public.malvin_reasoning_actions
    where action_id = p_action_id and installation_id = p_installation_id
      and connection_id = v_connection.connection_id for update;
  if v_action.action_id is null then raise exception 'action_not_found' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.malvin_reasoning_requests
    where installation_id = p_installation_id and request_id = v_action.request_id and status = 'completed') then
    raise exception 'reasoning_request_not_completed' using errcode = '42501';
  end if;
  if v_action.expires_at <= now() and v_action.status not in ('completed','failed','cancelled','expired') then
    update public.malvin_reasoning_actions set status = 'expired', updated_at = now()
      where action_id = p_action_id;
    return jsonb_build_object('actionId',p_action_id,'status','expired','idempotent',false);
  end if;
  select * into v_policy from public.malvin_application_policies
    where application_id = v_action.application_id and policy_version = v_connection.policy_version and enabled;
  if v_policy.application_id is null then raise exception 'application_policy_unavailable' using errcode = '42501'; end if;
  select capability into v_capability
    from jsonb_array_elements(v_policy.approved_capabilities) capability
    where capability ->> 'id' = v_action.capability_id and capability ->> 'operational' = 'true'
      and capability ->> 'requiredPermission' = v_action.required_permission;
  if v_capability is null
    or not (v_action.required_permission = any(v_session.scope))
    or not exists (select 1 from public.malvin_permission_grants g
      where g.connection_id = v_connection.connection_id
        and g.permission = v_action.required_permission and g.revoked_at is null) then
    raise exception 'action_permission_revoked' using errcode = '42501';
  end if;
  if p_operation = 'confirm' then
    if p_confirmed is null then raise exception 'action_confirmation_required' using errcode = '22023'; end if;
    if v_action.status not in ('proposed','awaiting_confirmation') then raise exception 'action_transition_conflict' using errcode = '23505'; end if;
    if p_confirmed is true then v_next_status := 'authorized'; else v_next_status := 'cancelled'; end if;
    update public.malvin_reasoning_actions set status = v_next_status, updated_at = now()
      where action_id = p_action_id;
  elsif p_operation = 'start' then
    if v_action.confirmation_required or v_action.status not in ('proposed','authorized') then
      raise exception 'action_confirmation_required' using errcode = '42501';
    end if;
    update public.malvin_reasoning_actions set status = 'executing', updated_at = now()
      where action_id = p_action_id;
    v_next_status := 'executing';
  elsif p_operation = 'cancel' then
    if v_action.status not in ('proposed','awaiting_confirmation','authorized') then
      raise exception 'action_transition_conflict' using errcode = '23505';
    end if;
    update public.malvin_reasoning_actions set status = 'cancelled', updated_at = now()
      where action_id = p_action_id;
    v_next_status := 'cancelled';
  else
    if p_result is null or jsonb_typeof(p_result) not in ('object','array','string','number','boolean','null')
      or octet_length(p_result::text) > 8192
      or p_result_sha256 is null or p_result_sha256 !~ '^[a-f0-9]{64}$'
      or p_error_code is not null and p_error_code !~ '^[A-Z0-9_.-]{1,80}$' then
      raise exception 'invalid_action_result' using errcode = '22023';
    end if;
    if v_action.status in ('completed','failed','cancelled') then
      if v_action.result_sha256 = p_result_sha256 then
        return jsonb_build_object('actionId',p_action_id,'status',v_action.status,'idempotent',true);
      end if;
      raise exception 'action_result_conflict' using errcode = '23505';
    end if;
    if v_action.status <> 'executing' then raise exception 'action_transition_conflict' using errcode = '23505'; end if;
    if p_confirmed is null or p_confirmed not in (true,false) then raise exception 'invalid_action_result' using errcode = '22023'; end if;
    v_next_status := case when p_confirmed then 'completed' when p_error_code = 'CANCELLED' then 'cancelled' else 'failed' end;
    update public.malvin_reasoning_actions set
      status = v_next_status, result = p_result, result_sha256 = p_result_sha256,
      error_code = p_error_code, updated_at = now()
      where action_id = p_action_id;
  end if;
  return jsonb_build_object('actionId',p_action_id,'status',v_next_status,'idempotent',false);
end $$;
revoke all on function public.malvin_transition_reasoning_action(text,uuid,uuid,text,boolean,jsonb,text,text) from public, anon, authenticated;
grant execute on function public.malvin_transition_reasoning_action(text,uuid,uuid,text,boolean,jsonb,text,text) to service_role;

create or replace function public.alex_reserve_connect_cloud_vins(
  p_session_sha256 text,
  p_installation_id uuid,
  p_connection_id uuid,
  p_request_id uuid,
  p_estimated_vins integer,
  p_policy_version integer,
  p_model_id text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_period date := date_trunc('month', timezone('utc', statement_timestamp()))::date;
  v_session public.malvin_session_authorizations;
  v_installation public.malvin_installations;
  v_connection public.malvin_app_connections;
  v_policy public.malvin_application_policies;
  v_request public.malvin_reasoning_requests;
  v_user_id text;
  v_mode text;
  v_allowance bigint;
  v_used bigint;
  v_reserved bigint;
  v_rows integer;
begin
  if auth.role() <> 'service_role' then raise exception 'service_role_required' using errcode = '42501'; end if;
  if p_session_sha256 is null or p_session_sha256 !~ '^[a-f0-9]{64}$'
    or p_installation_id is null or p_connection_id is null
    or p_request_id is null or p_estimated_vins < 1 or p_estimated_vins > 60000
    or p_policy_version is null or p_policy_version < 1
    or p_model_id is null or char_length(p_model_id) not between 1 and 128 then
    raise exception 'invalid_reservation' using errcode = '22023';
  end if;
  select * into v_session from public.malvin_session_authorizations
    where installation_id = p_installation_id and connection_id = p_connection_id
      and verifier_sha256 = p_session_sha256 and status = 'active' and expires_at > now() for update;
  select * into v_installation from public.malvin_installations
    where installation_id = p_installation_id and connection_id = p_connection_id and status = 'installed';
  select * into v_connection from public.malvin_app_connections
    where connection_id = p_connection_id and status = 'active'
      and installation_status = 'installed' and (expires_at is null or expires_at > now()) for update;
  if v_session.session_id is null or v_installation.installation_id is null
    or v_connection.connection_id is null
    or not exists (select 1 from public.malvin_accounts
      where firebase_uid = v_connection.user_id and account_status = 'active')
    or not exists (select 1 from public.alex_digital_activations
      where user_id = v_connection.user_id and alex_id = v_connection.alex_id and status = 'active')
    or not ('intelligence.cloud' = any(v_session.scope))
    or not exists (select 1 from public.malvin_permission_grants g
      where g.connection_id = p_connection_id and g.permission = 'intelligence.cloud' and g.revoked_at is null) then
    raise exception 'cloud_reasoning_authorization_revoked' using errcode = '42501';
  end if;
  select * into v_request from public.malvin_reasoning_requests
    where installation_id = p_installation_id and connection_id = p_connection_id
      and request_id = p_request_id and status = 'processing' for update;
  if v_request.request_id is null then raise exception 'reasoning_request_unavailable' using errcode = '42501'; end if;
  select * into v_policy from public.malvin_application_policies
    where application_id = v_connection.application_id
      and policy_version = v_connection.policy_version and enabled;
  if v_policy.application_id is null or not ('spindle_0_3' = any(v_policy.supported_intelligence_modes)) then
    raise exception 'cloud_mode_not_supported' using errcode = '42501';
  end if;
  v_user_id := v_connection.user_id;
  select intelligence_mode_id into v_mode from public.alex_user_configs where user_id = v_user_id;
  if v_mode is distinct from 'spindle_0_3' then raise exception 'connected_mode_required' using errcode = '42501'; end if;
  select monthly_cloud_allowance into v_allowance from public.alex_intelligence_modes
    where mode_id = 'spindle_0_3' and enabled;
  if v_allowance is null or v_allowance < 1 then raise exception 'cloud_allowance_unavailable' using errcode = 'P0002'; end if;
  insert into public.alex_monthly_cloud_usage (user_id,period_start,allowance_vins)
    values (v_user_id,v_period,v_allowance) on conflict (user_id,period_start) do nothing;
  select allowance_vins,used_vins,reserved_vins into v_allowance,v_used,v_reserved
    from public.alex_monthly_cloud_usage where user_id = v_user_id and period_start = v_period for update;
  insert into public.alex_cloud_reservations (request_id,user_id,period_start,reserved_vins,status)
    values (p_request_id,v_user_id,v_period,p_estimated_vins,'reserved') on conflict (request_id) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    if not exists (select 1 from public.alex_cloud_reservations where request_id = p_request_id and user_id = v_user_id) then
      raise exception 'cloud_request_id_conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('ok',false,'duplicate',true,'code','IDEMPOTENT_REPLAY');
  end if;
  if v_used + v_reserved + p_estimated_vins > v_allowance then
    update public.alex_cloud_reservations set status = 'rejected',
      error_code = 'cloud_allowance_exhausted', completed_at = now()
      where request_id = p_request_id and user_id = v_user_id;
    return jsonb_build_object('ok',false,'code','CLOUD_ALLOWANCE_EXHAUSTED',
      'allowance',v_allowance,'used',v_used,'remaining',greatest(0,v_allowance-v_used-v_reserved));
  end if;
  update public.alex_monthly_cloud_usage set reserved_vins = reserved_vins + p_estimated_vins, updated_at = now()
    where user_id = v_user_id and period_start = v_period;
  update public.malvin_reasoning_requests set
    cloud_reserved_vins = p_estimated_vins,
    cloud_policy_version = p_policy_version,
    cloud_model_id = p_model_id
    where installation_id = p_installation_id and request_id = p_request_id;
  return jsonb_build_object('ok',true,'periodStart',v_period,'reservedVins',p_estimated_vins,
    'remaining',greatest(0,v_allowance-v_used-v_reserved-p_estimated_vins));
end $$;
revoke all on function public.alex_reserve_connect_cloud_vins(text,uuid,uuid,uuid,integer,integer,text) from public, anon, authenticated;
grant execute on function public.alex_reserve_connect_cloud_vins(text,uuid,uuid,uuid,integer,integer,text) to service_role;

create or replace function public.malvin_assert_cloud_reasoning_live(
  p_session_sha256 text,
  p_installation_id uuid,
  p_connection_id uuid,
  p_request_id uuid
) returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_session public.malvin_session_authorizations;
  v_connection public.malvin_app_connections;
  v_policy public.malvin_application_policies;
  v_mode text;
begin
  if auth.role() <> 'service_role' then raise exception 'service_role_required' using errcode = '42501'; end if;
  perform public.malvin_assert_reasoning_session_live(p_session_sha256,p_installation_id);
  select * into v_session from public.malvin_session_authorizations
    where installation_id = p_installation_id and connection_id = p_connection_id
      and verifier_sha256 = p_session_sha256 and status = 'active' and expires_at > now();
  select * into v_connection from public.malvin_app_connections
    where connection_id = p_connection_id and status = 'active' and installation_status = 'installed'
      and (expires_at is null or expires_at > now());
  if not exists (select 1 from public.malvin_reasoning_requests
    where installation_id = p_installation_id and connection_id = p_connection_id
      and request_id = p_request_id and status = 'processing') then
    raise exception 'reasoning_request_unavailable' using errcode = '42501';
  end if;
  if v_session.session_id is null or v_connection.connection_id is null
    or not ('intelligence.cloud' = any(v_session.scope))
    or not exists (select 1 from public.malvin_permission_grants g
      where g.connection_id = p_connection_id and g.permission = 'intelligence.cloud' and g.revoked_at is null) then
    raise exception 'cloud_reasoning_authorization_revoked' using errcode = '42501';
  end if;
  select * into v_policy from public.malvin_application_policies
    where application_id = v_connection.application_id
      and policy_version = v_connection.policy_version and enabled;
  select intelligence_mode_id into v_mode from public.alex_user_configs where user_id = v_connection.user_id;
  if v_policy.application_id is null or not ('spindle_0_3' = any(v_policy.supported_intelligence_modes))
    or v_mode is distinct from 'spindle_0_3' then
    raise exception 'cloud_mode_not_supported' using errcode = '42501';
  end if;
  return true;
end $$;
revoke all on function public.malvin_assert_cloud_reasoning_live(text,uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.malvin_assert_cloud_reasoning_live(text,uuid,uuid,uuid) to service_role;

create or replace function public.malvin_purge_stale_reasoning_requests()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_request record;
  v_reservation public.alex_cloud_reservations;
  v_deleted integer := 0;
begin
  for v_request in
    select r.installation_id,r.request_id,r.connection_id,r.cloud_reserved_vins,
      r.cloud_policy_version,r.cloud_model_id,c.user_id
    from public.malvin_reasoning_requests r
    join public.malvin_app_connections c on c.connection_id = r.connection_id
    where r.status = 'processing' and r.created_at < now() - interval '5 minutes'
    order by r.created_at
    for update of r skip locked
  loop
    if v_request.cloud_reserved_vins is not null then
      select * into v_reservation from public.alex_cloud_reservations
        where request_id = v_request.request_id and user_id = v_request.user_id for update;
      if v_reservation.request_id is not null and v_reservation.status = 'reserved' then
        update public.alex_monthly_cloud_usage
          set reserved_vins = greatest(0,reserved_vins - v_reservation.reserved_vins),
              used_vins = used_vins + v_reservation.reserved_vins,
              updated_at = now()
          where user_id = v_reservation.user_id and period_start = v_reservation.period_start;
        update public.alex_cloud_reservations
          set actual_vins = reserved_vins, status = 'settled', completed_at = now(),
              error_code = 'reasoning_timeout_settled'
          where request_id = v_reservation.request_id;
        insert into public.alex_cloud_vin_ledger (
          request_id,user_id,period_start,cloud_vins,policy_version,model_id,
          provider_input_tokens,provider_output_tokens,provider_cost_usd,cost_status
        ) values (
          v_request.request_id,v_reservation.user_id,v_reservation.period_start,
          v_reservation.reserved_vins,v_request.cloud_policy_version,v_request.cloud_model_id,
          0,0,null,'unavailable'
        ) on conflict (request_id) do nothing;
      end if;
    end if;
    update public.malvin_reasoning_requests
      set status = 'failed', completed_at = now(), response_json = null
      where installation_id = v_request.installation_id and request_id = v_request.request_id;
    v_deleted := v_deleted + 1;
  end loop;
  update public.malvin_reasoning_requests set response_json = null
    where status = 'completed' and completed_at < now() - interval '24 hours'
      and response_json is not null;
  delete from public.malvin_reasoning_actions
    where created_at < now() - interval '30 days';
  return v_deleted;
end $$;
revoke all on function public.malvin_purge_stale_reasoning_requests() from public, anon, authenticated;
grant execute on function public.malvin_purge_stale_reasoning_requests() to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute 'select cron.unschedule(jobid) from cron.job where jobname = ''malvin-reasoning-stale-requests''';
    execute 'select cron.schedule(''malvin-reasoning-stale-requests'',''*/5 * * * *'',''select public.malvin_purge_stale_reasoning_requests();'')';
  end if;
end $$;
