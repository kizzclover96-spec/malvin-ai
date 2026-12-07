// Explicit opt-in developer download. No global installation, inference or production access.
import { mkdir, readFile, writeFile, stat, rename } from 'node:fs/promises';
import { createWriteStream, createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { Transform, Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import { INTELLIGENCE_RESOURCES } from '../src/studio/intelligence/resources.ts';
import { verifyArtifactFile } from './intelligence-resource-files.mjs';

if (!process.argv.includes('--download')) throw Error('Explicit --download is required (about 2.7 GB). Files stay in ignored .local/intelligence-eval.');
const root = path.resolve('.local/intelligence-eval');
const runtime = JSON.parse(await readFile('scripts/local-inference-runtime.json', 'utf8'));
await mkdir(path.join(root, 'models'), { recursive: true });
await mkdir(path.join(root, 'licenses'), { recursive: true });
const hashFile = async file => { const hash = createHash('sha256'); for await (const chunk of createReadStream(file)) hash.update(chunk); return hash.digest('hex'); };
async function download(file, artifact, gguf = false) {
  try {
    if ((await stat(file)).size === artifact.sizeBytes && await hashFile(file) === artifact.sha256) { console.log('Reusing verified', path.basename(file)); return; }
    throw Error('An existing artifact does not match; inspect it before retrying.');
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const response = await fetch(artifact.url, { signal: AbortSignal.timeout(20 * 60_000) });
  if (!response.ok || !response.body) throw Error('Download rejected: HTTP ' + response.status);
  if (Number(response.headers.get('content-length')) !== artifact.sizeBytes) throw Error('Download size header does not match pinned metadata.');
  let bytes = 0, progress = 0; const hash = createHash('sha256');
  const meter = new Transform({ transform(chunk, _encoding, done) {
    bytes += chunk.length; hash.update(chunk);
    if (bytes > artifact.sizeBytes) return done(Error('Download exceeded expected size.'));
    const percent = Math.floor(bytes / artifact.sizeBytes * 10) * 10;
    if (percent > progress) { progress = percent; console.log(path.basename(file), percent + '%'); }
    done(null, chunk);
  } });
  const part = file + '.part';
  await pipeline(Readable.fromWeb(response.body), meter, createWriteStream(part, { flags: 'wx' }));
  if (bytes !== artifact.sizeBytes || hash.digest('hex') !== artifact.sha256) throw Error('Downloaded artifact failed length/SHA-256 verification; .part retained for inspection.');
  if (gguf) await verifyArtifactFile(part, artifact);
  await rename(part, file); console.log('Verified', path.basename(file), bytes, 'bytes');
}
const licenses = [{ name: 'llama.cpp-MIT.txt', url: runtime.licenseUrl }, ...INTELLIGENCE_RESOURCES.map(r => ({
  name: r.id + (r.id.startsWith('smol') ? '-license-declaration.md' : '-LICENSE.txt'),
  url: r.license.url.replace('/blob/', '/resolve/'),
}))];
const provenance = [];
for (const item of licenses) {
  const response = await fetch(item.url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Error('License source unavailable: ' + item.name + ' HTTP ' + response.status);
  const text = await response.text();
  if (!/MIT License|Apache|apache-2\.0/.test(text)) throw Error('Expected license declaration absent: ' + item.name);
  await writeFile(path.join(root, 'licenses', item.name), text);
  provenance.push({ ...item, sha256: createHash('sha256').update(text).digest('hex') });
}
await writeFile(path.join(root, 'license-provenance.json'), JSON.stringify(provenance, null, 2));
await download(path.join(root, runtime.archive), runtime);
// Sequential download bounds disk/network pressure; inference is never run by this script.
for (const resource of INTELLIGENCE_RESOURCES) await download(path.join(root, 'models', resource.artifact.file), resource.artifact, true);
console.log('Prepared verified local evaluation artifacts. Extract the pinned runtime archive separately; phone download approval remains false.');
