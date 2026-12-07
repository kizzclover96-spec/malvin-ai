import { INTELLIGENCE_RESOURCES } from '../src/studio/intelligence/resources.ts';
import { verifyArtifactFile } from './intelligence-resource-files.mjs';

const [id, file] = process.argv.slice(2);
const resource = INTELLIGENCE_RESOURCES.find(resource => resource.id === id);
if (!resource || !file) {
  console.error('Usage: node scripts/check-intelligence-resource.mjs <catalog-resource-id> <local-GGUF-file>');
  process.exitCode = 1;
} else {
  try {
    const result = await verifyArtifactFile(file, resource.artifact);
    console.log('PASS', resource.id, result.bytes, 'bytes; catalog hash verified. Runtime compatibility and phone approval remain separate.');
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Local model verification failed.');
    process.exitCode = 1;
  }
}
