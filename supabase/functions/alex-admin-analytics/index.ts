import { readJson, fail, json, requirePost } from '../_shared/http.ts';
import { callRpc } from '../_shared/rpc.ts';
Deno.serve(async (request) => { try { const early = requirePost(request); if (early) return early; const b = await readJson(request, 1_000); const period = typeof b.period === 'string' && /^\d{4}-\d{2}$/.test(b.period) ? `${b.period}-01` : null; const data = await callRpc(request, 'alex_admin_vin_analytics', { p_period_start: period }); return json(request, data); } catch (error) { return fail(request, error); } });
