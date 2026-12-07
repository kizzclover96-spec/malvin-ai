import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { CAPTCHA_SYMBOLS, renderSymbolCaptcha } from '../supabase/functions/_shared/captcha-core.ts';
import { matchingTotpStep, totpCode } from '../supabase/functions/_shared/totp.ts';

const pngChunks = (png) => {
  const names = []; let cursor = 8;
  while (cursor + 12 <= png.length) {
    const length = new DataView(png.buffer, png.byteOffset + cursor, 4).getUint32(0, false);
    names.push(new TextDecoder().decode(png.subarray(cursor + 4, cursor + 8)));
    cursor += length + 12;
  }
  assert.equal(cursor, png.length);
  return names;
};

test('symbol CAPTCHA is a raster-only PNG without answer text chunks', async () => {
  const challenge = await renderSymbolCaptcha();
  assert.deepEqual([...challenge.png.subarray(0, 8)], [137,80,78,71,13,10,26,10]);
  assert.deepEqual(pngChunks(challenge.png), ['IHDR','IDAT','IEND']);
  assert.ok(CAPTCHA_SYMBOLS.includes(challenge.target));
  assert.ok(Number.isInteger(challenge.answerPosition) && challenge.answerPosition >= 0 && challenge.answerPosition < 9);
  const length = new DataView(challenge.png.buffer, challenge.png.byteOffset + 8, 4).getUint32(0, false);
  const idat = challenge.png.subarray(8 + 12 + length + 8, challenge.png.length - 12);
  const raster = inflateSync(idat);
  assert.equal(raster.length, (224 * 3 + 1) * 224);
  for (let y = 0; y < 224; y++) assert.equal(raster[y * (224 * 3 + 1)], 0, 'PNG rows use the valid unfiltered encoding');
});

test('CAPTCHA challenges use fresh randomized arrangements', async () => {
  const first = await renderSymbolCaptcha(); const second = await renderSymbolCaptcha();
  assert.notDeepEqual(first.png, second.png);
});

test('TOTP matches RFC 6238 SHA-1 eight-digit vectors', async () => {
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  const vectors = [[59,'94287082'],[1111111109,'07081804'],[1111111111,'14050471'],[1234567890,'89005924'],[2000000000,'69279037'],[20000000000,'65353130']];
  for (const [seconds, expected] of vectors) assert.equal(await totpCode(secret, Math.floor(seconds / 30), 8), expected);
});

test('TOTP matching accepts the configured time window and rejects malformed codes', async () => {
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; const timestamp = 1_700_000_000;
  const currentStep = Math.floor(timestamp / 30); const code = await totpCode(secret, currentStep);
  assert.equal(await matchingTotpStep(secret, code, timestamp), currentStep);
  assert.equal(await matchingTotpStep(secret, 'abc123', timestamp), null);
});
