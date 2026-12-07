import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { AIM_JSON_SCHEMA, createIntelligenceManifest } from '../supabase/functions/_shared/intelligence-manifest.ts';
import { INTELLIGENCE_RESOURCES } from '../src/studio/intelligence/resources.ts';

const outputs = [
  ['docs/schemas/alex-intelligence-manifest-v1.schema.json', AIM_JSON_SCHEMA],
  ['docs/examples/alex-intelligence-manifest-v1.json', createIntelligenceManifest('spindle_0_2')],
  ['docs/schemas/intelligence-resource-catalog-v1.json', { id: 'malvin.intelligence', version: '1.0.0', resources: INTELLIGENCE_RESOURCES }],
];
for (const [file, value] of outputs) {
  const contents = JSON.stringify(value, null, 2) + '\n';
  if (process.argv.includes('--check')) {
    if (await readFile(new URL('../' + file, import.meta.url), 'utf8') !== contents) throw Error(file + ' is stale. Regenerate the intelligence contracts.');
  } else {
    await mkdir(new URL('../' + file.slice(0, file.lastIndexOf('/')), import.meta.url), { recursive: true });
    await writeFile(new URL('../' + file, import.meta.url), contents);
  }
}
console.log(process.argv.includes('--check') ? 'Intelligence schemas, example and resource catalog match their source.' : 'Generated intelligence schemas, example and resource catalog.');
