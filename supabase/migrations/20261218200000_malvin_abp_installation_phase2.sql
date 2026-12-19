-- Phase 2 ABP package publication and retryable installation delivery.
-- Package documents are data-only canonical JSON; no archive or executable
-- content is accepted by the package contract.

alter table public.malvin_installations
  drop constraint if exists malvin_installations_status_check;
alter table public.malvin_installations
  add constraint malvin_installations_status_check
  check (status in ('pending','downloading','validating','staged','installed','update_available','updating','failed','suspended','revoked'));

alter table public.malvin_app_connections
  add column if not exists last_installed_package_version text,
  add column if not exists last_installed_at timestamptz;
alter table public.malvin_installations
  add column if not exists client_public_key text
    check (client_public_key is null or client_public_key ~ '^[A-Za-z0-9_-]{43}$');

create table if not exists public.malvin_abp_signing_keys (
  key_id text primary key check (key_id ~ '^[A-Za-z0-9._-]{8,128}$'),
  public_key text not null check (public_key ~ '^[A-Za-z0-9_-]{43}$'),
  status text not null check (status in ('active','retired','revoked')),
  not_before timestamptz not null default now(),
  not_after timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.malvin_abp_packages (
  package_id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references public.malvin_app_connections(connection_id) on delete cascade,
  application_id text not null references public.malvin_registered_apps(application_id),
  policy_version text not null,
  package_version text not null check (package_version ~ '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'),
  configuration_version integer not null check (configuration_version > 0),
  package_sha256 text not null check (package_sha256 ~ '^[a-f0-9]{64}$'),
  package_json jsonb not null check (jsonb_typeof(package_json) = 'object'),
  generation_status text not null check (generation_status in ('ready','superseded','revoked')),
  generated_at timestamptz not null default now(),
  unique(connection_id, package_sha256)
);
create index if not exists malvin_abp_packages_current_idx
  on public.malvin_abp_packages(connection_id, generated_at desc)
  where generation_status = 'ready';

create table if not exists public.malvin_installation_deliveries (
  delivery_id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references public.malvin_app_connections(connection_id) on delete cascade,
  installation_id uuid not null references public.malvin_installations(installation_id) on delete cascade,
  package_id uuid references public.malvin_abp_packages(package_id),
  request_id uuid not null,
  application_id text not null references public.malvin_registered_apps(application_id),
  activation_credential_id uuid references public.malvin_activation_credentials(credential_id),
  client_identifier text not null check (char_length(client_identifier) between 8 and 160),
  token_sha256 text not null check (token_sha256 ~ '^[a-f0-9]{64}$'),
  package_sha256 text check (package_sha256 is null or package_sha256 ~ '^[a-f0-9]{64}$'),
  is_update boolean not null default false,
  previous_runtime_version text,
  status text not null check (status in ('pending','staged','acknowledged','failed','expired','revoked')),
  download_count integer not null default 0 check (download_count between 0 and 5),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  staged_at timestamptz,
  acknowledged_at timestamptz,
  unique(connection_id, request_id)
);
create index if not exists malvin_installation_deliveries_lookup_idx
  on public.malvin_installation_deliveries(connection_id, token_sha256, status);

alter table public.malvin_abp_signing_keys enable row level security;
alter table public.malvin_abp_packages enable row level security;
alter table public.malvin_installation_deliveries enable row level security;
revoke all on public.malvin_abp_signing_keys, public.malvin_abp_packages,
  public.malvin_installation_deliveries from anon, authenticated;

drop policy if exists malvin_abp_signing_keys_public_read on public.malvin_abp_signing_keys;
create policy malvin_abp_signing_keys_public_read on public.malvin_abp_signing_keys
  for select to anon, authenticated using (status in ('active','retired'));
grant select on public.malvin_abp_signing_keys to anon, authenticated;

create or replace function public.malvin_begin_abp_delivery(
  p_reference_id text,
  p_application_id text,
  p_origin text,
  p_runtime_version text,
  p_client_identifier text,
  p_client_public_key text,
  p_request_id uuid,
  p_credential_sha256 text,
  p_token_sha256 text,
  p_expires_at timestamptz
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_connection public.malvin_app_connections;
  v_app public.malvin_registered_apps;
  v_credential public.malvin_activation_credentials;
  v_delivery public.malvin_installation_deliveries;
  v_installation uuid;
begin
  if auth.role() <> 'service_role' then raise exception 'service_role_required' using errcode = '42501'; end if;
  if p_reference_id is null or p_reference_id !~ '^[a-f0-9]{32}$' or p_request_id is null
    or p_credential_sha256 is null or p_credential_sha256 !~ '^[a-f0-9]{64}$'
    or p_token_sha256 is null or p_token_sha256 !~ '^[a-f0-9]{64}$'
    or p_expires_at is null or p_expires_at <= now() or p_expires_at > now() + interval '15 minutes'
    or p_client_identifier is null or char_length(p_client_identifier) not between 8 and 160
    or p_client_public_key is null or p_client_public_key !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'invalid_delivery_request' using errcode = '22023';
  end if;
  select * into v_connection from public.malvin_app_connections
    where reference_id = p_reference_id for update;
  if v_connection.connection_id is null
    or v_connection.application_id <> p_application_id
    or v_connection.status not in ('pending_activation','active')
    or (v_connection.expires_at is not null and v_connection.expires_at <= now()) then
    raise exception 'connection_unavailable' using errcode = '42501';
  end if;
  select * into v_app from public.malvin_registered_apps
    where application_id = p_application_id and enabled;
  if v_app.application_id is null or p_origin is null
    or not coalesce(p_origin = any(v_app.approved_origins),false)
    or p_runtime_version is null or not coalesce(p_runtime_version = any(v_app.supported_runtime_versions),false) then
    raise exception 'application_binding_rejected' using errcode = '42501';
  end if;

  select * into v_credential from public.malvin_activation_credentials
    where connection_id = v_connection.connection_id
      and verifier_sha256 = p_credential_sha256
      and status in ('active','used')
      and expires_at > now()
    for update;
  if v_credential.credential_id is null then raise exception 'activation_credential_rejected' using errcode = '42501'; end if;

  select * into v_delivery from public.malvin_installation_deliveries
    where connection_id = v_connection.connection_id and request_id = p_request_id for update;
  if v_delivery.delivery_id is not null then
    if v_delivery.activation_credential_id = v_credential.credential_id
      and v_delivery.token_sha256 = p_token_sha256
      and v_delivery.application_id = p_application_id
      and v_delivery.status in ('pending','staged')
      and v_delivery.expires_at > now() then
      return jsonb_build_object(
        'deliveryId',v_delivery.delivery_id,'installationId',v_delivery.installation_id,
        'connectionId',v_connection.connection_id,'userId',v_connection.user_id,
        'alexId',v_connection.alex_id,'applicationId',v_connection.application_id,
        'policyVersion',v_connection.policy_version,'status',v_delivery.status,
        'deliveryExpiresAt',v_delivery.expires_at,'reused',true
      );
    end if;
    raise exception 'activation_replay_rejected' using errcode = '42501';
  end if;
  if v_credential.status <> 'active' then raise exception 'activation_credential_rejected' using errcode = '42501'; end if;

  insert into public.malvin_installations (
    connection_id,installation_public_id,runtime_version,client_identifier,client_public_key,status,activated_at
  ) values (
    v_connection.connection_id,
    translate(encode(gen_random_bytes(24),'base64'),'+/=','-_'),
    p_runtime_version,p_client_identifier,p_client_public_key,'downloading',now()
  ) returning installation_id into v_installation;

  insert into public.malvin_installation_deliveries (
    connection_id,installation_id,request_id,application_id,activation_credential_id,client_identifier,
    token_sha256,status,expires_at
  ) values (
    v_connection.connection_id,v_installation,p_request_id,p_application_id,v_credential.credential_id,
    p_client_identifier,p_token_sha256,'pending',p_expires_at
  ) returning * into v_delivery;

  update public.malvin_activation_credentials set status = 'used', rotated_at = now()
    where credential_id = v_credential.credential_id;
  insert into public.malvin_connection_events (connection_id,user_id,event_type,event_data)
    values (v_connection.connection_id,v_connection.user_id,'abp_delivery_started',
      jsonb_build_object('applicationId',p_application_id,'requestId',p_request_id));
  return jsonb_build_object(
    'deliveryId',v_delivery.delivery_id,'installationId',v_installation,
    'connectionId',v_connection.connection_id,'userId',v_connection.user_id,
    'alexId',v_connection.alex_id,'applicationId',v_connection.application_id,
    'policyVersion',v_connection.policy_version,'status','pending',
    'deliveryExpiresAt',v_delivery.expires_at,'reused',false
  );
end $$;
revoke all on function public.malvin_begin_abp_delivery(text,text,text,text,text,text,uuid,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.malvin_begin_abp_delivery(text,text,text,text,text,text,uuid,text,text,timestamptz) to service_role;

create or replace function public.malvin_begin_abp_update(
  p_reference_id text,
  p_application_id text,
  p_origin text,
  p_runtime_version text,
  p_client_identifier text,
  p_installation_id uuid,
  p_request_id uuid,
  p_session_sha256 text,
  p_token_sha256 text,
  p_expires_at timestamptz
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_connection public.malvin_app_connections;
  v_installation public.malvin_installations;
  v_session public.malvin_session_authorizations;
  v_app public.malvin_registered_apps;
  v_delivery public.malvin_installation_deliveries;
begin
  if auth.role() <> 'service_role' then raise exception 'service_role_required' using errcode = '42501'; end if;
  if p_reference_id is null or p_reference_id !~ '^[a-f0-9]{32}$'
    or p_request_id is null or p_installation_id is null
    or p_session_sha256 is null or p_session_sha256 !~ '^[a-f0-9]{64}$'
    or p_token_sha256 is null or p_token_sha256 !~ '^[a-f0-9]{64}$'
    or p_expires_at is null or p_expires_at <= now() or p_expires_at > now() + interval '15 minutes'
    or p_client_identifier is null or char_length(p_client_identifier) not between 8 and 160 then
    raise exception 'invalid_update_request' using errcode = '22023';
  end if;
  select * into v_connection from public.malvin_app_connections
    where reference_id = p_reference_id for update;
  if v_connection.connection_id is null or v_connection.application_id <> p_application_id
    or v_connection.status <> 'active' or (v_connection.expires_at is not null and v_connection.expires_at <= now()) then
    raise exception 'connection_unavailable' using errcode = '42501';
  end if;
  select * into v_app from public.malvin_registered_apps
    where application_id = p_application_id and enabled;
  if v_app.application_id is null or p_origin is null
    or not coalesce(p_origin = any(v_app.approved_origins),false)
    or p_runtime_version is null or not coalesce(p_runtime_version = any(v_app.supported_runtime_versions),false) then
    raise exception 'application_binding_rejected' using errcode = '42501';
  end if;
  select * into v_installation from public.malvin_installations
    where installation_id = p_installation_id and connection_id = v_connection.connection_id
      and client_identifier = p_client_identifier and status in ('installed','updating','staged') for update;
  if v_installation.installation_id is null then raise exception 'installation_unavailable' using errcode = '42501'; end if;
  select * into v_session from public.malvin_session_authorizations
    where installation_id = p_installation_id and connection_id = v_connection.connection_id
      and verifier_sha256 = p_session_sha256 and status = 'active'
      and expires_at > now() and 'package.install' = any(scope) for update;
  if v_session.session_id is null then raise exception 'update_session_rejected' using errcode = '42501'; end if;
  select * into v_delivery from public.malvin_installation_deliveries
    where connection_id = v_connection.connection_id and request_id = p_request_id for update;
  if v_delivery.delivery_id is not null then
    if v_delivery.installation_id = p_installation_id and v_delivery.token_sha256 = p_token_sha256
      and v_delivery.application_id = p_application_id and v_delivery.status in ('pending','staged')
      and v_delivery.expires_at > now() then
      return jsonb_build_object('deliveryId',v_delivery.delivery_id,'installationId',p_installation_id,
        'connectionId',v_connection.connection_id,'applicationId',p_application_id,
        'status',v_delivery.status,'deliveryExpiresAt',v_delivery.expires_at,'reused',true);
    end if;
    raise exception 'update_replay_rejected' using errcode = '42501';
  end if;
  if v_installation.status not in ('installed','updating') then raise exception 'installation_unavailable' using errcode = '42501'; end if;
  insert into public.malvin_installation_deliveries (
    connection_id,installation_id,request_id,application_id,client_identifier,
    token_sha256,status,expires_at,is_update,previous_runtime_version
  ) values (
    v_connection.connection_id,p_installation_id,p_request_id,p_application_id,
    p_client_identifier,p_token_sha256,'pending',p_expires_at,true,v_installation.runtime_version
  ) returning * into v_delivery;
  update public.malvin_installations set status = 'updating', runtime_version = p_runtime_version, updated_at = now()
    where installation_id = p_installation_id;
  insert into public.malvin_connection_events (connection_id,user_id,event_type,event_data)
    values (v_connection.connection_id,v_connection.user_id,'abp_update_started',
      jsonb_build_object('applicationId',p_application_id,'requestId',p_request_id));
  return jsonb_build_object('deliveryId',v_delivery.delivery_id,'installationId',p_installation_id,
    'connectionId',v_connection.connection_id,'applicationId',p_application_id,
    'status','pending','deliveryExpiresAt',v_delivery.expires_at,'reused',false);
end $$;
revoke all on function public.malvin_begin_abp_update(text,text,text,text,text,uuid,uuid,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.malvin_begin_abp_update(text,text,text,text,text,uuid,uuid,text,text,timestamptz) to service_role;

create or replace function public.malvin_read_abp_delivery(
  p_reference_id text,
  p_application_id text,
  p_origin text,
  p_request_id uuid,
  p_token_sha256 text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_connection public.malvin_app_connections;
  v_delivery public.malvin_installation_deliveries;
  v_installation public.malvin_installations;
  v_app public.malvin_registered_apps;
  v_package public.malvin_abp_packages;
begin
  if auth.role() <> 'service_role' then raise exception 'service_role_required' using errcode = '42501'; end if;
  select c.* into v_connection from public.malvin_app_connections c
    where c.reference_id = p_reference_id for update;
  if v_connection.connection_id is null or v_connection.application_id <> p_application_id
    or v_connection.status not in ('pending_activation','active')
    or (v_connection.expires_at is not null and v_connection.expires_at <= now()) then
    raise exception 'connection_unavailable' using errcode = '42501';
  end if;
  select * into v_app from public.malvin_registered_apps
    where application_id = p_application_id and enabled;
  if v_app.application_id is null or p_origin is null
    or not coalesce(p_origin = any(v_app.approved_origins),false) then
    raise exception 'application_binding_rejected' using errcode = '42501';
  end if;
  select * into v_delivery from public.malvin_installation_deliveries
    where connection_id = v_connection.connection_id and request_id = p_request_id
      and token_sha256 = p_token_sha256
    for update;
  if v_delivery.delivery_id is null or v_delivery.application_id <> p_application_id
    or v_delivery.status not in ('pending','staged') or v_delivery.expires_at <= now()
    or v_delivery.download_count >= 5 then
    raise exception 'delivery_authorization_rejected' using errcode = '42501';
  end if;
  select * into v_installation from public.malvin_installations i
    where i.installation_id = v_delivery.installation_id and i.connection_id = v_connection.connection_id
      and i.status not in ('suspended','revoked');
  if v_installation.installation_id is null then
    raise exception 'installation_unavailable' using errcode = '42501';
  end if;
  if v_delivery.package_id is not null then
    select * into v_package from public.malvin_abp_packages
      where package_id = v_delivery.package_id and connection_id = v_connection.connection_id
        and generation_status in ('ready','superseded');
  else
    select * into v_package from public.malvin_abp_packages
      where connection_id = v_connection.connection_id and generation_status = 'ready'
        and application_id = p_application_id
      order by generated_at desc limit 1;
  end if;
  if v_package.package_id is null then raise exception 'abp_package_not_ready' using errcode = 'P0002'; end if;
  update public.malvin_installation_deliveries set
    package_id = coalesce(package_id, v_package.package_id), package_sha256 = coalesce(package_sha256,v_package.package_sha256),
    download_count = download_count + 1, status = 'staged', staged_at = coalesce(staged_at,now())
    where delivery_id = v_delivery.delivery_id;
  update public.malvin_installations set status = 'staged'
    where installation_id = v_delivery.installation_id and status in ('downloading','updating');
  return jsonb_build_object(
    'deliveryId',v_delivery.delivery_id,'installationId',v_delivery.installation_id,
    'connectionId',v_connection.connection_id,'userId',v_connection.user_id,
    'applicationId',v_connection.application_id,'packageId',v_package.package_id,
    'runtimeVersion',v_installation.runtime_version,
    'packageSha256',v_package.package_sha256,
    'package',v_package.package_json,'status','staged'
  );
end $$;
revoke all on function public.malvin_read_abp_delivery(text,text,text,uuid,text) from public, anon, authenticated;
grant execute on function public.malvin_read_abp_delivery(text,text,text,uuid,text) to service_role;

create or replace function public.malvin_acknowledge_abp_installation(
  p_reference_id text,
  p_application_id text,
  p_origin text,
  p_request_id uuid,
  p_token_sha256 text,
  p_package_sha256 text,
  p_session_verifier text,
  p_session_expires_at timestamptz,
  p_success boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_connection public.malvin_app_connections;
  v_delivery public.malvin_installation_deliveries;
  v_app public.malvin_registered_apps;
  v_installation public.malvin_installations;
begin
  if auth.role() <> 'service_role' then raise exception 'service_role_required' using errcode = '42501'; end if;
  select * into v_connection from public.malvin_app_connections
    where reference_id = p_reference_id for update;
  if v_connection.connection_id is null or v_connection.application_id <> p_application_id
    or v_connection.status not in ('pending_activation','active') then raise exception 'connection_unavailable' using errcode = '42501'; end if;
  select * into v_app from public.malvin_registered_apps
    where application_id = p_application_id and enabled;
  if v_app.application_id is null or p_origin is null
    or not coalesce(p_origin = any(v_app.approved_origins),false) then raise exception 'application_binding_rejected' using errcode = '42501'; end if;
  select * into v_delivery from public.malvin_installation_deliveries
    where connection_id = v_connection.connection_id and request_id = p_request_id
      and token_sha256 = p_token_sha256 for update;
  if v_delivery.delivery_id is null or v_delivery.application_id <> p_application_id
    or v_delivery.status <> 'staged' or v_delivery.expires_at <= now()
    or p_package_sha256 is null or p_package_sha256 !~ '^[a-f0-9]{64}$'
    or v_delivery.package_sha256 <> p_package_sha256 then
    raise exception 'installation_acknowledgement_rejected' using errcode = '42501';
  end if;
  if p_success is not true then
    update public.malvin_installation_deliveries set status = 'failed' where delivery_id = v_delivery.delivery_id;
    update public.malvin_installations set
      status = case when v_delivery.is_update then 'installed' else 'failed' end,
      runtime_version = coalesce(v_delivery.previous_runtime_version,runtime_version),
      updated_at = now()
      where installation_id = v_delivery.installation_id;
    return jsonb_build_object('status',case when v_delivery.is_update then 'rolled_back' else 'failed' end,
      'installationId',v_delivery.installation_id);
  end if;
  if p_session_verifier is null or p_session_verifier !~ '^[a-f0-9]{64}$'
    or p_session_expires_at is null or p_session_expires_at <= now()
    or p_session_expires_at > now() + interval '24 hours' then raise exception 'invalid_session_authorization' using errcode = '22023'; end if;
  select * into v_installation from public.malvin_installations
    where installation_id = v_delivery.installation_id and connection_id = v_connection.connection_id
    and status = 'staged' for update;
  if v_installation.installation_id is null then raise exception 'installation_not_staged' using errcode = '42501'; end if;
  update public.malvin_installation_deliveries set status = 'acknowledged', acknowledged_at = now()
    where delivery_id = v_delivery.delivery_id;
  update public.malvin_installations set status = 'installed', updated_at = now()
    where installation_id = v_delivery.installation_id;
  update public.malvin_app_connections set status = 'active', installation_status = 'installed',
    last_installed_package_version = (select package_version from public.malvin_abp_packages where package_id = v_delivery.package_id),
    last_installed_at = now(), last_activity_at = now(), updated_at = now()
    where connection_id = v_connection.connection_id;
  insert into public.malvin_session_authorizations (
    installation_id,connection_id,verifier_sha256,scope,status,expires_at
  ) values (
    v_delivery.installation_id,v_connection.connection_id,p_session_verifier,
    coalesce((select array_agg(g.permission) from public.malvin_permission_grants g
      where g.connection_id = v_connection.connection_id and g.revoked_at is null), '{}'::text[])
      || ARRAY['package.install']::text[],
    'active',p_session_expires_at
  );
  insert into public.malvin_connection_events (connection_id,user_id,event_type,event_data)
    values (v_connection.connection_id,v_connection.user_id,'abp_installation_acknowledged',
      jsonb_build_object('applicationId',p_application_id,'packageSha256',p_package_sha256));
  return jsonb_build_object('status','installed','installationId',v_delivery.installation_id);
end $$;
revoke all on function public.malvin_acknowledge_abp_installation(text,text,text,uuid,text,text,text,timestamptz,boolean) from public, anon, authenticated;
grant execute on function public.malvin_acknowledge_abp_installation(text,text,text,uuid,text,text,text,timestamptz,boolean) to service_role;

create or replace function public.malvin_registry_abp_trust()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('keyId',key_id,'publicKey',public_key,'status',status)
    order by created_at), '[]'::jsonb)
  from public.malvin_abp_signing_keys
  where status in ('active','retired') and not_before <= now()
    and (not_after is null or not_after > now());
$$;
revoke all on function public.malvin_registry_abp_trust() from public;
grant execute on function public.malvin_registry_abp_trust() to anon, authenticated;

create or replace function public.malvin_manage_connection(
  p_connection_id uuid,
  p_action text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid text := auth.jwt() ->> 'sub';
  v_connection public.malvin_app_connections;
begin
  if auth.role() <> 'authenticated' or nullif(v_uid, '') is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  select * into v_connection from public.malvin_app_connections
    where connection_id = p_connection_id and user_id = v_uid for update;
  if v_connection.connection_id is null then raise exception 'connection_not_found' using errcode = 'P0002'; end if;

  if p_action = 'suspend' then
    update public.malvin_app_connections set status = 'suspended', updated_at = now()
      where connection_id = p_connection_id and status <> 'revoked';
    update public.malvin_installations set status = 'suspended', updated_at = now()
      where connection_id = p_connection_id and status not in ('revoked','failed');
    update public.malvin_session_authorizations set status = 'suspended', revoked_at = now()
      where connection_id = p_connection_id and status = 'active';
    update public.malvin_installation_deliveries set status = 'revoked'
      where connection_id = p_connection_id and status in ('pending','staged');
  elsif p_action = 'resume' then
    if v_connection.status = 'revoked' then raise exception 'connection_revoked' using errcode = '42501'; end if;
    update public.malvin_app_connections set status = 'active', updated_at = now()
      where connection_id = p_connection_id;
    update public.malvin_installations set status = 'installed', updated_at = now()
      where connection_id = p_connection_id and status = 'suspended';
    update public.malvin_session_authorizations set status = 'active', revoked_at = null
      where connection_id = p_connection_id and status = 'suspended' and expires_at > now();
  elsif p_action = 'revoke' then
    update public.malvin_app_connections set status = 'revoked', installation_status = 'revoked', updated_at = now()
      where connection_id = p_connection_id;
    update public.malvin_activation_credentials set status = 'revoked', revoked_at = now()
      where connection_id = p_connection_id and status in ('active','used');
    update public.malvin_session_authorizations set status = 'revoked', revoked_at = now()
      where connection_id = p_connection_id and status in ('active','suspended');
    update public.malvin_installations set status = 'revoked', revoked_at = now(), updated_at = now()
      where connection_id = p_connection_id and status <> 'revoked';
    update public.malvin_installation_deliveries set status = 'revoked'
      where connection_id = p_connection_id and status in ('pending','staged');
    update public.malvin_permission_grants set revoked_at = now()
      where connection_id = p_connection_id and revoked_at is null;
    update public.malvin_abp_packages set generation_status = 'revoked'
      where connection_id = p_connection_id and generation_status <> 'revoked';
  else
    raise exception 'invalid_connection_action' using errcode = '22023';
  end if;
  insert into public.malvin_connection_events (connection_id,user_id,event_type,event_data)
    values (p_connection_id,v_uid,'connection_' || p_action,jsonb_build_object('action',p_action));
  return jsonb_build_object('connectionId',p_connection_id,'action',p_action,
    'status',(select status from public.malvin_app_connections where connection_id = p_connection_id));
end $$;
revoke all on function public.malvin_manage_connection(uuid,text) from public, anon;
grant execute on function public.malvin_manage_connection(uuid,text) to authenticated;
