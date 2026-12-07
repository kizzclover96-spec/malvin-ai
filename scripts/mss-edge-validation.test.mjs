import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// Exercise the real request handlers and HTTP error mapping with a local database double.
const uid = 'synthetic-edge-user';
const sessionId = '12345678-0000-4000-8000-000000000001';
const reads = [];
let row;
const admin = {
  from(table) {
    const read = { table };
    reads.push(read);
    return {
      select(columns) { read.columns = columns; return this; },
      eq(column, value) { read.filter = [column, value]; return this; },
      maybeSingle() { return { data: row, error: null }; },
    };
  },
};
globalThis.edgeFixture = {
  authenticatedUser: () => ({ id: uid }),
  clientsForRequest: () => ({ admin }),
  callRpc: (_request, name) => {
    assert.equal(name, 'mss_resolve_session', 'rejected requests cannot reach a mutation');
    return { sessionId };
  },
};
let handler;
globalThis.Deno = { serve(fn) { handler = fn; }, env: { get() {} } };
const hooks = registerHooks({
  resolve(specifier, context, next) {
    let source;
    if (specifier === '../_shared/rpc.ts') source = 'export const { authenticatedUser, clientsForRequest, callRpc } = globalThis.edgeFixture';
    if (specifier.startsWith('npm:@supabase/supabase-js')) source = 'export function createClient() { throw Error("Unexpected database connection") }';
    return source ? { url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true } : next(specifier, context);
  },
});
await import('../supabase/functions/alex-mss/index.ts');
const verify = handler;
await import('../supabase/functions/alex-mss-authorized-export/index.ts');
const authorizeExport = handler;
hooks.deregister();

test('TOTP verification selects the matching UID-bound projection and rejects expired, stale or blocked rows', async () => {
  const pending = 'mss_totp_pending';
  const future = '2100-01-01T00:00:00Z';
  for (const [table, expires_at, blocked_until, code] of [
    [pending, '2000-01-01T00:00:00Z', null, 'TOTP_UNAVAILABLE'],
    [pending, future, null, 'TOTP_ENROLLMENT_STALE'],
    ['mss_totp_credentials', undefined, future, 'TOTP_UNAVAILABLE'],
  ]) {
    row = { secret_ciphertext: 'fixture-ciphertext', blocked_until };
    if (table === pending) Object.assign(row, { enrollment_id: sessionId, expires_at });
    const action = table === pending ? 'totp_enroll_verify' : 'totp_verify';
    const result = await verify(new Request('https://example.invalid/', {
      method: 'POST', body: JSON.stringify({ action, enrollmentId: 'stale' }),
    }));
    assert.deepEqual(reads.pop(), { table, filter: ['user_id', uid], columns: table === pending
      ? 'enrollment_id,secret_ciphertext,expires_at,blocked_until' : 'secret_ciphertext,blocked_until' });
    assert.equal(result.status, code === 'TOTP_ENROLLMENT_STALE' ? 409 : 403);
    const payload = await result.json();
    assert.equal(payload.code, code);
    assert.ok(!JSON.stringify(payload).includes(row.secret_ciphertext));
  }
});

test('well-framed packages with malformed JSON values fail at manifest validation', async () => {
  for (const value of [null, [], 'invalid', { format: 'anthony-package', unexpected: true }]) {
    const json = Buffer.from(JSON.stringify(value));
    const body = Buffer.alloc(16 + Math.ceil(json.length / 4) * 4);
    body.write('ANTP');
    body.writeUInt16LE(1, 4);
    body.writeUInt32LE(json.length, 8);
    json.copy(body, 16);
    const digest = Buffer.from(await crypto.subtle.digest('SHA-256', body));
    const response = await authorizeExport(new Request('https://example.invalid/', {
      method: 'POST', headers: { 'content-type': 'application/octet-stream',
        'x-alex-mode-id': 'basic', 'x-alex-request-id': sessionId }, body: Buffer.concat([body, digest]),
    }));
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, 'PACKAGE_MANIFEST_REJECTED');
  }
});
