const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function encodeBase32(bytes: Uint8Array) {
  let bits = 0, value = 0, out = '';
  for (const byte of bytes) { value = (value << 8) | byte; bits += 8; while (bits >= 5) { out += BASE32[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

function decodeBase32(value: string) {
  let bits = 0, buffer = 0; const out: number[] = [];
  for (const char of value.replace(/=+$/g, '').toUpperCase()) { const index = BASE32.indexOf(char); if (index < 0) throw new Error('Invalid TOTP secret.'); buffer = (buffer << 5) | index; bits += 5; if (bits >= 8) { out.push((buffer >>> (bits - 8)) & 255); bits -= 8; } }
  return new Uint8Array(out);
}

export async function totpCode(secret: string, step: number | bigint, digits = 6) {
  if (!Number.isInteger(digits) || digits < 6 || digits > 8 || BigInt(step) < 0n) throw new RangeError('Invalid TOTP parameters.');
  const key = await crypto.subtle.importKey('raw', decodeBase32(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const counter = new Uint8Array(8); let n = BigInt(step); for (let i = 7; i >= 0; i--) { counter[i] = Number(n & 255n); n >>= 8n; }
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, counter)); const offset = mac[mac.length - 1] & 15;
  const binary = (((mac[offset] & 127) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3]) >>> 0;
  return String(binary % (10 ** digits)).padStart(digits, '0');
}

export async function matchingTotpStep(secret: string, code: string, epochSeconds = Math.floor(Date.now() / 1000), window = 1) {
  if (!/^\d{6}$/.test(code) || !Number.isSafeInteger(epochSeconds) || window < 0 || window > 2) return null;
  const current = Math.floor(epochSeconds / 30);
  for (let step = current - window; step <= current + window; step++) if (step >= 0 && await totpCode(secret, step) === code) return step;
  return null;
}
