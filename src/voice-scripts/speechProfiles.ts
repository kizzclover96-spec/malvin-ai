import {voicePack} from './registry';
import {validVoiceProfile} from '../studio/speech/validation';
import type {VoiceProfile} from '../studio/speech/types';
// Optional developer-only companion; never adds an incomplete voice to the selector.
const discovered=import.meta.glob<unknown>('../voices/*-Voice/speech-profile.json',{eager:true,import:'default'});
export const INVALID_SPEECH_PROFILE_PATHS:string[]=[];
export const SPEECH_VOICE_PROFILES:VoiceProfile[]=Object.entries(discovered).flatMap(([path,value])=>{
  if(!validVoiceProfile(value)||value.status!=='approved'){INVALID_SPEECH_PROFILE_PATHS.push(path);return [];}
  const folder=path.split('/').at(-2)??'',id=folder.replace(/-Voice$/,'').toLowerCase(),pack=voicePack(id);
  if(pack&&value.id===id&&value.recordings?.packId===id&&value.recordings.version===pack.version)return [structuredClone(value)];
  INVALID_SPEECH_PROFILE_PATHS.push(path);return [];
});
if(import.meta.env.DEV)for(const path of INVALID_SPEECH_PROFILE_PATHS)console.warn('[speech profile] Dynamic synthesis unavailable: invalid, unapproved or unmatched companion',path);
export const speechVoiceProfile=(id:string)=>{const profile=SPEECH_VOICE_PROFILES.find(p=>p.id===id);return profile?structuredClone(profile):undefined;};
