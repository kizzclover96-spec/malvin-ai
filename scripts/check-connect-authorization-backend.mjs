// Validation only: fixed local Docker target; applies the consolidated authorization hardening
// migration to the isolated validation database, then runs every SQL regression suite and the
// Edge Function type checks. No production, remote or deployment access occurs.
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const validationDatabase = 'malvin_connect_validation';
const report = {
  schemaVersion: 1,
  scope: 'Local SQL regression, isolated validation database and Edge type checks only; no deployment or live Firebase authentication',
  generatedAt: new Date().toISOString(),
  migration: null,
  sql: [],
  edge: [],
};
const docker = process.env.MALVIN_DOCKER || 'C:/Users/kizzc/AppData/Local/Programs/DockerDesktop/resources/bin/docker.exe';
const deno = process.env.MALVIN_DENO || 'C:/Users/kizzc/AppData/Local/Microsoft/WinGet/Packages/DenoLand.Deno_Microsoft.Winget.Source_8wekyb3d8bbwe/deno.exe';

function psql(input, timeout = 120000) {
  return spawnSync(docker, ['exec', '-i', 'malvin-db-final', 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', validationDatabase, '-At'], { input, encoding: 'utf8', timeout, maxBuffer: 4e6 });
}

try {
  const migration = await readFile('supabase/migrations/20261219150000_malvin_connect_authorization_hardening.sql', 'utf8');
  const applied = psql('set search_path=public,extensions;\n' + migration);
  if (applied.status !== 0) {
    console.error(applied.stderr || applied.stdout);
    throw new Error('Authorization hardening migration could not be applied to the validation database');
  }
  report.migration = { file: '20261219150000_malvin_connect_authorization_hardening.sql', applied: true };

  const suites = [
    ['admin_step_up.sql', 18],
    ['mss_hardening.sql', 83],
    ['account_isolation.sql', 64],
    ['mss_captcha_integration.sql', 13],
    ['studio_consent_usage.sql', 10],
    ['malvin_connect_authorization.sql', 63],
  ];
  for (const [file, expected] of suites) {
    const source = await readFile('supabase/tests/' + file, 'utf8');
    if (!/rollback;\s*$/i.test(source)) throw new Error('SQL fixture lost rollback: ' + file);
    const result = psql('set search_path=public,extensions;\n' + source, 180000);
    const out = result.stdout || '';
    const passed = out.split(/\r?\n/).filter((line) => /^ok \d+\b/.test(line)).length;
    const ok = result.status === 0
      && !/^not ok/m.test(out)
      && passed === expected
      && new RegExp('^1\\.\\.' + expected + '$', 'm').test(out)
      && /^ROLLBACK$/m.test(out);
    report.sql.push({ file, expected, passed, exitCode: result.status, rollback: /^ROLLBACK$/m.test(out), ok });
    if (!ok) {
      console.error(result.error?.code ?? result.stderr);
      console.error(out);
      throw new Error('SQL regression failed: ' + file);
    }
    console.log(`PASS ${file}: ${passed}/${expected}, rollback observed`);
  }

  const inspection = psql("select jsonb_build_object('publicTables',(select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r'),'rlsTables',(select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relrowsecurity),'remainingSyntheticAccounts',(select count(*) from public.malvin_accounts where firebase_uid like '%fixture%' or firebase_uid like 'firebase:acct-%' or firebase_uid like 'synthetic-%' or firebase_uid like 'firebase:connect-%'),'availableMavMethods',(select count(*) from public.mav_verification_methods where approved or availability_status='available'),'obsoleteCreateSignature',(select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='malvin_create_connection' and pg_get_function_identity_arguments(p.oid) like 'p_connection_name text,%'));", 15000);
  if (inspection.status !== 0) throw new Error('Local post-regression inspection failed');
  report.postChecks = JSON.parse(inspection.stdout.trim());
  if (report.postChecks.publicTables !== 48
    || report.postChecks.rlsTables !== 48
    || report.postChecks.remainingSyntheticAccounts !== 0
    || report.postChecks.availableMavMethods !== 0
    || report.postChecks.obsoleteCreateSignature !== 0) {
    throw new Error('Local invariant check failed');
  }
  console.log('PASS 48/48 RLS, zero synthetic accounts, no enabled MAV methods, obsolete RPC signature absent');

  const dirs = (await readdir('supabase/functions', { withFileTypes: true })).filter((d) => d.isDirectory() && !d.name.startsWith('_'));
  if (dirs.length < 10
    || !dirs.some((d) => d.name === 'alex-malvin-connect')
    || !dirs.some((d) => d.name === 'alex-malvin-reasoning')) {
    throw new Error('Edge inventory must retain at least ten entry points including both Malvin Connect functions');
  }
  for (const d of dirs) {
    const file = path.join('supabase/functions', d.name, 'index.ts');
    const result = spawnSync(deno, ['check', '--no-lock', '--node-modules-dir=none', file], { encoding: 'utf8', timeout: 90000, maxBuffer: 4e6 });
    report.edge.push({ function: d.name, exitCode: result.status, ok: result.status === 0 });
    if (result.status !== 0) {
      console.error(result.stderr);
      throw new Error('Edge type check failed: ' + d.name);
    }
    console.log('PASS Deno ' + d.name);
  }
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.failure = error.message;
  process.exitCode = 1;
  console.error(error.message);
} finally {
  await mkdir('docs/benchmarks', { recursive: true });
  await writeFile('docs/benchmarks/connect-authorization-hardening-checks.json', JSON.stringify(report, null, 2) + '\n');
}
