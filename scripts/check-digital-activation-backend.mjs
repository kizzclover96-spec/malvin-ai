// Fixed local Docker target only. Clone the existing isolated baseline, never production.
import { readFile, writeFile } from 'node:fs/promises';
import { spawnSync, spawn } from 'node:child_process';
const database = `malvin_digital_test_${process.pid}`;
const docker = process.env.MALVIN_DOCKER || 'docker';
const args = db => ['exec', '-i', 'malvin-db-final', 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', db, '-At'];
const sql = (input, db = database) => {
  const result = spawnSync(docker, args(db), { input, encoding: 'utf8', timeout: 60000, maxBuffer: 4e6 });
  if (result.status !== 0) throw new Error(result.error?.message || result.stderr || result.stdout);
  return result.stdout;
};
const concurrentSql = input => new Promise(resolve => {
  const child = spawn(docker, args(database));
  let out = '', err = '';
  child.stdout.on('data', data => { out += data; }); child.stderr.on('data', data => { err += data; });
  child.on('error', error => resolve({ code: -1, out, err: error.message }));
  child.on('close', code => resolve({ code, out, err })); child.stdin.end(input);
});
const report = { scope: 'isolated local PostgreSQL only', suites: [], concurrency: [] };
let created = false;
try {
  sql(`create database ${database} template malvin_connect_validation;`, 'postgres'); created = true;
  sql('set search_path=public,extensions;\n' + await readFile('supabase/migrations/20261219233000_alex_digital_activation.sql', 'utf8'));
  for (const file of ['admin_step_up.sql','mss_hardening.sql','account_isolation.sql','mss_captcha_integration.sql','studio_consent_usage.sql','malvin_connect_authorization.sql','alex_digital_activation.sql']) {
    const source = await readFile('supabase/tests/' + file, 'utf8');
    if (!/rollback;\s*$/i.test(source)) throw Error('Missing fixture rollback: ' + file);
    const output = sql('set search_path=public,extensions;\n' + source);
    const passed = output.match(/^ok \d+\b/gm)?.length ?? 0;
    const plan = Number(output.match(/^1\.\.(\d+)$/m)?.[1]);
    if (/^not ok/m.test(output) || passed !== plan || !/^ROLLBACK$/m.test(output)) throw Error(file + '\n' + output);
    report.suites.push({ file, passed, rollback: true }); console.log(`PASS ${file}: ${passed}`);
  }
  // Fixtures persist only in this throwaway clone. Two actual database sessions race.
  sql(await readFile('supabase/tests/fixtures/digital_activation_concurrency.sql', 'utf8'));
  const activate = "select public.mss_activate_digital_assistant('digital-race','20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000004','basic');";
  const physical = "select public.mss_authorize_package_export('digital-race','20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000005','basic',repeat('a',64));";
  const prefix = "set request.jwt.claims='{\"role\":\"service_role\"}'; set request.jwt.claim.role='service_role'; set role service_role; ";
  const race = await Promise.all([concurrentSql(prefix + activate), concurrentSql(prefix + physical)]);
  if (race.filter(r => r.code === 0).length !== 1 || !race.some(r => r.err.includes('assistant_creation_limit'))) throw Error('Cross-channel quota race failed: ' + JSON.stringify(race));
  if (sql("select count(*) from public.mss_assistant_registry where user_id='digital-race' and status='active';").trim() !== '1') throw Error('Race exceeded quota');
  report.concurrency.push('physical export versus digital activation: exactly one succeeds at quota 1');
  sql("delete from public.mss_creation_requests where user_id='digital-race'; delete from public.mss_digital_activation_requests where user_id='digital-race'; update public.mss_assistant_registry set status='draft' where user_id='digital-race';");
  const replay = await Promise.all([concurrentSql(prefix + activate), concurrentSql(prefix + activate)]);
  if (replay.some(r => r.code !== 0) || replay.filter(r => r.out.includes('"duplicate": true')).length !== 1) throw Error('Concurrent duplicate failed: ' + JSON.stringify(replay));
  if (sql("select count(*) from public.mss_digital_activation_requests where user_id='digital-race';").trim() !== '1') throw Error('Duplicate created extra request');
  report.concurrency.push('concurrent identical digital requests: one mutation and one duplicate');
  const posture = JSON.parse(sql("select jsonb_build_object('tables',count(*),'rls',count(*) filter(where c.relrowsecurity)) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r';").trim());
  if (posture.tables !== posture.rls || posture.tables !== 49) throw Error('RLS invariant changed');
  report.posture = posture; report.passed = true;
  console.log('PASS cross-channel quota, concurrent duplicate and 49/49 RLS');
} catch (error) { report.passed = false; report.failure = error.message; console.error(error.message); process.exitCode = 1; }
finally {
  if (created) sql(`drop database ${database};`, 'postgres');
  await writeFile('docs/benchmarks/digital-activation-sql-checks.json', JSON.stringify(report, null, 2) + '\n');
}
