import { importAudio } from '../studio/audio';
import type { VoiceClip } from '../studio/types';
import type { VoicePack } from './types';
import { voiceClipKey } from './clipKey';
import responseManifest from '../voices/response-manifest.json';

interface VoiceMetadata {
  version: string;
  language: string;
  accent: string;
  gender: 'female' | 'male' | 'neutral';
  description: string;
}

interface DiscoveredPack extends VoicePack { files: Map<string, string>; complete: boolean }
const metadata = import.meta.glob<VoiceMetadata>('../voices/*-Voice/voice.json', { eager: true, import: 'default' });
const audioFiles = import.meta.glob<string>('../voices/*-Voice/*.mp3', { eager: true, query: '?url', import: 'default' });
const requiredFiles = responseManifest.responses.filter((response) => response.required !== false).map((response) => response.file);
const EXTRA_RESPONSE_ID = /^(?:s_[0-9a-f]{8}|n_\d+|var_[a-z0-9_]+|enum_[a-z0-9_]+|letter_[a-z]|sys_[a-z0-9_]+)\.mp3$/i;

const titleFromFolder = (folder: string) => folder.replace(/-Voice$/, '').split(/[-_ ]+/).filter(Boolean).map((word) => word[0].toUpperCase() + word.slice(1)).join(' ');
const candidates: DiscoveredPack[] = Object.entries(metadata).map(([path, info]) => {
  const folder = path.split('/').at(-2) ?? '';
  const files = new Map<string, string>();
  let duplicateFile = false;
  for (const [filePath, url] of Object.entries(audioFiles)) {
    if (filePath.split('/').at(-2) === folder) {
      const file = filePath.split('/').at(-1)!.toLowerCase();
      if (files.has(file)) duplicateFile = true;
      files.set(file, url);
    }
  }
  const optionalFilesValid = [...files.keys()].filter((file) => !requiredFiles.includes(file)).every((file) => EXTRA_RESPONSE_ID.test(file));
  const complete = folder.endsWith('-Voice') && /^\d+\.\d+\.\d+$/.test(info.version) &&
    ['female', 'male', 'neutral'].includes(info.gender) &&
    ['language', 'accent', 'description'].every((key) => typeof info[key as keyof VoiceMetadata] === 'string' && !!info[key as keyof VoiceMetadata].trim()) &&
    requiredFiles.every((file) => files.has(file)) && optionalFilesValid && !duplicateFile;
  const id = folder.replace(/-Voice$/, '').toLowerCase();
  const gender:VoicePack['gender']=info.gender === 'female' ? 'feminine' : info.gender === 'male' ? 'masculine' : 'neutral';
  return {
    id, name: titleFromFolder(folder), version: info.version, language: info.language,
    accent: info.accent, gender,
    description: info.description, files, complete,
  };
}).sort((a, b) => a.name.localeCompare(b.name));

export const INVALID_VOICE_PACKS = candidates.filter((pack) => !pack.complete).map((pack) => ({
  id: pack.id,
  missing: requiredFiles.filter((file) => !pack.files.has(file)),
}));
if (import.meta.env.DEV) {
  for (const pack of INVALID_VOICE_PACKS) console.warn(`[voice library] ${pack.id} is hidden because required recordings are missing: ${pack.missing.join(', ') || 'invalid or extra audio files'}`);
}
export const VOICE_PACKS: VoicePack[] = candidates.filter((pack) => pack.complete).map(({ files: _files, complete: _complete, ...pack }) => pack);
export const DEFAULT_VOICE_PACK = (VOICE_PACKS.find((pack) => pack.gender === 'feminine') ?? VOICE_PACKS[0])?.id ?? '';
export const voicePack = (id: string): VoicePack | undefined => VOICE_PACKS.find((pack) => pack.id === id);
export { voiceClipKey } from './clipKey';

export async function loadBundledVoiceClips(packId: string): Promise<VoiceClip[]> {
  const pack = candidates.find((candidate) => candidate.id === packId && candidate.complete);
  if (!pack) return [];
  const clips: VoiceClip[] = [];
  for (const [file, url] of pack.files) {
    if (!url) continue;
    const loaded = await fetch(url);
    if (!loaded.ok) throw new Error(`Could not load ${file} from ${pack.name}.`);
    const id = file.replace(/\.mp3$/i, '');
    const clip = await importAudio(file, await loaded.arrayBuffer(), id);
    clips.push({ ...clip, id: voiceClipKey(pack.id, id) });
  }
  return clips;
}
