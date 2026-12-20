// Compare the full project with baseline source through an in-memory compiler host.
// Reuses an existing local compiler; no install, source rewriting or remote access.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
const require = createRequire(import.meta.url);
const ts = require(process.env.MALVIN_TYPESCRIPT || 'C:/Users/kizzc/gather-by-malvin/node_modules/typescript/lib/typescript.js');
const config = ts.readConfigFile('tsconfig.json', ts.sys.readFile);
if (config.error) throw Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, process.cwd());
const prior = new Map(['src/pages/assistant/panels/ConnectPanel.tsx','src/studio/supabase.ts'].map(file => [
  path.resolve(file).toLowerCase(), execFileSync('git', ['show', 'HEAD:' + file], { encoding: 'utf8' }),
]));
const check = baseline => {
  const host = ts.createCompilerHost(parsed.options);
  const read = host.readFile;
  if (baseline) host.readFile = file => prior.get(path.resolve(file).toLowerCase()) ?? read(file);
  const program = ts.createProgram(parsed.fileNames, parsed.options, host);
  return ts.getPreEmitDiagnostics(program).map(d => ({ file: d.file ? path.relative(process.cwd(),d.file.fileName).replaceAll('\\','/') : null,
    code: d.code, message: ts.flattenDiagnosticMessageText(d.messageText, '\n') }));
};
const baseline = check(true), current = check(false);
const introduced = current.filter(d => !baseline.some(b => JSON.stringify(b) === JSON.stringify(d)));
await writeFile('docs/benchmarks/digital-activation-typescript.json', JSON.stringify({ compilerVersion: ts.version,
  fullProjectPassed: current.length === 0, baselineErrors: baseline.length, currentErrors: current.length,
  introducedErrors: introduced, diagnostics: current }, null, 2) + '\n');
console.log(`TypeScript ${ts.version}: baseline ${baseline.length} errors; current ${current.length}; introduced ${introduced.length}`);
if (introduced.length) { console.error(introduced); process.exitCode = 1; }
