import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { generateKeyPair, SignJWT } from 'jose';

// Use real JOSE signing and verification with a local key. Substitute the
// certificate-to-key conversion and the network/database boundaries only.
const keys = await generateKeyPair('RS256');
const uid = 'fixture-firebase-uid';
let provisioned;
const admin = { rpc: async () => ({ data: provisioned, error: null }) };
globalThis.authFixture = { publicKey: keys.publicKey, uid, admin };
globalThis.Deno = { env: { get() {} } };
const hooks = registerHooks({
  resolve(spec, ctx, next) {
    let source;
    if (spec === 'npm:jose@6.2.2') source = `export { jwtVerify } from '${import.meta.resolve('jose')}';
      export const importX509 = () => globalThis.authFixture.publicKey;`;
    if (spec.startsWith('npm:@supabase/supabase-js')) source = 'export const createClient = () => globalThis.authFixture.admin;';
    if (ctx.parentURL?.endsWith('/rpc.ts') && spec === './firebase-auth.ts') source = 'export const firebaseIdentityFromRequest = () => ({uid:globalThis.authFixture.uid});';
    if (ctx.parentURL?.endsWith('/rpc.ts') && spec === './internal-jwt.ts') source = 'export const createInternalSupabaseToken = () => "fixture";';
    return source ? { url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true } : next(spec, ctx);
  },
});
const { verifyFirebaseToken } = await import('../supabase/functions/_shared/firebase-auth.ts');
const { readJson } = await import('../supabase/functions/_shared/http.ts');
const { authenticatedUser, clientsForRequest } = await import('../supabase/functions/_shared/rpc.ts');
hooks.deregister();

test('Firebase requires signed, consistently dated claims and bounds certificate refreshes', async (t) => {
  let millis = 1800000000000;
  t.mock.method(Date, 'now', () => millis);
  const now = millis / 1000;
  const base = { sub: uid, iss: 'https://securetoken.google.com/malvin-df21d', aud: 'malvin-df21d',
    auth_time: now - 60, iat: now, exp: now + 3600, firebase: { sign_in_provider: 'password' } };
  const sign = (claims, kid = 'first') => new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid }).sign(keys.privateKey);
  const verify = async (claims, kid) => verifyFirebaseToken(await sign(claims, kid));
  let published = { first: 'first certificate' };
  let fetches = 0;
  let unavailable = false;
  let fetchAborted = false;
  t.mock.method(globalThis, 'fetch', async (_url, { signal }) => {
    fetches++;
    if (unavailable) {
      // Exercise the real abort signal without relying on an external server.
      await new Promise((_, reject) => {
        const timer = setTimeout(() => reject(Error('timeout signal missing')), 7000);
        signal.addEventListener('abort', () => { fetchAborted = true; clearTimeout(timer); reject(signal.reason); }, { once: true });
      });
    }
    return Response.json(published, { headers: { 'cache-control': 'max-age=3600' } });
  });
  assert.equal((await verify(base)).uid, uid);
  const denied = { status: 401, code: 'AUTH_REQUIRED' };
  for (const claim of ['exp','iat','auth_time','iss','aud','sub']) {
    const incomplete = { ...base };
    delete incomplete[claim];
    await assert.rejects(verify(incomplete), denied);
  }
  for (const claim of ['iat','exp','auth_time']) {
    for (const value of [String(now), null, -1, now + 0.5]) {
      await assert.rejects(verify({ ...base, [claim]: value }), denied);
    }
  }
  for (const overrides of [{ exp: now }, { auth_time: now + 31 }, { iat: now + 31 },
    { exp: now - 31, iat: now - 120 }, { iat: now - 3700, auth_time: now - 3800 },
    { firebase: { sign_in_provider: 'anonymous' } }, { aud: 'wrong' }, { iss: 'wrong' }]) {
    await assert.rejects(verify({ ...base, ...overrides }), denied);
  }
  assert.equal((await verify({ ...base, auth_time: now + 30 })).uid, uid);
  // Isolate the auth_time-versus-iat check from the future-clock check.
  await assert.rejects(verify({ ...base, iat: now - 90, auth_time: now - 59 }), denied);
  assert.equal((await verify({ ...base, iat: now - 90, auth_time: now - 60 })).uid, uid);
  for (const kid of ['unknown','unknown','other','toString']) await assert.rejects(verify(base, kid), denied);
  assert.equal(fetches, 1);
  millis += 31000;
  published = { second: 'second certificate' };
  const rotated = await sign(base, 'second');
  await Promise.all(Array.from({ length: 8 }, () => verifyFirebaseToken(rotated)));
  assert.equal(fetches, 2);
  await assert.rejects(verify(base), denied);
  millis += 3600001;
  unavailable = true;
  const outage = { status: 503, code: 'FIREBASE_KEYS_UNAVAILABLE' };
  const fresh = { ...base, iat: Math.floor(millis / 1000), exp: Math.floor(millis / 1000) + 3600 };
  await assert.rejects(verify(fresh, 'second'), outage);
  assert.equal(fetchAborted, true);
  await assert.rejects(verify(fresh, 'second'), outage);
  assert.equal(fetches, 3);
});

test('readJson counts streamed bytes, cancels oversized bodies and requires a JSON object', async () => {
  const json = '{"name":"é"}';
  const bytes = new TextEncoder().encode(json);
  function stream(header) {
    let offset = 0, cancelled = false;
    const body = new ReadableStream({
      pull(c) { if (offset === bytes.length) c.close(); else c.enqueue(bytes.slice(offset, ++offset)); },
      cancel() { cancelled = true; },
    }, { highWaterMark: 0 });
    return { request: new Request('https://example.invalid/', { method: 'POST', body, duplex: 'half',
      headers: header ? { 'content-length': header } : {} }), state: () => ({ offset, cancelled }) };
  }
  assert.deepEqual(await readJson(stream().request, bytes.length), { name: 'é' });
  for (const header of ['999', '1', undefined]) {
    const s = stream(header);
    await assert.rejects(readJson(s.request, 4), { status: 413, code: 'BODY_TOO_LARGE' });
    assert.deepEqual(s.state(), { cancelled: true, offset: header === '999' ? 0 : 5 });
  }
  for (const body of ['', 'null', '[]', '"str"', '42', 'true', '{', Uint8Array.of(0xff)]) {
    const request = new Request('https://example.invalid/', { method: 'POST', body });
    await assert.rejects(readJson(request), { status: 400, code: 'INVALID_JSON' });
  }
});

test('provisioning binds the backend profile to the verified UID before allowing any account access', async (t) => {
  t.mock.method(Deno.env, 'get', () => 'fixture');
  const request = () => new Request('https://example.invalid/');
  const valid = { firebase_uid: uid, email: null, display_name: null, email_verified: false,
    account_created_at: '2026-01-01T00:00:00Z', last_sign_in_at: '2026-01-01T00:00:00Z',
    restrictions: [], account_status: 'active', created: false };
  provisioned = valid;
  assert.equal((await authenticatedUser(request())).id, uid);
  for (const status of ['restricted','disabled']) {
    provisioned = { ...valid, account_status: status };
    assert.equal((await authenticatedUser(request(), { allowRestricted: true })).account.account_status, status);
    await assert.rejects(clientsForRequest(request()), { status: 403, code: 'ACCOUNT_RESTRICTED' });
  }
  for (const changes of [{ firebase_uid: 'another-user' }, { account_status: 'unknown' },
    { account_status: null }, { email_verified: 'true' }, { restrictions: [3] }, { created: undefined },
    { last_sign_in_at: 'invalid' }, { email: 123 }, { display_name: false }]) {
    provisioned = { ...valid, ...changes };
    await assert.rejects(authenticatedUser(request(), { allowRestricted: true }), { status: 503, code: 'MALVIN_ACCOUNT_UNAVAILABLE' });
  }
});
