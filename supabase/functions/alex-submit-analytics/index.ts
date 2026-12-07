import { countMap, readJson, fail, json, requirePost } from '../_shared/http.ts';
import { callRpc } from '../_shared/rpc.ts';
Deno.serve(async (request) => { try {
  const early = requirePost(request); if (early) return early;
  const b = await readJson(request, 8_000); const period = String(b.period ?? '');
  if (!/^\d{4}-\d{2}$/.test(period) || b.reportingStatus === 'unassigned') throw Object.assign(new Error('Only assigned monthly aggregate reports can be synced.'), { status: 400, code: 'INVALID_REPORT_PERIOD' });
  const p = (key: string) => Number.isSafeInteger(b[key]) && Number(b[key]) >= 0 ? Number(b[key]) : 0;
  const versions = Array.isArray(b.policyVersions) ? b.policyVersions.filter((v): v is number => Number.isInteger(v) && v > 0).slice(0, 10) : [];
  const result = await callRpc(request, 'alex_submit_my_local_report', { p_report_id: String(b.reportId ?? ''), p_period_start: `${period}-01`, p_local_vins: p('localVins'), p_interactions: p('localInteractions'), p_successful: p('successfulInteractions'), p_failed: p('failedInteractions'), p_active_days: Math.min(31, p('activeDays')), p_by_mode: countMap(b.byMode, 3), p_by_role: countMap(b.byRole, 20), p_by_capability: countMap(b.byCapability, 30), p_policy_versions: versions, p_reporting_status: b.reportingStatus === 'incomplete' ? 'incomplete' : 'estimated_local_clock' });
  return json(request, result);
} catch (error) { return fail(request, error); } });
