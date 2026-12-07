import { importX509, jwtVerify, type JWTVerifyGetKey } from 'npm:jose@6.2.2';

export const FIREBASE_PROJECT_ID = 'malvin-df21d';
const FIREBASE_ISSUER = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
const CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const MAX_CERT_CACHE_MS = 60 * 60 * 1000;
const MIN_CERT_CACHE_MS = 60 * 1000;
const REFRESH_COOLDOWN_MS = 30_000;
const CLOCK_TOLERANCE_SECONDS = 30;

export interface FirebaseIdentity {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
  issuer: string;
  issuedAt: number;
  authTime: number;
  signInProvider: string;
  firebaseClaims: Record<string, unknown>;
}

type CachedCertificates = { expiresAt: number; certificates: Record<string, string> };
let cachedCertificates: CachedCertificates | null = null;
let refreshInFlight: Promise<CachedCertificates> | null = null;
let nextRefreshAt = 0;

function authError(message = 'A valid non-anonymous Firebase session is required.', status = 401) {
  return Object.assign(new Error(message), { status, code: status === 401 ? 'AUTH_REQUIRED' : 'FIREBASE_KEYS_UNAVAILABLE' });
}

async function loadCertificates(force = false): Promise<CachedCertificates> {
  if (!force && cachedCertificates && cachedCertificates.expiresAt > Date.now()) return cachedCertificates;
  if (refreshInFlight) return refreshInFlight;
  // One refresh attempt per cooldown per isolate, including unsuccessful attempts.
  if (Date.now() < nextRefreshAt) {
    if (cachedCertificates && cachedCertificates.expiresAt > Date.now()) return cachedCertificates;
    throw authError('Firebase token verification is temporarily unavailable.', 503);
  }
  nextRefreshAt = Date.now() + REFRESH_COOLDOWN_MS;
  refreshInFlight = (async () => {
    let response: Response;
    try { response = await fetch(CERTS_URL, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(5_000) }); }
    catch { throw authError('Firebase token verification is temporarily unavailable.', 503); }
    if (!response.ok) throw authError('Firebase token verification is temporarily unavailable.', 503);
    const data: unknown = await response.json().catch(() => null);
    if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).length === 0) {
      throw authError('Firebase signing keys could not be loaded.', 503);
    }
    const certificates: Record<string, string> = Object.create(null);
    for (const [kid, pem] of Object.entries(data)) {
      if (typeof pem !== 'string' || !pem) throw authError('Firebase signing keys could not be loaded.', 503);
      certificates[kid] = pem;
    }
    const maxAge = response.headers.get('cache-control')?.match(/max-age=(\d+)/i)?.[1];
    const cacheMs = maxAge ? Math.min(MAX_CERT_CACHE_MS, Math.max(MIN_CERT_CACHE_MS, Number(maxAge) * 1000)) : MIN_CERT_CACHE_MS;
    cachedCertificates = { certificates, expiresAt: Date.now() + cacheMs };
    return cachedCertificates;
  })().finally(() => { refreshInFlight = null; });
  return refreshInFlight;
}

async function signingKey(kid: string) {
  let certs = await loadCertificates();
  let pem = certs.certificates[kid];
  if (!pem) {
    certs = await loadCertificates(true);
    pem = certs.certificates[kid];
  }
  if (!pem) throw authError();
  try { return await importX509(pem, 'RS256'); }
  catch { throw authError('Firebase signing key is invalid.', 503); }
}

const firebaseKeyResolver: JWTVerifyGetKey = async (header) => {
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) throw authError();
  return signingKey(header.kid);
};

export async function verifyFirebaseToken(token: string, nowSeconds = Math.floor(Date.now() / 1000)): Promise<FirebaseIdentity> {
  if (typeof token !== 'string' || token.length > 12_000 || token.split('.').length !== 3) throw authError();
  let payload;
  try {
    ({ payload } = await jwtVerify(token, firebaseKeyResolver, {
      algorithms: ['RS256'], issuer: FIREBASE_ISSUER, audience: FIREBASE_PROJECT_ID,
      requiredClaims: ['exp', 'iat', 'sub', 'iss', 'aud', 'auth_time'],
      clockTolerance: CLOCK_TOLERANCE_SECONDS, maxTokenAge: '1 hour', currentDate: new Date(nowSeconds * 1000),
    }));
  } catch (error) {
    if ((error as { status?: number }).status === 503) throw error;
    throw authError();
  }

  const uid = payload.sub;
  const issuedAt = payload.iat;
  const authTime = payload.auth_time;
  const expiresAt = payload.exp;
  const firebase = payload.firebase && typeof payload.firebase === 'object' ? payload.firebase as Record<string, unknown> : {};
  const signInProvider = typeof firebase.sign_in_provider === 'string' ? firebase.sign_in_provider : '';
  if (typeof uid !== 'string' || !uid || uid.length > 128 || /[\u0000-\u0020]/.test(uid)
    || !validTimestamp(issuedAt) || issuedAt > nowSeconds + CLOCK_TOLERANCE_SECONDS
    || !validTimestamp(expiresAt) || expiresAt <= issuedAt
    || !validTimestamp(authTime) || authTime >= expiresAt
    || authTime > Math.min(issuedAt, nowSeconds) + CLOCK_TOLERANCE_SECONDS
    || !signInProvider || signInProvider === 'anonymous'
    || payload.iss !== FIREBASE_ISSUER || payload.aud !== FIREBASE_PROJECT_ID) throw authError();

  return {
    uid,
    email: typeof payload.email === 'string' ? payload.email : null,
    emailVerified: payload.email_verified === true,
    displayName: typeof payload.name === 'string' ? payload.name.slice(0, 160) : null,
    issuer: FIREBASE_ISSUER,
    issuedAt,
    authTime,
    signInProvider,
    firebaseClaims: firebase,
  };
}

function validTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export async function firebaseIdentityFromRequest(request: Request, nowSeconds?: number) {
  const authorization = request.headers.get('authorization') ?? '';
  const match = /^Bearer\s+([^\s]+)$/i.exec(authorization);
  if (!match) throw authError();
  return verifyFirebaseToken(match[1], nowSeconds);
}
