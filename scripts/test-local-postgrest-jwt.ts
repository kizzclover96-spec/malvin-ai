import { base64url, generateKeyPair, importJWK, jwtVerify, SignJWT } from 'npm:jose@6.2.2';
import { createInternalSupabaseToken } from '../supabase/functions/_shared/internal-jwt.ts';

const origin = 'http://127.0.0.1:3100';
const uid = 'firebase:local-postgrest-' + crypto.randomUUID();
const now = Math.floor(Date.now() / 1000);
const identity = {
  uid, issuer: 'https://securetoken.google.com/malvin-df21d', email: null,
  emailVerified: false, displayName: null, issuedAt: now, authTime: now,
  signInProvider: 'password', firebaseClaims: { sign_in_provider: 'password' },
};

function record(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

async function tokens() {
  const local = Deno.env.get('LOCALAPPDATA');
  if (!local) throw Error('LOCALAPPDATA is required');
  const dir = local + '/Malvin/IntegrationTest/';
  const read = async (name: string): Promise<unknown> =>
    JSON.parse((await Deno.readTextFile(dir + name)).replace(/^\uFEFF/, ''));
  const key = await read('test-private.jwk.json');
  const jwks = await read('test-public.jwks.json');
  if (!record(key) || key.kty !== 'EC' || key.crv !== 'P-256' ||
      typeof key.d !== 'string' || typeof key.kid !== 'string' || !key.kid ||
      !record(jwks) || !Array.isArray(jwks.keys)) throw Error('Invalid local key files');
  const matches = jwks.keys.filter((k: unknown) => record(k) && !('d' in k) &&
    k.kty === key.kty && k.crv === key.crv && k.kid === key.kid && k.x === key.x && k.y === key.y);
  if (matches.length !== 1) throw Error('Local keys do not match');

  // The actual signer reads its key from this process environment.
  Deno.env.set('MALVIN_SUPABASE_JWT_PRIVATE_JWK', JSON.stringify(key));
  let valid: string, expired: string;
  try {
    valid = await createInternalSupabaseToken(identity, now);
    expired = await createInternalSupabaseToken({ ...identity, authTime: now - 900, issuedAt: now - 900 }, now - 900);
  } finally { Deno.env.delete('MALVIN_SUPABASE_JWT_PRIVATE_JWK'); }
  const { payload } = await jwtVerify(valid, await importJWK(matches[0], 'ES256'), {
    algorithms: ['ES256'], audience: 'authenticated', issuer: identity.issuer,
  });
  if (payload.sub !== uid || payload.role !== 'authenticated') throw Error('Unexpected signed identity');

  const header = { alg: 'ES256', kid: key.kid, typ: 'JWT' };
  const parts = valid.split('.');
  const signature = base64url.decode(parts[2]);
  signature[0] ^= 1;
  const damaged = [parts[0], parts[1], base64url.encode(signature)].join('.');
  const wrongAudience = await new SignJWT({ ...payload, aud: 'local-wrong-audience' })
    .setProtectedHeader(header).sign(await importJWK(key, 'ES256'));
  // Same kid and claims isolate the signature check. This negative-control key lives only in memory.
  const unrelated = await new SignJWT(payload).setProtectedHeader(header)
    .sign((await generateKeyPair('ES256')).privateKey);
  return { valid, expired, damaged, wrongAudience, unrelated };
}

type Reply = { status: number; body: unknown };
async function request(path: string, token?: string): Promise<Reply> {
  const response = await fetch(origin + path, {
    method: 'GET', redirect: 'error', signal: AbortSignal.timeout(5000),
    headers: token ? { Authorization: 'Bearer ' + token } : {},
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}
const policies = '/rpc/mss_get_mode_policies';
const policySuccess = (r: Reply) => r.status === 200 && Array.isArray(r.body) &&
  r.body.some((p: unknown) => record(p) && p.modeId === 'basic' && typeof p.policyVersion === 'number');
const jwtRejected = (r: Reply) => r.status === 401 && record(r.body) &&
  (r.body.code === 'PGRST301' || r.body.code === 'PGRST303');
const denied = (status: number) => (r: Reply) =>
  r.status === status && record(r.body) && r.body.code === '42501';

async function run() {
  const t = await tokens();
  let passed = 0, failed = 0, limited = 0;
  async function check(name: string, path: string, token: string | undefined, accept: (r: Reply) => boolean, partial = false) {
    let status = 'no HTTP response', result = 'FAIL';
    try {
      const reply = await request(path, token);
      status = 'HTTP ' + reply.status;
      if (accept(reply)) result = partial ? 'PARTIAL' : 'PASS';
    } catch { /* Report only status, never request headers, tokens or server error text. */ }
    if (result === 'PASS') passed++; else if (result === 'PARTIAL') limited++; else failed++;
    console.log(`${result} | ${status} | ${name}`);
  }
  await check('1. Internal ES256 JWT accepted by protected policy RPC', policies, t.valid, policySuccess);
  await check('2. Damaged signature rejected', policies, t.damaged, jwtRejected);
  await check('3. Expired JWT rejected', policies, t.expired, jwtRejected);
  await check('4. Incorrect audience rejected', policies, t.wrongAudience, jwtRejected);
  await check('5. Unrelated signing key rejected', policies, t.unrelated, jwtRejected);
  await check('6. Malformed JWT rejected', policies, 'malformed', jwtRejected);
  await check('7. Authenticated RPC and nonempty subject confirmed on success; exact UID verified locally only',
    policies, t.valid, policySuccess, true);
  await check('8. Anonymous caller denied protected policy RPC', policies, undefined, denied(401));
  // Stable SELECT-only helper. PUBLIC, anon and authenticated lack EXECUTE.
  await check('9. Authenticated caller denied backend-only age RPC',
    '/rpc/mav_age_eligible?p_minimum_age=16&p_user_id=' + encodeURIComponent(uid), t.valid, denied(403));
  console.log(`Summary: ${passed} passed, ${failed} failed, ${limited} partial out of 9.`);
  Deno.exitCode = failed ? 1 : limited ? 2 : 0;
}

try { await run(); }
catch {
  console.error('SETUP FAILED before HTTP tests. Check local Deno permissions, temporary P-256 key files and matching kid.');
  Deno.exitCode = 1;
}
