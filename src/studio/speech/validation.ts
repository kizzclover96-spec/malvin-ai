import {SPEECH_EXPRESSIONS,type VoiceProfile,type SpeechPin,type SpeechAudio,type SpeechStyle} from './types.ts';
export class SpeechError extends Error{readonly code:string;constructor(code:string){super(code);this.code=code;this.name='SpeechError';}}
export const fail=(code:string):never=>{throw new SpeechError(code);};
const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:unknown,keys:string[]):v is Record<string,unknown>=>object(v)&&Object.keys(v).sort().join()===keys.sort().join();
const text=(v:unknown,max=160):v is string=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[<>\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/.test(v);
const id=(v:unknown):v is string=>typeof v==='string'&&/^[a-z][a-z0-9._-]{1,95}$/.test(v)&&!v.includes('..');
const version=(v:unknown)=>typeof v==='string'&&/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(v);
const hash=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const range=(v:unknown,min:number,max:number)=>Array.isArray(v)&&v.length===2&&v.every(n=>typeof n==='number'&&Number.isFinite(n))&&v[0]>=min&&v[1]<=max&&v[0]<=v[1];
export function validSpeechPin(v:unknown):v is SpeechPin{return exact(v,['id','version','bytes','sha256','license','attribution'])&&id(v.id)&&version(v.version)&&Number.isSafeInteger(v.bytes)&&Number(v.bytes)>0&&Number(v.bytes)<=536870912&&hash(v.sha256)&&text(v.license,120)&&text(v.attribution,400);}
export function validVoiceProfile(v:unknown):v is VoiceProfile{
  if(!exact(v,['schemaVersion','id','version','identityId','languages','status','rights','recordings','synthesis','consistency','controls','pronunciation'])||v.schemaVersion!==1||!id(v.id)||!version(v.version)||!id(v.identityId)||!['evaluation','approved'].includes(String(v.status))
    ||!Array.isArray(v.languages)||!v.languages.length||v.languages.length>16||new Set(v.languages).size!==v.languages.length||!v.languages.every(l=>typeof l==='string'&&/^[a-z]{2}(?:-[A-Z]{2})?$/.test(l))
    ||!exact(v.rights,['basis','reference','cloningAllowed'])||v.rights.basis!=='licensed_catalog'||!text(v.rights.reference,400)||v.rights.cloningAllowed!==false
    ||!exact(v.consistency,['status','evidence'])||!['unvalidated','validated'].includes(String(v.consistency.status))||!(v.consistency.evidence===null||text(v.consistency.evidence,400))||v.consistency.status==='validated'&&v.consistency.evidence===null
    ||!exact(v.controls,['rate','pitch','energy','nativeExpressions','nonverbals'])||!range(v.controls.rate,.5,2)||!(v.controls.pitch===null||range(v.controls.pitch,-12,12))||!(v.controls.energy===null||range(v.controls.energy,0,2))
    ||!Array.isArray(v.controls.nativeExpressions)||v.controls.nativeExpressions.length>11||!v.controls.nativeExpressions.every(e=>SPEECH_EXPRESSIONS.includes(e as typeof SPEECH_EXPRESSIONS[number]))
    ||!Array.isArray(v.controls.nonverbals)||v.controls.nonverbals.length>3||!v.controls.nonverbals.every(n=>['laughter','sigh','yawn'].includes(String(n)))
    ||!Array.isArray(v.pronunciation)||v.pronunciation.length>32||!v.pronunciation.every(p=>exact(p,['word','phonemes'])&&text(p.word,80)&&text(p.phonemes,120)))return false;
  if(v.recordings!==null&&(!exact(v.recordings,['packId','version','manifestSha256','resources'])||v.recordings.packId!==v.id||!id(v.recordings.packId)||!version(v.recordings.version)||!hash(v.recordings.manifestSha256)||!Array.isArray(v.recordings.resources)||!v.recordings.resources.length||v.recordings.resources.length>256||!v.recordings.resources.every(validSpeechPin)||new Set(v.recordings.resources.map(r=>object(r)?r.id:null)).size!==v.recordings.resources.length))return false;
  if(v.synthesis!==null&&(!exact(v.synthesis,['engineId','speakerId','model','offline'])||!id(v.synthesis.engineId)||!text(v.synthesis.speakerId,96)||v.synthesis.offline!==true||!validSpeechPin(v.synthesis.model)))return false;
  return v.recordings!==null||v.synthesis!==null;
}
export const NEUTRAL_SPEECH_STYLE:SpeechStyle={expression:'neutral',intensity:0,rate:1,pitch:null,energy:null,pauseMs:0,nonverbal:null,futureCue:null};
export function resolveSpeechStyle(profile:VoiceProfile,value:unknown):{style:SpeechStyle;warnings:string[]}{
  if(!exact(value,['expression','intensity','rate','pitch','energy','pauseMs','nonverbal','futureCue'])||!SPEECH_EXPRESSIONS.includes(value.expression as typeof SPEECH_EXPRESSIONS[number])||typeof value.intensity!=='number'||!Number.isFinite(value.intensity)||value.intensity<0||value.intensity>1
    ||typeof value.rate!=='number'||!Number.isFinite(value.rate)||value.rate<profile.controls.rate[0]||value.rate>profile.controls.rate[1]||!Number.isSafeInteger(value.pauseMs)||Number(value.pauseMs)<0||Number(value.pauseMs)>2000
    ||!(value.futureCue===null||text(value.futureCue,80)))return fail('SPEECH_STYLE_INVALID');
  const control=(v:unknown,r:[number,number]|null)=>v===null||r!==null&&typeof v==='number'&&Number.isFinite(v)&&v>=r[0]&&v<=r[1];
  if(!control(value.pitch,profile.controls.pitch)||!control(value.energy,profile.controls.energy)||!(value.nonverbal===null||profile.controls.nonverbals.includes(value.nonverbal as 'laughter')))return fail('SPEECH_CONTROL_UNSUPPORTED');
  const style:SpeechStyle={expression:value.expression as SpeechStyle['expression'],intensity:value.intensity,rate:value.rate,pitch:value.pitch as number|null,energy:value.energy as number|null,pauseMs:Number(value.pauseMs),nonverbal:value.nonverbal as SpeechStyle['nonverbal'],futureCue:value.futureCue as string|null};
  const warnings:string[]=[];if(style.expression!=='neutral'&&!profile.controls.nativeExpressions.includes(style.expression)){warnings.push('Requested emotion is not natively validated; neutral speech used. Rate/pitch are not proof of emotion.');style.expression='neutral';style.intensity=0;}
  if(style.futureCue!==null){warnings.push('Future face/body cue is metadata only; no actuator is invoked.');style.futureCue=null;}return {style,warnings};
}
export function validateSpeechAudio(audio:unknown,kind:'input'|'output'):asserts audio is SpeechAudio{
  if(!exact(audio,['format','rate','channels','bytes'])||!(audio.bytes instanceof Uint8Array)||!audio.bytes.length||audio.channels!==1||!Number.isSafeInteger(audio.rate)||![16000,22050,24000,44100,48000].includes(Number(audio.rate)))fail('SPEECH_AUDIO_INVALID');
  if(!object(audio)||!(audio.bytes instanceof Uint8Array))return fail('SPEECH_AUDIO_INVALID');
  const max=kind==='input'?960000:5760000;if(audio.bytes.length>max)fail('SPEECH_AUDIO_LIMIT');
  if(kind==='input'&&(audio.format!=='pcm_s16le'||audio.rate!==16000)||audio.format==='pcm_s16le'&&(audio.bytes.length%2!==0||audio.bytes.length/(Number(audio.rate)*2)>(kind==='input'?30:60)))fail('SPEECH_AUDIO_INVALID');
  if(audio.format!=='pcm_s16le'&&!(kind==='output'&&audio.format==='mp3'&&audio.rate===24000))fail('SPEECH_AUDIO_INVALID');
  if(kind==='input'){const view=new DataView(audio.bytes.buffer,audio.bytes.byteOffset,audio.bytes.byteLength);let power=0;for(let i=0;i<view.byteLength;i+=2){const n=view.getInt16(i,true)/32768;power+=n*n;}if(power/(view.byteLength/2)<1e-8)fail('SPEECH_NO_AUDIO');}
}
export async function speechSha256(bytes:Uint8Array):Promise<string>{const copy=new Uint8Array(bytes);return [...new Uint8Array(await crypto.subtle.digest('SHA-256',copy.buffer))].map(b=>b.toString(16).padStart(2,'0')).join('');}
export async function verifySpeechResource(bytes:Uint8Array,pin:SpeechPin){if(!validSpeechPin(pin)||bytes.byteLength!==pin.bytes||await speechSha256(bytes)!==pin.sha256)fail('SPEECH_RESOURCE_INTEGRITY');}
