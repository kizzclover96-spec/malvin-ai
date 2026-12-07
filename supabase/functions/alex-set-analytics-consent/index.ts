import { readJson, fail, json, requirePost } from '../_shared/http.ts';
import { callRpc } from '../_shared/rpc.ts';
Deno.serve(async (request) => { try { const early = requirePost(request); if (early) return early; const b = await readJson(request, 1_000); if (b.status !== 'granted' && b.status !== 'denied') throw Object.assign(new Error('Choose granted or denied.'), { status: 400, code: 'INVALID_CONSENT' }); const data = await callRpc(request, 'alex_set_my_analytics_consent', { p_status: b.status }); return json(request, data); } catch (error) { return fail(request, error); } });
