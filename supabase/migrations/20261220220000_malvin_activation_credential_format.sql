BEGIN;

create or replace function public.malvin_create_connection(
  p_user_id text,
  p_connection_name text,
  p_application_id text,
  p_alex_id uuid,
  p_policy_version text,
  p_reference_id text,
  p_expires_at timestamptz
) returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_uid text;
  v_app public.malvin_registered_apps;
  v_policy public.malvin_application_policies;
  v_activation public.alex_digital_activations;
  v_connection_id uuid;
  v_secret text;
  v_verifier text;
begin
  if auth.role() <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  v_uid := public.malvin_require_active_account(p_user_id);

  if p_connection_name is null or nullif(p_connection_name, '') is null
    or char_length(p_connection_name) not between 1 and 80
    or p_application_id is null or p_application_id !~ '^[a-z][a-z0-9]*(\.[a-z0-9][a-z0-9_-]*)+$'
    or p_policy_version is null or p_policy_version !~ '^[A-Za-z0-9._-]{1,64}$'
    or p_alex_id is null or p_alex_id::text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    or p_reference_id is null or p_reference_id !~ '^[a-f0-9]{32}$'
    or p_expires_at is null
    or p_expires_at <= timezone('utc', statement_timestamp())
    or p_expires_at > timezone('utc', statement_timestamp()) + interval '30 days' then
    raise exception 'invalid_connection_request' using errcode = '22023';
  end if;
  if exists (select 1 from public.malvin_app_connections c where c.reference_id = p_reference_id) then
    raise exception 'connection_reference_already_used' using errcode = '23505';
  end if;

  select * into v_app from public.malvin_registered_apps
    where application_id = p_application_id and enabled;
  if v_app.application_id is null then raise exception 'application_not_registered' using errcode = '22023'; end if;
  select * into v_policy from public.malvin_application_policies
    where application_id = p_application_id and policy_version = p_policy_version and enabled;
  if v_policy.application_id is null then raise exception 'integration_policy_unavailable' using errcode = '22023'; end if;

  -- The Ale-X identity must be an exported, active assistant of the verified owner.
  -- Draft and archived Studio lifecycle states are deliberately ineligible until
  -- Studio export activates the assistant.
  if not exists (select 1 from public.mss_assistant_registry r
                 where r.assistant_id = p_alex_id and r.user_id = v_uid and r.status = 'active') then
    raise exception 'assistant_not_eligible' using errcode = '42501';
  end if;

  -- Exact application-supported intelligence modes; no cross-mode promotion.
  if not exists (select 1 from public.alex_user_configs c
                 where c.user_id = v_uid
                   and c.intelligence_mode_id = any (v_policy.supported_intelligence_modes)) then
    raise exception 'valid_alex_configuration_required' using errcode = '42501';
  end if;

  select * into v_activation from public.alex_digital_activations
    where user_id = v_uid and alex_id = p_alex_id::text for update;
  if v_activation.user_id is not null and v_activation.status in ('suspended','revoked') then
    raise exception 'digital_activation_unavailable' using errcode = '42501';
  end if;
  insert into public.alex_digital_activations (user_id, alex_id, status)
  values (v_uid, p_alex_id::text, 'active')
  on conflict (user_id, alex_id) do update set
    status = 'active',
    activated_at = coalesce(public.alex_digital_activations.activated_at, now()),
    updated_at = now();

  -- Cryptographically random server-generated credential; only its SHA-256 is stored.
  v_secret := rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
  v_verifier := encode(pg_catalog.sha256(pg_catalog.convert_to(v_secret, 'utf8')), 'hex');

  insert into public.malvin_app_connections (
    reference_id,user_id,alex_id,application_id,policy_version,connection_name,status,expires_at
  ) values (
    p_reference_id,v_uid,p_alex_id::text,p_application_id,p_policy_version,p_connection_name,
    'pending_activation',p_expires_at
  ) returning connection_id into v_connection_id;

  insert into public.malvin_activation_credentials (connection_id,verifier_sha256,status,expires_at)
  values (v_connection_id,v_verifier,'active',p_expires_at);

  insert into public.malvin_permission_grants (connection_id,permission)
  select v_connection_id, permission
  from unnest(v_policy.required_permissions) permission
  on conflict do nothing;

  insert into public.malvin_connection_events (connection_id,user_id,event_type,event_data)
  values (v_connection_id,v_uid,'connection_created',
          jsonb_build_object('applicationId',p_application_id,'policyVersion',p_policy_version));

  return jsonb_build_object('connectionId',v_connection_id,'referenceId',p_reference_id,
    'activationCredential',v_secret,'expiresAt',p_expires_at);
end $$;

create or replace function public.malvin_rotate_activation_credential(
  p_user_id text,
  p_connection_id uuid,
  p_expires_at timestamptz
) returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_uid text;
  v_connection public.malvin_app_connections;
  v_secret text;
  v_verifier text;
begin
  if auth.role() <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  v_uid := public.malvin_require_active_account(p_user_id);
  if p_connection_id is null
    or p_expires_at is null
    or p_expires_at <= timezone('utc', statement_timestamp())
    or p_expires_at > timezone('utc', statement_timestamp()) + interval '30 days' then
    raise exception 'invalid_rotation_request' using errcode = '22023';
  end if;
  select * into v_connection from public.malvin_app_connections
    where connection_id = p_connection_id and user_id = v_uid for update;
  if v_connection.connection_id is null then raise exception 'connection_not_found' using errcode = 'P0002'; end if;
  if v_connection.status in ('revoked','expired') then
    raise exception 'connection_not_available' using errcode = '42501';
  end if;

  update public.malvin_activation_credentials set status = 'rotated', rotated_at = now()
    where connection_id = p_connection_id and status in ('active','used');
  update public.malvin_installation_deliveries set status = 'revoked'
    where connection_id = p_connection_id and status in ('pending','staged');

  v_secret := rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
  v_verifier := encode(pg_catalog.sha256(pg_catalog.convert_to(v_secret, 'utf8')), 'hex');
  insert into public.malvin_activation_credentials (connection_id,verifier_sha256,status,expires_at)
  values (p_connection_id,v_verifier,'active',p_expires_at);

  update public.malvin_app_connections set updated_at = now()
    where connection_id = p_connection_id;

  insert into public.malvin_connection_events (connection_id,user_id,event_type,event_data)
  values (p_connection_id,v_uid,'credentials_rotated',
          jsonb_build_object('expiresAt',p_expires_at));

  return jsonb_build_object('connectionId',p_connection_id,'referenceId',v_connection.reference_id,
    'activationCredential',v_secret,'expiresAt',p_expires_at);
end $$;

COMMIT;