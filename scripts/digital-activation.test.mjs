import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { digitalActivationMessage } from '../src/studio/digitalActivation.ts';

const alexId = '30000000-0000-4000-8000-000000000001';
const requestId = '40000000-0000-4000-8000-000000000001';
const sessionId = '50000000-0000-4000-8000-000000000001';
const calls = [], reads = [];
let authenticated = true, clearance = true, failure, row, access;
globalThis.digitalFixture = {
  authenticatedUser() {
    if (!authenticated) throw Object.assign(new Error('Sign in required.'), { status: 401, code: 'AUTH_REQUIRED' });
    return { id: 'verified-firebase-owner' };
  },
  clientsForRequest() {
    if (!authenticated) throw Error('Unauthenticated database access');
    return { identity: { uid: 'verified-firebase-owner' }, admin: {
      from(table) {
        const query = { table, filters: [] }; reads.push(query);
        return { select() { return this; }, eq(k, v) { query.filters.push([k, v]); return this; },
          maybeSingle() { return { data: table === 'mss_assistant_registry' ? row : access, error: null }; } };
      },
    } };
  },
  callRpc(_request, name, args, service = false) {
    calls.push({ name, args, service });
    if (name === 'mss_resolve_session') return { sessionId };
    if (name === 'mss_authorize_mode') return { authorized: clearance, requirements: [] };
    assert.equal(name, 'mss_activate_digital_assistant');
    if (failure) throw Object.assign(new Error(failure), { status: 403, code: '42501' });
    return { status: 'active', duplicate: false, firstDigitalActivatedAt: '2026-12-19T23:00:00Z', firstActivationKind: 'digital' };
  },
};
let handler;
globalThis.Deno = { serve(fn) { handler = fn; }, env: { get() {} } };
const hooks = registerHooks({ resolve(specifier, context, next) {
  let source;
  if (specifier.endsWith('/rpc.ts')) source = 'export const { authenticatedUser, clientsForRequest, callRpc } = globalThis.digitalFixture';
  if (specifier.startsWith('npm:@supabase/supabase-js')) source = 'export function createClient() { throw Error("Unexpected real database access") }';
  return source ? { url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true } : next(specifier, context);
} });
await import('../supabase/functions/alex-malvin-connect/index.ts');
hooks.deregister();
const send = values => handler(new Request('http://localhost/alex-malvin-connect', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ action: 'activate_digital', alexId, requestId, modeId: 'basic', ...values }),
}));
const reset = () => { calls.length = reads.length = 0; authenticated = clearance = true; failure = row = access = undefined; };

test('real Connect handler activates text-only identity using verified owner and resolved MSS session', async () => {
  reset();
  const response = await send({ userId: 'forged-owner', sessionId: 'forged-session', voicePack: null });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, 'active');
  assert.deepEqual(calls, [
    { name: 'mss_resolve_session', args: undefined, service: false },
    { name: 'mss_authorize_mode', args: { p_mode_id: 'basic', p_session_id: sessionId, p_scope: 'export' }, service: false },
    { name: 'mss_activate_digital_assistant', args: { p_user_id: 'verified-firebase-owner', p_session_id: sessionId, p_assistant_id: alexId, p_request_id: requestId, p_mode_id: 'basic' }, service: true },
  ]);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('unauthenticated activation and status are rejected before database use', async () => {
  for (const action of ['activate_digital', 'activation_status']) {
    reset(); authenticated = false;
    assert.equal((await send({ action })).status, 401);
    assert.deepEqual(calls, []); assert.deepEqual(reads, []);
  }
});

test('missing clearance never invokes trusted activation and exposes actionable security requirements', async () => {
  reset(); clearance = false;
  const response = await send({});
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, 'MSS_CLEARANCE_REQUIRED');
  assert.equal(calls.some(call => call.service), false);
});

test('malformed identity, request, and mode fail before authorization', async () => {
  for (const patch of [{ alexId: '' }, { requestId: null }, { requestId: 'a'.repeat(36) }, { modeId: 'untrusted' }]) {
    reset(); assert.equal((await send(patch)).status, 400); assert.deepEqual(calls, []);
  }
});

test('server restrictions propagate without optimistic activation', async () => {
  for (const code of ['assistant_identity_not_owned','stale_or_missing_mode_clearance','assistant_creation_limit','account_restricted','digital_activation_restricted']) {
    reset(); failure = code;
    const response = await send({});
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error, code);
    assert.notEqual(digitalActivationMessage(new Error(code)), code);
  }
});

test('status is derived only from owner-filtered server rows including digital restrictions', async () => {
  reset(); row = { status: 'active', first_digital_activated_at: '2026-12-19', first_activation_kind: 'digital' }; access = { status: 'suspended' };
  const response = await send({ action: 'activation_status', status: 'draft', userId: 'forged-owner' });
  const result = await response.json();
  assert.equal(result.status, 'active'); assert.equal(result.digitalAccessStatus, 'suspended');
  assert.equal(result.firstActivationKind, 'digital');
  assert.deepEqual(reads.map(read => read.filters), [
    [['assistant_id', alexId], ['user_id', 'verified-firebase-owner']],
    [['alex_id', alexId], ['user_id', 'verified-firebase-owner']],
  ]);
  assert.deepEqual(calls, []);
});

test('missing registry identity remains not registered', async () => {
  reset(); const response = await send({ action: 'activation_status' });
  assert.equal((await response.json()).status, 'not_registered');
});
