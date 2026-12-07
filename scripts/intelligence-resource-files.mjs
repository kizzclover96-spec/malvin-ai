import { createReadStream } from 'node:fs';
import { stat, open } from 'node:fs/promises';
import { createHash } from 'node:crypto';

export async function verifyArtifactFile(file, artifact) {
  if (!Number.isSafeInteger(artifact.sizeBytes) || artifact.sizeBytes < 4 || !/^[0-9a-f]{64}$/.test(artifact.sha256)) throw Error('Invalid artifact metadata.');
  const info = await stat(file);
  if (!info.isFile() || info.size !== artifact.sizeBytes) throw Error('Model size does not match the catalog.');
  const handle = await open(file, 'r');
  try {
    const header = Buffer.alloc(4);
    await handle.read(header, 0, 4, 0);
    if (header.toString('ascii') !== 'GGUF') throw Error('Model is not a GGUF file.');
  } finally { await handle.close(); }
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  if (hash.digest('hex') !== artifact.sha256) throw Error('Model SHA-256 does not match the catalog.');
  return { bytes: info.size, verified: true };
}
