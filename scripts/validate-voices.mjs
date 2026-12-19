import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePack } from '../src/voice-scripts/pcmPack.ts';
import { decodeAdpcmPack } from '../src/voice-scripts/adpcmPack.ts';

const root = new URL('../src/voices/', import.meta.url);
const rootPath = fileURLToPath(root);
const manifest = JSON.parse(await readFile(new URL('response-manifest.json', root), 'utf8'));
const extraId = /^(?:s_[0-9a-f]{8}|n_\d+|var_[a-z0-9_]+|enum_[a-z0-9_]+|letter_[a-z]|sys_[a-z0-9_]+)\.mp3$/i;
const ids = manifest.responses.map((response) => response.id);
const files = manifest.responses.map((response) => response.file.toLowerCase());
const requiredResponses = manifest.responses.filter((response) => response.required !== false);
if (new Set(ids).size !== ids.length || new Set(files).size !== files.length) {
  throw new Error('Shared response manifest contains duplicate response ids or filenames.');
}
for (const response of manifest.responses) {
  if (response.file !== `${response.id}.mp3`) throw new Error(`Response ${response.id} must use ${response.id}.mp3.`);
}
const entries = await readdir(rootPath, { withFileTypes: true });
const folders = entries.filter((entry) => entry.isDirectory() && entry.name.endsWith('-Voice'));
let complete = 0;
const production = process.env.MALVIN_VOICE_VALIDATION === 'production';

function mp3Header(buffer) {
  for (let i = 0; i + 4 <= buffer.length; i++) {
    const b0 = buffer[i], b1 = buffer[i + 1], b2 = buffer[i + 2], b3 = buffer[i + 3];
    if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0) continue;
    const version = (b1 >> 3) & 3;
    const layer = (b1 >> 1) & 3;
    const bitrateIndex = (b2 >> 4) & 15;
    const channelMode = (b3 >> 6) & 3;
    const sampleIndex = (b2 >> 2) & 3;
    if (version === 1 || layer !== 1 || bitrateIndex === 0 || bitrateIndex === 15) continue;
    const table = version === 3 ? [0,32,40,48,56,64,80,96,112,128,160,192,224,256,320] : [0,8,16,24,32,40,48,56,64,80,96,112,128,144,160];
    const kbps = table[bitrateIndex];
    const sampleRates = version === 3 ? [44100, 48000, 32000] : version === 2 ? [22050, 24000, 16000] : [11025, 12000, 8000];
    return { kbps, mono: channelMode === 3, sampleRate: sampleRates[sampleIndex] };
  }
  return null;
}

if (!folders.length) console.log('No *-Voice folders found. No voices will be offered in the studio.');
for (const folder of folders) {
  const dir = join(rootPath, folder.name);
  const issues = [];
  let metadata;
  try { metadata = JSON.parse(await readFile(join(dir, 'voice.json'), 'utf8')); }
  catch { issues.push('missing or invalid voice.json'); }
  if (metadata && !/^\d+\.\d+\.\d+$/.test(metadata.version ?? '')) issues.push('version must be semantic (for example 1.0.0)');
  if (metadata && !['female', 'male', 'neutral'].includes(metadata.gender)) issues.push('gender must be female, male, or neutral');
  if (metadata && ['language', 'accent', 'description'].some((key) => typeof metadata[key] !== 'string' || !metadata[key].trim())) issues.push('language, accent, and description must be non-empty strings');

  const names = await readdir(dir);

  if (production && (metadata?.developmentOnly || metadata?.adpcm || metadata?.pcm)) {
    if (
      issues.length ||
      metadata.developmentOnly !== true ||
      metadata.commercialRedistribution !== false ||
      names.some(name => /\.mp3$/i.test(name))
    ) {
      throw new Error('Invalid excluded development voice pack: ' + folder.name);
    }

    console.log(folder.name + ': excluded from production');
    continue;
  }
  if(metadata?.adpcm){
    if(issues.length||metadata.developmentOnly!==true||metadata.commercialRedistribution!==false||names.some(n=>/\.mp3$/i.test(n)))throw Error('Invalid development ADPCM pack');
    const raw=await readFile(join(dir,'audio.adpcm'));
    const clips=await decodeAdpcmPack(metadata.adpcm,requiredResponses.map(r=>r.id),Uint8Array.from(raw).buffer);
    console.log(folder.name+': '+clips.length+' verified compressed local clips');complete++;continue;
  }
  if (metadata?.pcm) {
    if (issues.length || metadata.developmentOnly !== true || metadata.commercialRedistribution !== false ||
        names.some(n=>/\.mp3$/i.test(n))) throw Error('Invalid development PCM pack '+folder.name);
    const raw = await readFile(join(dir,'audio.pcm'));
    const clips = await decodePack(metadata.pcm,requiredResponses.map(r=>r.id),Uint8Array.from(raw).buffer);
    console.log(folder.name+': '+clips.length+' verified local-only PCM clips');
    complete++;
    continue;
  }
  const expectedFiles = new Set(manifest.responses.map((response) => response.file.toLowerCase()));
  const extras = names.filter((name) => name.toLowerCase().endsWith('.mp3') && !expectedFiles.has(name.toLowerCase()));
  const invalidExtras = extras.filter((name) => !extraId.test(name));
  if (invalidExtras.length) issues.push(`invalid response identifiers: ${invalidExtras.join(', ')}`);
  const normalized = names.map((name) => name.toLowerCase());
  const duplicates = normalized.filter((name, i) => normalized.indexOf(name) !== i);
  if (duplicates.length) issues.push(`duplicate filenames: ${[...new Set(duplicates)].join(', ')}`);
  for (const response of requiredResponses) {
    const hits = names.filter((name) => name.toLowerCase() === response.file.toLowerCase());
    if (hits.length === 0) { issues.push(`missing ${response.file}`); continue; }
    if (hits[0] !== response.file) issues.push(`${response.file} must use the exact lowercase filename`);
    if (hits.length > 1) { issues.push(`duplicate ${response.file}`); continue; }
    const file = join(dir, hits[0]);
    if (!(await stat(file)).isFile()) { issues.push(`${response.file} is not a file`); continue; }
    const header = mp3Header(await readFile(file));
    if (!header) issues.push(`${response.file} is not a supported MPEG Layer III file`);
    else {
      if (!header.mono) issues.push(`${response.file} must be mono`);
      if (header.sampleRate !== manifest.sampleRate) issues.push(`${response.file} is ${header.sampleRate} Hz; expected ${manifest.sampleRate} Hz`);
      if (![24, 32].includes(header.kbps)) issues.push(`${response.file} is ${header.kbps} kbps; expected 24 or 32 kbps`);
    }
  }
  for (const name of extras) {
    if (invalidExtras.includes(name)) continue;
    if (name !== name.toLowerCase()) issues.push(`${name} must use lowercase identifier filename`);
    const header = mp3Header(await readFile(join(dir, name)));
    if (!header) issues.push(`${name} is not a supported MPEG Layer III file`);
    else {
      if (!header.mono) issues.push(`${name} must be mono`);
      if (header.sampleRate !== manifest.sampleRate) issues.push(`${name} is ${header.sampleRate} Hz; expected ${manifest.sampleRate} Hz`);
      if (![24, 32].includes(header.kbps)) issues.push(`${name} is ${header.kbps} kbps; expected 24 or 32 kbps`);
    }
  }
  if (issues.length) console.error(`${folder.name}: incomplete and hidden\n  - ${issues.join('\n  - ')}`);
  else { complete++; console.log(`${folder.name}: valid (${metadata.version})`); }
}
console.log(`${complete} complete voice pack(s) available.`);
// Supplemental references/models are independent of functional-pack completeness.
await import('./validate-voice-assets.mjs');
