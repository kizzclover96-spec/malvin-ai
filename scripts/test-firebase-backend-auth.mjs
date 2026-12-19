import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { globSync } from 'node:fs';

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const [verify, account, internal, gateway, migration, gate, browser] = await Promise.all([
  read('supabase/functions/_shared/firebase-auth.ts'),
  read('supabase/functions/_shared/rpc.ts'),
  read('supabase/functions/_shared/internal-jwt.ts'),
  read('supabase/functions/_shared/http.ts'),
  read('supabase/migrations/20261204180000_malvin_firebase_accounts.sql'),
  read('src/pages/assistant/StudioAuthGate.tsx'),
  read('src/studio/supabase.ts'),
]);

assert.match(verify, /algorithms:\s*\['RS256'\]/);
assert.match(verify, /issuer:\s*FIREBASE_ISSUER/);
assert.match(verify, /audience:\s*FIREBASE_PROJECT_ID/);
assert.match(verify, /maxTokenAge:\s*'1 hour'/);
assert.match(verify, /payload\.sub/);
assert.match(verify, /signInProvider === 'anonymous'/);
assert.match(verify, /loadCertificates\(true\)/, 'unknown key IDs trigger certificate refresh');
assert.match(account, /malvin_ensure_account/);
assert.match(account, /identity\.uid/);
assert.doesNotMatch(account, /request\.json\(\).*uid|body\.uid/);
assert.match(internal, /MALVIN_SUPABASE_JWT_PRIVATE_JWK/);
assert.match(internal, /role:\s*'authenticated'/);
assert.match(internal, /setExpirationTime\(nowSeconds \+ 180\)/);
assert.match(gateway, /Authorization: `Bearer \$\{internalToken\}`/);
assert.match(migration, /firebase_uid text primary key/);
assert.match(migration, /on conflict\(firebase_uid\) do nothing/);
assert.match(migration, /account_status text not null default 'active'/);
assert.match(migration, /revoke all on public\.malvin_accounts from public, anon, authenticated/);
assert.match(gate, /checkSupabaseConnection/);
assert.match(gate, /key=\{accountId\}/);
assert.doesNotMatch(gate + browser, /claims\.role|SUPABASE_ROLE_REQUIRED|provision:supabase-role/);
assert.doesNotMatch(browser, /SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY/);

const config = await read('supabase/config.toml');
const functions = [...config.matchAll(/\[functions\.([^\]]+)\][\s\S]*?verify_jwt\s*=\s*(true|false)/g)];
assert.equal(functions.length, 12, 'expected all protected functions in gateway config');
assert.ok(functions.every(([, , enabled]) => enabled === 'false'), 'Firebase is verified by the shared Edge middleware');
const endpoints = globSync('supabase/functions/*/index.ts')
  .filter((file) => !file.includes('_shared'))
  .map((file) => file.replaceAll('\\', '/'));
assert.equal(endpoints.length, 12);
const reasoningEndpoint = 'supabase/functions/alex-malvin-reasoning/index.ts';
assert.ok(endpoints.includes(reasoningEndpoint));
const reasoning = await read(reasoningEndpoint);
assert.match(reasoning, /function bearerToken/);
assert.match(reasoning, /malvin_begin_reasoning_request/);
for (const file of endpoints.filter((item) => item !== reasoningEndpoint)) {
  const source = await read(file);
  assert.match(source, /authenticatedUser\(|clientsForRequest\(|callRpc\(/, `${file} must authenticate before protected work`);
}

console.log('Firebase-to-Supabase backend auth static checks passed.');
