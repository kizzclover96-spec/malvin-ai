BEGIN;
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
    translate(encode(extensions.gen_random_bytes(24),'base64'),'+/=','-_'),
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
COMMIT;