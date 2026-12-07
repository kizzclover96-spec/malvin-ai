import { importJWK, SignJWT, type JWTPayload } from 'npm:jose@6.2.2';
import type { FirebaseIdentity } from './firebase-auth.ts';

let importedKey: Promise<CryptoKey> | null = null;
let cachedKeyId = '';

async function signingKey() {
  const raw = Deno.env.get('MALVIN_SUPABASE_JWT_PRIVATE_JWK');
  if (!raw) throw Object.assign(new Error('Backend identity signing is not configured.'), { status: 503, code: 'IDENTITY_SIGNING_NOT_CONFIGURED' });
  if (importedKey && cachedKeyId === raw) return importedKey;
  importedKey = (async () => {
    let jwk: JsonWebKey & { kid?: string; kty?: string; crv?: string; d?: string };
    try { jwk = JSON.parse(raw); } catch { throw Object.assign(new Error('Backend identity signing is not configured.'), { status: 503, code: 'IDENTITY_SIGNING_NOT_CONFIGURED' }); }
    if (jwk.kty !== 'EC' || jwk.crv !== 'P-256' || typeof jwk.d !== 'string' || typeof jwk.kid !== 'string' || !jwk.kid) {
      throw Object.assign(new Error('The active Supabase signing key is not a valid ES256 private key.'), { status: 503, code: 'IDENTITY_SIGNING_NOT_CONFIGURED' });
    }
    try { return await importJWK(jwk, 'ES256') as CryptoKey; }
    catch { throw Object.assign(new Error('The active Supabase signing key could not be loaded.'), { status: 503, code: 'IDENTITY_SIGNING_NOT_CONFIGURED' }); }
  })();
  cachedKeyId = raw;
  return importedKey;
}

export async function createInternalSupabaseToken(identity: FirebaseIdentity, nowSeconds = Math.floor(Date.now() / 1000)) {
  const raw = Deno.env.get('MALVIN_SUPABASE_JWT_PRIVATE_JWK');
  if (!raw) throw Object.assign(new Error('Backend identity signing is not configured.'), { status: 503, code: 'IDENTITY_SIGNING_NOT_CONFIGURED' });
  let jwk: { kid?: string };
  try { jwk = JSON.parse(raw); } catch { throw Object.assign(new Error('Backend identity signing is not configured.'), { status: 503, code: 'IDENTITY_SIGNING_NOT_CONFIGURED' }); }
  const key = await signingKey();
  const claims: JWTPayload = {
    role: 'authenticated',
    aud: 'authenticated',
    iss: identity.issuer,
    auth_time: identity.authTime,
    firebase: identity.firebaseClaims,
    provider: identity.signInProvider,
    email_verified: identity.emailVerified,
  };
  if (identity.email) claims.email = identity.email;
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'ES256', kid: jwk.kid, typ: 'JWT' })
    .setSubject(identity.uid)
    .setIssuedAt(nowSeconds)
    .setExpirationTime(nowSeconds + 180)
    .sign(key);
}
