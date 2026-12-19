-- Malvin Connect consolidated authorization hardening.
-- One migration correcting connection creation, lifecycle management, permission
-- management and credential rotation authorization. Existing MSS, ABP and Malvin
-- Connect security contracts are reused; no additional authentication system,
-- Gather capability or MSS mode requirement is introduced.

-- 1. Connection creation is trusted-service-only and derives the owner from the
--    verified server-side Firebase identity passed by the Edge Function.
drop function if exists public.malvin_create_connection(text,text,text,text,text,text,timestamptz);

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
  v_secret := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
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

revoke all on function public.malvin_create_connection(text,text,text,uuid,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.malvin_create_connection(text,text,text,uuid,text,text,timestamptz) to service_role;

-- 2. Atomic server-side activation-credential rotation for a verified owner.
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

  v_secret := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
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

revoke all on function public.malvin_rotate_activation_credential(text,uuid,timestamptz) from public, anon, authenticated;
grant execute on function public.malvin_rotate_activation_credential(text,uuid,timestamptz) to service_role;

-- 3. Lifecycle management runs as the authenticated owner through the shared
--    active-account gate, with strict transitions, eligibility revalidation and
--    no stale session-scope restoration.
create or replace function public.malvin_manage_connection(
  p_connection_id uuid,
  p_action text
) returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_uid text;
  v_connection public.malvin_app_connections;
  v_policy public.malvin_application_policies;
begin
  v_uid := public.malvin_require_active_account(null);
  if p_connection_id is null or p_action is null
    or p_action not in ('suspend','resume','revoke') then
    raise exception 'invalid_connection_action' using errcode = '22023';
  end if;
  select * into v_connection from public.malvin_app_connections
    where connection_id = p_connection_id and user_id = v_uid for update;
  if v_connection.connection_id is null then raise exception 'connection_not_found' using errcode = 'P0002'; end if;

  if p_action = 'suspend' then
    if v_connection.status <> 'active' then
      raise exception 'invalid_connection_state' using errcode = '42501';
    end if;
    update public.malvin_app_connections set status = 'suspended', updated_at = now()
      where connection_id = p_connection_id;
    update public.malvin_installations set status = 'suspended', suspended_at = coalesce(suspended_at, now()), updated_at = now()
      where connection_id = p_connection_id and status not in ('revoked','failed','suspended');
    update public.malvin_session_authorizations set status = 'suspended', revoked_at = now()
      where connection_id = p_connection_id and status = 'active';
    update public.malvin_installation_deliveries set status = 'revoked'
      where connection_id = p_connection_id and status in ('pending','staged');
  elsif p_action = 'resume' then
    if v_connection.status = 'revoked' then
      raise exception 'connection_revoked' using errcode = '42501';
    elsif v_connection.status = 'expired'
      or (v_connection.expires_at is not null and v_connection.expires_at <= now()) then
      raise exception 'connection_expired' using errcode = '42501';
    elsif v_connection.status <> 'suspended' then
      raise exception 'invalid_connection_state' using errcode = '42501';
    end if;

    if not exists (select 1 from public.malvin_registered_apps a
                   where a.application_id = v_connection.application_id and a.enabled) then
      raise exception 'connection_resume_rejected' using errcode = '42501';
    end if;
    select * into v_policy from public.malvin_application_policies
      where application_id = v_connection.application_id
        and policy_version = v_connection.policy_version and enabled;
    if v_policy.application_id is null
      or not exists (select 1 from public.mss_assistant_registry r
                     where r.assistant_id::text = v_connection.alex_id
                       and r.user_id = v_uid and r.status = 'active')
      or not exists (select 1 from public.alex_digital_activations d
                     where d.user_id = v_uid and d.alex_id = v_connection.alex_id
                       and d.status = 'active')
      or not exists (select 1 from public.alex_user_configs c
                     where c.user_id = v_uid
                       and c.intelligence_mode_id = any (v_policy.supported_intelligence_modes)) then
      raise exception 'connection_resume_rejected' using errcode = '42501';
    end if;

    update public.malvin_app_connections set status = 'active', updated_at = now()
      where connection_id = p_connection_id;
    -- Only installations that genuinely completed installation return to installed.
    update public.malvin_installations set status = 'installed', suspended_at = null, updated_at = now()
      where connection_id = p_connection_id and status = 'suspended' and activated_at is not null;
    update public.malvin_app_connections set
      installation_status = case when exists (
        select 1 from public.malvin_installations i
        where i.connection_id = p_connection_id and i.status = 'installed'
      ) then 'installed' else installation_status end,
      updated_at = now()
      where connection_id = p_connection_id;
    -- Suspended sessions resume only against current, unrevoked permission grants;
    -- permissions withdrawn while suspended are never restored.
    update public.malvin_session_authorizations s set
      status = 'active', revoked_at = null,
      scope = coalesce((select array_agg(distinct g.permission order by g.permission)
                        from public.malvin_permission_grants g
                        where g.connection_id = s.connection_id and g.revoked_at is null), '{}'::text[])
        || case when 'package.install' = any (s.scope) then array['package.install']::text[] else '{}'::text[] end
      where s.connection_id = p_connection_id and s.status = 'suspended' and s.expires_at > now()
        and exists (select 1 from public.malvin_installations i
                    where i.installation_id = s.installation_id and i.status = 'installed');
  elsif p_action = 'revoke' then
    if v_connection.status = 'revoked' then
      raise exception 'invalid_connection_state' using errcode = '42501';
    end if;
    update public.malvin_app_connections set status = 'revoked', installation_status = 'revoked', updated_at = now()
      where connection_id = p_connection_id;
    update public.malvin_activation_credentials set status = 'revoked', revoked_at = now()
      where connection_id = p_connection_id and status in ('active','used','rotated');
    update public.malvin_session_authorizations set status = 'revoked', revoked_at = now()
      where connection_id = p_connection_id and status <> 'revoked';
    update public.malvin_installations set status = 'revoked', revoked_at = now(), updated_at = now()
      where connection_id = p_connection_id and status <> 'revoked';
    update public.malvin_installation_deliveries set status = 'revoked'
      where connection_id = p_connection_id and status in ('pending','staged');
    update public.malvin_permission_grants set revoked_at = now()
      where connection_id = p_connection_id and revoked_at is null;
    update public.malvin_abp_packages set generation_status = 'revoked'
      where connection_id = p_connection_id and generation_status <> 'revoked';
  end if;

  insert into public.malvin_connection_events (connection_id,user_id,event_type,event_data)
    values (p_connection_id,v_uid,'connection_' || p_action,jsonb_build_object('action',p_action));
  return jsonb_build_object('connectionId',p_connection_id,'action',p_action,'status',
    (select status from public.malvin_app_connections where connection_id = p_connection_id));
end $$;

revoke all on function public.malvin_manage_connection(uuid,text) from public, anon, service_role;
grant execute on function public.malvin_manage_connection(uuid,text) to authenticated;

-- 4. Permission management keeps authenticated owner execution, validates current
--    availability and policy eligibility, prevents escalation and withdraws scope
--    from suspended sessions so it cannot return on resume.
create or replace function public.malvin_set_connection_permission(
  p_connection_id uuid,
  p_permission text,
  p_enabled boolean
) returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_uid text;
  v_connection public.malvin_app_connections;
  v_policy public.malvin_application_policies;
begin
  v_uid := public.malvin_require_active_account(null);
  if p_connection_id is null or p_permission is null
    or p_permission !~ '^[a-z][a-z0-9_.:-]{1,95}$' or p_enabled is null then
    raise exception 'invalid_connection_permission' using errcode = '22023';
  end if;
  select * into v_connection from public.malvin_app_connections
    where connection_id = p_connection_id and user_id = v_uid for update;
  if v_connection.connection_id is null or v_connection.status <> 'active'
    or v_connection.installation_status <> 'installed'
    or (v_connection.expires_at is not null and v_connection.expires_at <= now()) then
    raise exception 'connection_unavailable' using errcode = '42501';
  end if;
  select * into v_policy from public.malvin_application_policies
    where application_id = v_connection.application_id
      and policy_version = v_connection.policy_version and enabled;
  if v_policy.application_id is null or not (p_permission = any (v_policy.optional_permissions)) then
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
      where connection_id = p_connection_id and status in ('active','suspended');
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

revoke all on function public.malvin_set_connection_permission(uuid,text,boolean) from public, anon, service_role;
grant execute on function public.malvin_set_connection_permission(uuid,text,boolean) to authenticated;

-- 5. Pin the remaining public Connect registry helpers to a catalog-only search
--    path with fully qualified object references.
create or replace function public.malvin_registry_public()
returns jsonb language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'applicationId', a.application_id,
    'displayName', a.display_name,
    'logoReference', a.logo_reference,
    'description', a.description,
    'approvedOrigins', a.approved_origins,
    'clientRequirements', a.client_requirements,
    'supportedRuntimeVersions', a.supported_runtime_versions,
    'policies', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'policyVersion', p.policy_version,
        'approvedCapabilities', p.approved_capabilities,
        'requiredPermissions', p.required_permissions,
        'optionalPermissions', p.optional_permissions,
        'supportedIntelligenceModes', p.supported_intelligence_modes,
        'offlineCapabilities', p.offline_capabilities,
        'executionRestrictions', p.execution_restrictions,
        'sensitiveConfirmationRequirements', p.sensitive_confirmation_requirements,
        'integrationPolicyDocument', p.integration_policy_document
      ) order by p.policy_version desc), '[]'::jsonb)
      from public.malvin_application_policies p
      where p.application_id = a.application_id and p.enabled
    )
  ) order by a.display_name), '[]'::jsonb)
  from public.malvin_registered_apps a where a.enabled;
$$;
revoke all on function public.malvin_registry_public() from public;
grant execute on function public.malvin_registry_public() to anon, authenticated;

create or replace function public.malvin_registry_abp_trust()
returns jsonb language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('keyId',key_id,'publicKey',public_key,'status',status)
    order by created_at), '[]'::jsonb)
  from public.malvin_abp_signing_keys
  where status in ('active','retired') and not_before <= now()
    and (not_after is null or not_after > now());
$$;
revoke all on function public.malvin_registry_abp_trust() from public;
grant execute on function public.malvin_registry_abp_trust() to anon, authenticated;
