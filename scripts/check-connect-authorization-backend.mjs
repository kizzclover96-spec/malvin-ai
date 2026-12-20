// Validation only: disposable clone of the isolated local baseline, plus all Edge type checks.
// No production, remote or deployment access occurs.
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const report = {
  schemaVersion: 1,
  scope: 'Local SQL regression, isolated validation database and Edge type checks only; no deployment or live Firebase authentication',
  generatedAt: new Date().toISOString(),
  migration: null,
  sql: [],
  edge: [],
};
const deno = process.env.MALVIN_DENO || 'C:/Users/kizzc/AppData/Local/Microsoft/WinGet/Packages/DenoLand.Deno_Microsoft.Winget.Source_8wekyb3d8bbwe/deno.exe';


try {
  // The SQL runner clones and removes its own disposable local database.
  const regression = spawnSync(process.execPath, ['scripts/check-digital-activation-backend.mjs'], { encoding: 'utf8', timeout: 180000, maxBuffer: 4e6 });
  console.log(regression.stdout);
  if (regression.status !== 0) throw new Error(regression.stderr || 'Local SQL regression failed');
  const sqlReport = JSON.parse(await readFile('docs/benchmarks/digital-activation-sql-checks.json', 'utf8'));
  report.migration = { file: '20261219233000_alex_digital_activation.sql', applied: true, target: 'disposable local clone' };
  report.sql = sqlReport.suites;
  report.postChecks = sqlReport.posture;
  report.concurrency = sqlReport.concurrency;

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
