import { createClient } from 'npm:@supabase/supabase-js@2';

const allowedOrigins = (Deno.env.get('MALVIN_ALLOWED_ORIGINS') ?? 'https://malvinai.com,https://www.malvinai.com,http://localhost:5173')
  .split(',').map((item) => item.trim()).filter(Boolean);

export const corsHeaders = (request: Request): HeadersInit => {
  const origin = request.headers.get('origin');
  return {
    'Access-Control-Allow-Origin': origin && allowedOrigins.includes(origin) ? origin : 'null',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-alex-mode-id, x-alex-request-id',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '600',
    'Vary': 'Origin',
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
};

export function json(request: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(request) });
}

export function corsPreflight(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && !allowedOrigins.includes(origin)) return json(request, { error: 'origin_not_allowed' }, 403);
  return new Response('ok', { status: 200, headers: corsHeaders(request) });
}

export function assertOrigin(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && !allowedOrigins.includes(origin)) throw Object.assign(new Error('origin_not_allowed'), { status: 403, code: 'ORIGIN_NOT_ALLOWED' });
}

function configuredKey(singularName: string, pluralName: string) {
  const singular = Deno.env.get(singularName);
  if (singular) return singular;
  const plural = Deno.env.get(pluralName);
  if (!plural) return '';
  try {
    const keys = JSON.parse(plural) as Record<string, unknown>;
    const first = keys.default ?? Object.values(keys)[0];
    return typeof first === 'string' ? first : '';
  } catch { return ''; }
}

/** Create an RLS client only from a short-lived, backend-signed identity token. */
export function clients(internalToken: string) {
  const url = Deno.env.get('SUPABASE_URL');
  const publicKey = configuredKey('SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_PUBLISHABLE_KEYS') || Deno.env.get('SUPABASE_ANON_KEY') || '';
  const secretKey = configuredKey('SUPABASE_SECRET_KEY', 'SUPABASE_SECRET_KEYS') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!url || !publicKey || !secretKey || !internalToken) {
    throw Object.assign(new Error('The secure Supabase account service is not configured.'), { status: 503, code: 'SUPABASE_NOT_CONFIGURED' });
  }
  const user = createClient(url, publicKey, { global: { headers: { Authorization: `Bearer ${internalToken}` } }, auth: { persistSession: false, autoRefreshToken: false } });
  const admin = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  return { user, admin };
}

export async function readJson(request: Request, maxBytes = 24_000): Promise<Record<string, unknown>> {
  const tooLarge = () => Object.assign(new Error('Request is too large.'), { status: 413, code: 'BODY_TOO_LARGE' });
  const invalid = () => Object.assign(new Error('Invalid JSON body.'), { status: 400, code: 'INVALID_JSON' });
  if (Number(request.headers.get('content-length')) > maxBytes) {
    void request.body?.cancel().catch(() => {});
    throw tooLarge();
  }
  if (!request.body) throw invalid();
  const reader = request.body.getReader();
  const bytes = new Uint8Array(maxBytes);
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > maxBytes - length) {
        void reader.cancel().catch(() => {});
        throw tooLarge();
      }
      bytes.set(value, length);
      length += value.byteLength;
    }
  } finally { reader.releaseLock(); }
  let parsed: unknown;
  try { parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length))); }
  catch { throw invalid(); }
  if (!isRecord(parsed)) throw invalid();
  return parsed;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function fail(request: Request, error: unknown) {
  const status = Number((error as { status?: number })?.status) || 500;
  const code = String((error as { code?: string })?.code ?? 'REQUEST_FAILED');
  const message = status >= 500 && code !== 'SUPABASE_NOT_CONFIGURED' ? 'The secure service could not complete this request.' : (error instanceof Error ? error.message : 'Request failed.');
  return json(request, { error: message, code }, status);
}

export function requirePost(request: Request) {
  if (request.method === 'OPTIONS') return corsPreflight(request);
  assertOrigin(request);
  if (request.method !== 'POST') throw Object.assign(new Error('Method not allowed.'), { status: 405, code: 'METHOD_NOT_ALLOWED' });
  return null;
}

export function countMap(input: unknown, maxEntries = 30): Record<string, number> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const result: Record<string, number> = {};
  for (const [key, value] of Object.entries(input).slice(0, maxEntries)) {
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(key) || typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 1_000_000_000) continue;
    result[key] = value;
  }
  return result;
}
