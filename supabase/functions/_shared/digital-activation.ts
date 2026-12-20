import { clientsForRequest, callRpc } from './rpc.ts';
import { json } from './http.ts';

const uuid = (value: unknown): value is string => typeof value === 'string'
  && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

/** Identity/session are resolved by the existing Firebase/MSS trust boundary. */
export async function digitalActivationAction(request: Request, action: string, body: Record<string, unknown>) {
  const { identity, admin } = await clientsForRequest(request);
  if (!uuid(body.alexId)) throw Object.assign(new Error('A valid Ale-X identity is required.'), { status: 400, code: 'INVALID_ALEX_IDENTITY' });
  if (action === 'activation_status') {
    const { data, error } = await admin.from('mss_assistant_registry')
      .select('status,first_digital_activated_at,first_exported_at,first_activation_kind')
      .eq('assistant_id', body.alexId).eq('user_id', identity.uid).maybeSingle();
    if (error) throw Object.assign(new Error('Activation status is unavailable.'), { status: 503, code: 'ACTIVATION_STATUS_UNAVAILABLE' });
    const access = await admin.from('alex_digital_activations').select('status')
      .eq('alex_id', body.alexId).eq('user_id', identity.uid).maybeSingle();
    if (access.error) throw Object.assign(new Error('Digital access status is unavailable.'), { status: 503, code: 'ACTIVATION_STATUS_UNAVAILABLE' });
    return json(request, { status: data?.status ?? 'not_registered', firstDigitalActivatedAt: data?.first_digital_activated_at ?? null,
      firstExportedAt: data?.first_exported_at ?? null, firstActivationKind: data?.first_activation_kind ?? null,
      digitalAccessStatus: access.data?.status ?? null });
  }
  if (!uuid(body.requestId) || !['basic', 'spindle_0_2', 'spindle_0_3'].includes(String(body.modeId))) {
    throw Object.assign(new Error('A valid activation request and intelligence mode are required.'), { status: 400, code: 'INVALID_ACTIVATION_REQUEST' });
  }
  const session = await callRpc(request, 'mss_resolve_session') as { sessionId: string };
  const clearance = await callRpc(request, 'mss_authorize_mode', { p_mode_id: body.modeId, p_session_id: session.sessionId, p_scope: 'export' });
  if (clearance?.authorized !== true) return json(request, {
    code: 'MSS_CLEARANCE_REQUIRED', error: 'Open AI mode and complete the required security checks, then retry digital activation.', clearance,
  }, 403);
  const result = await callRpc(request, 'mss_activate_digital_assistant', {
    p_user_id: identity.uid, p_session_id: session.sessionId, p_assistant_id: body.alexId,
    p_request_id: body.requestId, p_mode_id: body.modeId,
  }, true);
  return json(request, result);
}
