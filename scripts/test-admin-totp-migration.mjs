import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const [vinMigration, mssMigration, accountMigration, finalMigration, tests, analyticsEdge, policyEdge, mssEdge] = await Promise.all([
  read('supabase/migrations/20261203160000_alex_modes_vins_analytics.sql'),
  read('supabase/migrations/20261204120000_malvin_security_system.sql'),
  read('supabase/migrations/20261204180000_malvin_firebase_accounts.sql'),
  read('supabase/migrations/20261204190000_admin_totp_enforcement.sql'),
  read('supabase/tests/admin_step_up.sql'),
  read('supabase/functions/alex-admin-analytics/index.ts'),
  read('supabase/functions/alex-admin-update-policy/index.ts'),
  read('supabase/functions/alex-mss/index.ts'),
]);

assert.ok(vinMigration.indexOf('create table if not exists public.alex_admin_memberships') < vinMigration.indexOf('alex_admin_update_vin_policy'));
assert.doesNotMatch(vinMigration, /mss_security_sessions|admin_step_up_until/);
assert.match(finalMigration, /create or replace function public\.mss_require_admin_step_up/);
assert.match(finalMigration, /account_status='active'/);
assert.match(finalMigration, /active and p_permission=any\(a\.permissions\)/);
assert.match(finalMigration, /s\.revoked_at is null/);
assert.match(finalMigration, /s\.expires_at>pg_catalog\.now\(\)/);
assert.match(finalMigration, /s\.admin_step_up_until>pg_catalog\.now\(\)/);
assert.match(finalMigration, /s\.totp_verified_until>pg_catalog\.now\(\)/);
assert.match(finalMigration, /t\.enabled_at is not null/);
assert.match(finalMigration, /revoke create on schema public from public, anon, authenticated, service_role/i);

const protectedRpcs = [
  'alex_admin_vin_analytics', 'alex_admin_update_vin_policy', 'mav_admin_revoke_attestation',
  'mss_admin_centre', 'mss_mpc_admin_summary', 'mss_admin_update_policy',
  'mss_admin_review_eligibility', 'malvin_admin_set_account_status',
];
for (const name of protectedRpcs) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = finalMigration.match(new RegExp(`create or replace function public\\.${escaped}\\([\\s\\S]*?\\$\\$;`, 'i'));
  assert.ok(match, `${name} is redefined after MSS/TOTP dependencies exist`);
  assert.match(match[0], /public\.mss_require_admin_step_up\(/, `${name} delegates to the authoritative step-up check`);
  assert.match(match[0], /security definer[\s\S]*?set search_path = ''/i, `${name} pins an empty security-definer search path`);
}

assert.ok('20261203160000' < '20261204120000' && '20261204180000' < '20261204190000');
assert.ok(mssMigration.includes('admin_step_up_until'));
assert.ok(accountMigration.includes('malvin_admin_set_account_status'));
assert.match(analyticsEdge, /callRpc\(request, 'alex_admin_vin_analytics'/);
assert.match(policyEdge, /callRpc\(request, 'alex_admin_update_vin_policy'/);
assert.match(mssEdge, /callRpc\(request, 'mss_admin_update_policy'/);
for (const caseName of ['missing admin TOTP step-up', 'expired admin TOTP step-up', 'expired TOTP verification', 'revoked MSS session', 'valid admin TOTP step-up', 'operation-specific permission', 'inactive administrator membership', 'ordinary user cannot access', 'disabled Malvin account', 'anonymous Firebase provider']) {
  assert.ok(tests.includes(caseName), `SQL regression coverage includes ${caseName}`);
}
assert.match(tests, /has_schema_privilege\('authenticated','public','create'\)/);
console.log('Administrative TOTP migration source checks passed.');
