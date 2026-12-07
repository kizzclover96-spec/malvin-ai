// Local harness for the ten production Studio Edge entry points. Start via local-account-edge.ps1.
import { importJWK, SignJWT } from 'npm:jose@6.2.2';
import { createInternalSupabaseToken } from '../supabase/functions/_shared/internal-jwt.ts';

const host = '127.0.0.1';
const routesOnly = Deno.args[0] === 'routes';
const origin = Deno.args[0] === 'serve' ? 'http://127.0.0.1:3101' : 'http://127.0.0.1:3111';
const accountPath = '/functions/v1/alex-account-status';
const studioOrigins = ['http://127.0.0.1:5173', 'http://localhost:5173'];
const checksOnly = Deno.args[0] === 'check';
let refreshLocalCredentials: (() => Promise<void>) | undefined;

async function configure() {
  const dir = Deno.env.get('LOCALAPPDATA') + '/Malvin/IntegrationTest/';
  const read = async (name: string) => JSON.parse((await Deno.readTextFile(dir + name)).replace(/^\uFEFF/, ''));
  const key = await read('test-private.jwk.json');
  const jwks = await read('test-public.jwks.json');
  if (key?.kty !== 'EC' || key.crv !== 'P-256' || typeof key.d !== 'string' ||
      typeof key.kid !== 'string' || !key.kid || !Array.isArray(jwks?.keys) ||
      !jwks.keys.some((k: JsonWebKey & { kid?: string }) => k.kid === key.kid && !k.d &&
        k.kty === key.kty && k.crv === key.crv && k.x === key.x && k.y === key.y)) {
    throw Error('Temporary key pair mismatch');
  }
  const signingKey = await importJWK(key, 'ES256');
  const token = (role: 'anon' | 'service_role') => new SignJWT({ role })
    .setProtectedHeader({ alg: 'ES256', kid: key.kid, typ: 'JWT' }).setAudience('authenticated')
    .setIssuedAt().setExpirationTime('1h').sign(signingKey);
  Deno.env.set('SUPABASE_URL', origin);
  let expiresAt = 0;
  let refresh: Promise<void> | undefined;
  refreshLocalCredentials = () => {
    if (Date.now() < expiresAt) return Promise.resolve();
    return refresh ??= (async () => {
      Deno.env.set('SUPABASE_PUBLISHABLE_KEY', await token('anon'));
      Deno.env.set('SUPABASE_SECRET_KEY', await token('service_role'));
      expiresAt = Date.now() + 50 * 60_000;
    })().finally(() => { refresh = undefined; });
  };
  await refreshLocalCredentials();
  Deno.env.set('MALVIN_SUPABASE_JWT_PRIVATE_JWK', JSON.stringify(key));
  // Only an explicitly local file may supply persistent MSS cryptographic keys.
  let secrets: Record<string, unknown> = {};
  try { secrets = await read('mss-local-secrets.json'); }
  catch (error) { if (!(error instanceof Deno.errors.NotFound)) throw error; }
  for (const name of ['MSS_TOTP_ENCRYPTION_KEY', 'MSS_RECOVERY_HASH_SECRET', 'MSS_CAPTCHA_HASH_SECRET', 'MSS_IP_HASH_SECRET']) {
    const value = secrets[name];
    if (typeof value === 'string' && value.length >= 32) Deno.env.set(name, value);
    console.log(name, Deno.env.get(name) ? 'configured' : 'unavailable');
  }
}

function endToEndHeaders(original: Headers) {
  const headers = new Headers(original);
  const hop = (headers.get('connection') ?? '').split(',').map(h => h.trim()).filter(Boolean);
  for (const name of [...hop, 'connection','keep-alive','proxy-authenticate','proxy-authorization',
    'proxy-connection','te','trailer','transfer-encoding','upgrade','host']) headers.delete(name);
  return headers;
}

async function forward(req: Request, url: URL) {
  const upstream = new URL('http://127.0.0.1:3100');
  upstream.pathname = url.pathname.slice('/rest/v1'.length) || '/';
  upstream.search = url.search;
  const headers = endToEndHeaders(req.headers);
  headers.set('accept-encoding', 'identity');
  try {
    const r = await fetch(upstream, {
      method: req.method, headers, body: req.body, redirect: 'manual', signal: AbortSignal.timeout(30000),
    });
    return new Response(r.body, { status: r.status, statusText: r.statusText, headers: endToEndHeaders(r.headers) });
  } catch { return new Response('Local PostgREST unavailable', { status: 502 }); }
}

// Capture each production entry point's handler before opening the shared listener.
const entries = {
  'alex-account-status': () => import('../supabase/functions/alex-account-status/index.ts'),
  'alex-admin-analytics': () => import('../supabase/functions/alex-admin-analytics/index.ts'),
  'alex-admin-update-policy': () => import('../supabase/functions/alex-admin-update-policy/index.ts'),
  'alex-cloud-chat': () => import('../supabase/functions/alex-cloud-chat/index.ts'),
  'alex-mss': () => import('../supabase/functions/alex-mss/index.ts'),
  'alex-mss-authorized-export': () => import('../supabase/functions/alex-mss-authorized-export/index.ts'),
  'alex-save-config': () => import('../supabase/functions/alex-save-config/index.ts'),
  'alex-set-analytics-consent': () => import('../supabase/functions/alex-set-analytics-consent/index.ts'),
  'alex-submit-analytics': () => import('../supabase/functions/alex-submit-analytics/index.ts'),
  'alex-vin-usage': () => import('../supabase/functions/alex-vin-usage/index.ts'),
};

type Handler = (request: Request) => Promise<Response>;
async function start() {
  const descriptor = Object.getOwnPropertyDescriptor(Deno, 'serve')!;
  const handlers = new Map<string, Handler>();
  try {
    for (const [name, load] of Object.entries(entries)) {
      const path = '/functions/v1/' + name;
      Object.defineProperty(Deno, 'serve', { configurable: true, value: (handler: Handler) => {
        if (typeof handler !== 'function' || handlers.has(path)) throw Error('Invalid Edge entry point: ' + name);
        handlers.set(path, handler);
      } });
      await load();
      if (!handlers.has(path)) throw Error('Missing Edge handler: ' + name);
    }
  } finally { Object.defineProperty(Deno, 'serve', descriptor); }

  return Deno.serve({ hostname: host, port: Number(new URL(origin).port), onListen() {} }, async (req, info) => {
    const url = new URL(req.url);
    const caller = req.headers.get('origin');
    if (url.origin !== origin || (caller && !studioOrigins.includes(caller) && caller !== origin)) {
      return new Response(null, { status: 403 });
    }
    const handler = handlers.get(url.pathname);
    if (handler) {
      await refreshLocalCredentials?.();
      // Supply the trusted gateway header from the actual loopback connection.
      const headers = new Headers(req.headers);
      headers.set('cf-connecting-ip', info.remoteAddr.hostname);
      const response = await handler(new Request(req, { headers }));
      if (response.status >= 400 && response.headers.get('content-type')?.includes('application/json')) {
        const body = await response.clone().json().catch(() => ({}));
        // Never log tokens, UIDs, payloads, CAPTCHA answers or database messages.
        console.log(url.pathname.split('/').pop(), response.status,
          typeof body.code === 'string' && /^[A-Za-z0-9_]{1,60}$/.test(body.code) ? body.code : 'REQUEST_FAILED');
      }
      return response;
    }
    if (!routesOnly && (url.pathname === '/rest/v1' || url.pathname.startsWith('/rest/v1/'))) return forward(req, url);
    return new Response(null, { status: 404 });
  });
}

async function routeChecks() {
  let failed = 0;
  for (const name of Object.keys(entries)) {
    const url = origin + '/functions/v1/' + name;
    const res = await fetch(url, { method: 'OPTIONS', headers: { Origin: studioOrigins[0],
      'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,apikey,content-type' } });
    const ok = res.status === 200 && res.headers.get('access-control-allow-origin') === studioOrigins[0]
      && res.headers.get('access-control-allow-methods')?.includes('POST')
      && res.headers.get('access-control-allow-headers')?.includes('apikey');
    await res.body?.cancel();
    console.log(ok ? 'PASS' : 'FAIL', 'HTTP', res.status, name, 'preflight');
    if (!ok) failed++;
  }
  const save = await fetch(origin + '/functions/v1/alex-save-config', { method: 'POST',
    headers: { Origin: studioOrigins[0], 'Content-Type': 'application/json' }, body: '{}' });
  const denied = save.status === 401 && save.headers.get('access-control-allow-origin') === studioOrigins[0]
    && (await save.json()).code === 'AUTH_REQUIRED';
  console.log(denied ? 'PASS' : 'FAIL', 'HTTP', save.status, 'save-config reached actual authorization');
  if (!denied) failed++;
  const foreign = await fetch(origin + accountPath, { method: 'OPTIONS', headers: { Origin: 'https://example.invalid' } });
  const blocked = foreign.status === 403 && !foreign.headers.has('access-control-allow-origin');
  await foreign.body?.cancel();
  console.log(blocked ? 'PASS' : 'FAIL', 'HTTP', foreign.status, 'unapproved origin');
  return failed + (blocked ? 0 : 1);
}

async function checks() {
  const now = Math.floor(Date.now() / 1000);
  const synthetic = await createInternalSupabaseToken({
    uid: 'local-check-' + crypto.randomUUID(), email: null, displayName: null, emailVerified: false,
    issuer: 'https://securetoken.google.com/malvin-df21d', issuedAt: now, authTime: now,
    signInProvider: 'password', firebaseClaims: { sign_in_provider: 'password' },
  });
  const { clients } = await import('../supabase/functions/_shared/http.ts');
  const { admin, user } = clients(synthetic);
  const policies = await user.rpc('mss_get_mode_policies');
  const age = await admin.rpc('mav_age_eligible', { p_user_id: 'local-integration-probe', p_minimum_age: 16 });
  const refused = await user.rpc('mav_age_eligible', { p_user_id: 'local-integration-probe', p_minimum_age: 16 });
  let failed = 0;
  const report = (label: string, status: number, ok: boolean) => {
    console.log(`${ok ? 'PASS' : 'FAIL'} HTTP ${status}  ${label}`);
    if (!ok) failed++;
  };
  report('SDK authenticated policy RPC through router', policies.status,
    policies.status === 200 && Array.isArray(policies.data) && policies.data.some(p => p.modeId === 'basic'));
  report('SDK service-only read through router', age.status, age.status === 200 && typeof age.data === 'boolean');
  report('SDK user denied same service-only read', refused.status, refused.status === 403 && refused.error?.code === '42501');
  for (const [label, bearer] of [['missing', ''], ['malformed', 'broken'], ['wrong signing algorithm (local ES256)', synthetic]]) {
    const res = await fetch(origin + accountPath, {
      method: 'POST', headers: bearer ? { Authorization: 'Bearer ' + bearer } : {},
      redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    const body = await res.json().catch(() => null);
    report(label + ' Firebase token', res.status, res.status === 401 && body?.code === 'AUTH_REQUIRED');
  }
  return failed;
}

try {
  // Never inherit cloud provider credentials or the host's Supabase/MSS settings.
  for (const name of ['GEMINI_API_KEY', 'GEMINI_MODEL', 'MSS_TOTP_ENCRYPTION_KEY', 'MSS_RECOVERY_HASH_SECRET',
    'MSS_CAPTCHA_HASH_SECRET', 'MSS_IP_HASH_SECRET', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY',
    'SUPABASE_SECRET_KEY', 'MALVIN_SUPABASE_JWT_PRIVATE_JWK']) Deno.env.delete(name);
  Deno.env.set('MALVIN_ALLOWED_ORIGINS', studioOrigins.join(','));
  if (!routesOnly) await configure();
  const server = await start();
  try {
    if (routesOnly) Deno.exitCode = (await routeChecks()) ? 1 : 0;
    else if (checksOnly) Deno.exitCode = ((await routeChecks()) + (await checks())) ? 1 : 0;
    else {
      console.log('Local Studio Edge Functions ready at ' + origin + ' (local API keys renew before expiry; Ctrl+C to stop)');
      await server.finished;
    }
  } finally { if (checksOnly || routesOnly) await server.shutdown(); }
} catch (error) {
  // Never emit exceptions containing request headers, key material or JWTs.
  console.error('Local harness failed. Check key files, cached dependencies, permissions and ports 3100/3101.',
    error instanceof Error ? error.name : '');
  Deno.exitCode = 1;
}
