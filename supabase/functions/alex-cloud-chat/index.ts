import { readJson, fail, json, requirePost } from '../_shared/http.ts';
import { authenticatedUser, clientsForRequest } from '../_shared/rpc.ts';
import { generateGeminiContent, type GeminiContent } from '../_shared/gemini.ts';

const MODEL = Deno.env.get('GEMINI_MODEL') ?? 'gemini-2.5-flash';
const MAX_OUTPUT = 1024;
const safeString = (value: unknown, max: number) => typeof value === 'string' ? value.slice(0, max) : '';
type GeminiUsageMetadata = { promptTokenCount?: unknown; candidatesTokenCount?: unknown };
type GeminiCandidate = { content?: { parts?: Array<{ text?: string }> } };
type GeminiResponse = { candidates?: GeminiCandidate[]; usageMetadata?: GeminiUsageMetadata };

Deno.serve(async (request) => {
  let reservationId: string | null = null;
  let uid: string | null = null;
  let policyVersion = 1;
  let reservationAmount = 0;
  let providerMayHaveExecuted = false;
  try {
    const early = requirePost(request); if (early) return early;
    const body = await readJson(request, 24_000);
    const user = await authenticatedUser(request); uid = user.id;
    const { user: userClient, admin } = await clientsForRequest(request);
    if (body.action === 'configuration') {
      // Configuration evidence only. No chat, reservation, grant or external probe.
      const policy = await userClient.from('alex_vin_policies').select('policy_version')
        .eq('operation_id', 'cloud_conversation').eq('model_id', MODEL).eq('active', true)
        .limit(1).maybeSingle();
      if (policy.error) return json(request, { error: 'policy_check_unavailable' }, 503);
      return json(request, { providerConfigured: !!Deno.env.get('GEMINI_API_KEY')?.trim(), policyConfigured: !!policy.data });
    }
    if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 12) throw Object.assign(new Error('Provide up to 12 recent chat messages.'), { status: 400, code: 'INVALID_MESSAGES' });
    const messages: GeminiContent[] = body.messages.map((m): GeminiContent => {
      if (!m || typeof m !== 'object' || !['user', 'assistant'].includes(String((m as Record<string, unknown>).role))) throw Object.assign(new Error('Invalid chat message.'), { status: 400, code: 'INVALID_MESSAGES' });
      const role: 'user' | 'model' = (m as { role: 'user' | 'assistant' }).role === 'assistant' ? 'model' : 'user';
      return { role, parts: [{ text: safeString((m as { text?: unknown }).text, 4_000) }] };
    });
    if (messages.some((m) => !m.parts[0].text.trim())) throw Object.assign(new Error('Chat messages cannot be empty.'), { status: 400, code: 'INVALID_MESSAGES' });
    const sys = body.assistant && typeof body.assistant === 'object' ? body.assistant as Record<string, unknown> : {};
    const profile = body.profile && typeof body.profile === 'object' ? body.profile as Record<string, unknown> : null;
    const userText = JSON.stringify(messages);
    const role = body.role && typeof body.role === 'object' ? body.role as Record<string, unknown> : null;
    const systemText = JSON.stringify(sys) + JSON.stringify(profile ?? {}) + safeString(role?.instructions, 4_000) + JSON.stringify(body.roleSettings ?? {});
    // Reserve conservatively using one token per character before the provider call.
    const estimatedInput = userText.length + systemText.length;
    const policyQuery = await admin.from('alex_vin_policies').select('policy_version,base_vins,input_vins_per_1k,output_vins_per_1k,input_usd_per_million,output_usd_per_million').eq('operation_id', 'cloud_conversation').eq('model_id', MODEL).eq('active', true).order('policy_version', { ascending: false }).limit(1).maybeSingle();
    if (policyQuery.error || !policyQuery.data) throw Object.assign(new Error('No active cloud Vin policy is configured for this model.'), { status: 503, code: 'CLOUD_POLICY_UNAVAILABLE' });
    const policy = policyQuery.data;
    policyVersion = Number(policy.policy_version);
    const roundVins = (input: number, output: number) => Math.max(0, Math.ceil(Number(policy.base_vins) + Math.ceil(input / 1000) * Number(policy.input_vins_per_1k) + Math.ceil(output / 1000) * Number(policy.output_vins_per_1k)));
    const reserve = roundVins(estimatedInput + 512, MAX_OUTPUT);
    reservationAmount = reserve;
    if (reserve < 1 || reserve > 60_000) throw Object.assign(new Error('Cloud request estimate exceeds the current monthly allowance.'), { status: 402, code: 'CLOUD_ALLOWANCE_EXHAUSTED' });
    reservationId = typeof body.requestId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.requestId) ? body.requestId : null;
    if (!reservationId) throw Object.assign(new Error('A valid idempotency key is required.'), { status: 400, code: 'INVALID_REQUEST_ID' });
    const reservation = await userClient.rpc('alex_reserve_my_cloud_vins', { p_request_id: reservationId, p_estimated_vins: reserve });
    if (reservation.error) throw Object.assign(new Error('Cloud allowance could not be reserved.'), { status: 402, code: 'CLOUD_ALLOWANCE_EXHAUSTED' });
    if (!reservation.data?.ok) throw Object.assign(new Error('Your monthly Cloud Vin allowance is exhausted.'), { status: 402, code: 'CLOUD_ALLOWANCE_EXHAUSTED', details: reservation.data });
    if (reservation.data?.duplicate) throw Object.assign(new Error('This cloud request was already accepted or is being processed.'), { status: 409, code: 'IDEMPOTENT_REPLAY' });
    const apiKey = Deno.env.get('GEMINI_API_KEY');
    if (!apiKey) throw Object.assign(new Error('Cloud AI provider is not configured.'), { status: 503, code: 'CLOUD_PROVIDER_UNAVAILABLE' });
    const systemInstruction = `You are ${safeString(sys.name, 60) || 'Ale-X'}, a helpful personal assistant. Personality: ${safeString(sys.personality, 120)}. Style: ${safeString(sys.style, 80)}. Reply in ${safeString(sys.language, 40) || 'English'}. Specialisation: ${safeString(role?.name, 100)}. Focus: ${safeString(role?.focus, 500)}. Role instructions: ${safeString(role?.instructions, 4_000)}. Use only profile details supplied here when relevant: ${JSON.stringify(profile ?? {})}. Role settings: ${JSON.stringify(body.roleSettings && typeof body.roleSettings === 'object' ? body.roleSettings : {})}.`;
    providerMayHaveExecuted = true;
    const result = await generateGeminiContent({
      apiKey,
      model: MODEL,
      systemInstruction,
      contents: messages,
      generationConfig: { maxOutputTokens: MAX_OUTPUT, temperature: 0.7 },
    });
    const typedResult = result as GeminiResponse;
    const reply = typedResult?.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('').trim();
    if (!reply) throw Object.assign(new Error('Cloud AI returned no response.'), { status: 502, code: 'EMPTY_CLOUD_REPLY' });
    const inputTokens = Math.max(0, Number(typedResult?.usageMetadata?.promptTokenCount) || estimatedInput);
    const outputTokens = Math.max(0, Number(typedResult?.usageMetadata?.candidatesTokenCount) || Math.ceil(reply.length / 3));
    const actualVins = roundVins(inputTokens, outputTokens);
    const inputRate = policy.input_usd_per_million == null ? null : Number(policy.input_usd_per_million);
    const outputRate = policy.output_usd_per_million == null ? null : Number(policy.output_usd_per_million);
    const costStatus = inputRate !== null && outputRate !== null ? 'measured' : 'unavailable';
    const costUsd = costStatus === 'measured' ? (inputTokens * inputRate! + outputTokens * outputRate!) / 1_000_000 : null;
    const finalized = await admin.rpc('alex_finalize_cloud_vins', { p_request_id: reservationId, p_user_id: uid, p_actual_vins: actualVins, p_policy_version: policyVersion, p_model_id: MODEL, p_input_tokens: inputTokens, p_output_tokens: outputTokens, p_cost_usd: costUsd, p_cost_status: costStatus });
    if (finalized.error || !finalized.data?.ok) throw Object.assign(new Error('The secure usage ledger could not settle this request.'), { status: 503, code: 'CLOUD_SETTLEMENT_FAILED' });
    return json(request, { reply, model: MODEL, usage: { cloudVins: actualVins, remaining: Number(finalized.data.remaining ?? 0), policyVersion, providerUsage: { model: MODEL, inputTokens, outputTokens, estimatedCostUsd: costUsd } } });
  } catch (error) {
    if (reservationId && uid) {
      try { const { admin } = await clientsForRequest(request); await admin.rpc('alex_finalize_cloud_vins', { p_request_id: reservationId, p_user_id: uid, p_actual_vins: providerMayHaveExecuted ? reservationAmount : 0, p_policy_version: policyVersion, p_model_id: MODEL, p_input_tokens: 0, p_output_tokens: 0, p_cost_usd: null, p_cost_status: 'unavailable' }); } catch { /* A stuck reservation remains charged until server reconciliation; never refund a possibly executed provider request. */ }
    }
    return fail(request, error);
  }
});
