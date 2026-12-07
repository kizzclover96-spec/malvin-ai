import { fail, json, requirePost } from '../_shared/http.ts';
import { callRpc } from '../_shared/rpc.ts';
Deno.serve(async (request) => { try { const early = requirePost(request); if (early) return early; const usage = await callRpc(request, 'alex_my_vin_usage'); return json(request, { usage: { ...usage, cloudVins: Number(usage.cloudVins ?? 0), cloudAllowance: Number(usage.cloudAllowance ?? 0), cloudRemaining: Number(usage.cloudRemaining ?? 0) }, syncStatus: usage.syncStatus }); } catch (error) { return fail(request, error); } });
