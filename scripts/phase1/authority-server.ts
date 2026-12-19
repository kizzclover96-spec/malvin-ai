/** Local operator service, off unless explicitly enabled. No deployment or production keys. */
import { readFileSync, writeFileSync, renameSync, openSync, closeSync, unlinkSync, fsyncSync } from 'node:fs';
import { resolve, dirname, isAbsolute, relative } from 'node:path';
import { keyPair, publicRoot, makeAuthority } from './authority-core.mjs';
import { authenticatedUser, clientsForRequest } from '../../supabase/functions/_shared/rpc.ts';
import { checkExport } from './bench/export-check.ts';
import { readJson, isRecord } from '../../supabase/functions/_shared/http.ts';

if (Deno.env.get('ALEX_DEV_AUTHORITY_ENABLE') !== 'reviewed-local-only') throw new Error('Local authority activation is disabled.');
const file = Deno.env.get('ALEX_DEV_AUTHORITY_CONFIG');
if (!file || !isAbsolute(file) || !relative(Deno.cwd(), resolve(file)).startsWith('..')) throw new Error('Operator configuration must be outside the repository.');
const config: unknown = JSON.parse(readFileSync(file, 'utf8'));
if (!isRecord(config) || config.developmentOnly !== true || config.clockTrust !== 'operator-reviewed-host-clock' || (config.role !== 'factory' && config.role !== 'time') || typeof config.privateKey !== 'string' || typeof config.publicRoots !== 'string' || typeof config.ledger !== 'string' || !Array.isArray(config.devices)) throw new Error('Reviewed development configuration required.');
const protectedPath = (path: string) => {
  const absolute = resolve(dirname(file), path);
  if (!relative(Deno.cwd(), absolute).startsWith('..')) throw new Error('Private state must remain outside source.');
  return absolute;
};
const ledgerPath = protectedPath(config.ledger), lockPath = ledgerPath + '.lock';
// Exclusive process lock. A stale lock is investigated by the operator, never silently removed.
const lock = openSync(lockPath, 'wx', 0o600);
const ledger = JSON.parse(readFileSync(ledgerPath, 'utf8'));
let current: unknown = ledger;
const catalog: unknown[] = config.devices;
const persist = (next: unknown) => {
  const temporary = ledgerPath + '.pending'; const fd = openSync(temporary, 'wx', 0o600);
  try { writeFileSync(fd, JSON.stringify(next)); fsyncSync(fd); } finally { closeSync(fd); }
  renameSync(temporary, ledgerPath);
  current = next;
};
const roots = JSON.parse(readFileSync(protectedPath(config.publicRoots), 'utf8'));
if (roots.version !== 1 || roots.developmentOnly !== true) throw new Error('Development root set required');
const ownKey = keyPair(readFileSync(protectedPath(config.privateKey)));
if (!ownKey.pin.equals(publicRoot(roots[config.role === 'factory' ? 'owner' : 'time']).pin)) throw new Error('Authority role mismatch');
const authority = makeAuthority({ ownerKey: config.role === 'factory' ? ownKey : publicRoot(roots.owner), timeKey: config.role === 'time' ? ownKey : publicRoot(roots.time), entries: config.devices, ledger, persist, clockTrusted: true });
// Mandatory loopback TLS with a separate certificate for each operator service.
const transport: {cert:string;key:string} = (() => {
  if(!isRecord(config.tls)||typeof config.tls.cert!=='string'||typeof config.tls.key!=='string')throw new Error('Invalid operator TLS configuration');
  const key=readFileSync(protectedPath(config.tls.key),'utf8');
  const tlsKey=keyPair(key);
  if(tlsKey.pin.equals(publicRoot(roots.owner).pin)||tlsKey.pin.equals(publicRoot(roots.time).pin))throw new Error('Dedicated TLS identity required');
  return {cert:readFileSync(protectedPath(config.tls.cert),'utf8'),key};
})();
const server = Deno.serve({ hostname: '127.0.0.1', port: config.role === 'factory' ? 3198 : 3199, ...transport }, async (request: Request) => {
  if (request.method !== 'POST' || request.headers.has('origin')) return new Response('Native operator clients only', { status: 403 });
  try {
    const body = await readJson(request, 6000);
    if (typeof body.device !== 'string' || !isRecord(body.proof)) throw new Error('Invalid request');
    const action = new URL(request.url).pathname;
    let result: unknown;
    if (action === '/enroll' && config.role === 'factory') {
      // Reuses genuine Firebase validation + exact UID propagation + active Malvin account checks.
      // Configure ONLY the validated local backend. No production service is selected implicitly.
      const url = Deno.env.get('SUPABASE_URL');
      if (!url || !/^http:\/\/127\.0\.0\.1:\d+$/.test(url)) throw new Error('Local backend required');
      const identity = await authenticatedUser(request);
      result = authority.enroll(body.device, body.proof, { uid: identity.id, active: identity.account.account_status === 'active' });
    } else if (action === '/confirm-export' && config.role === 'factory') {
      const digest = body.proof.sha256;
      if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(Deno.env.get('SUPABASE_URL') ?? '') ||
          typeof digest!=='string'||!/^[a-f0-9]{64}$/.test(digest)) throw new Error('Local receipt required');
      const {admin,identity} = await clientsForRequest(request);
      const receipt = await admin.from('mss_creation_requests')
        .select('user_id,assistant_id,package_sha256,status,completed_at,mode_id,policy_version')
        .eq('user_id',identity.uid).eq('package_sha256',digest).eq('status','completed')
        .order('completed_at',{ascending:false}).limit(1).single();
      if (receipt.error||!receipt.data) throw new Error('No export');
      const [registry,policy]=await Promise.all([
        admin.from('mss_assistant_registry').select('user_id,assistant_id,status')
          .eq('user_id',identity.uid).eq('assistant_id',receipt.data.assistant_id).single(),
        admin.from('mss_mode_policies').select('mode_id,policy_version,enabled')
          .eq('mode_id',receipt.data.mode_id).single()
      ]);
      if (registry.error||policy.error) throw new Error('Export unavailable');
      result=checkExport(body.device,identity.uid,digest,catalog,current,receipt.data,registry.data,policy.data,Date.now());
    } else if (action === '/receipt') result = authority.receipt(body.device, body.proof);
    else if (action === '/revocation-receipt') result = authority.revoke(body.device, body.proof);
    else if (action === '/enrollment-time' && config.role === 'time') result = authority.enrollmentTime(body.device, body.proof, body.grant, body.boot);
    else if (action === '/time' && config.role === 'time') result = authority.time(body.device, body.proof, body.boot);
    else return Response.json({ error: 'operation_unavailable' }, { status: 404 });
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch { return Response.json({ error: 'authority_request_denied' }, { status: 403, headers: { 'Cache-Control': 'no-store' } }); }
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  try { Deno.addSignalListener(signal, () => { void server.shutdown().finally(() => { closeSync(lock); unlinkSync(lockPath); }); }); } catch { /* SIGTERM unavailable on Windows. SIGINT remains supported. */ }
}
