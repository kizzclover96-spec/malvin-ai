export const VOICE_ASSET_KINDS=['functional','identity_reference','emotional_reference','nonverbal','speech_model'] as const;
export const VOICE_EMOTIONS=['neutral','happy','excited','calm','concerned','serious','tired','playfully_annoyed','confused','urgent'] as const;
export interface VoiceAsset {id:string;kind:typeof VOICE_ASSET_KINDS[number];file:string;bytes:number;sha256:string;transcript:string;emotion:typeof VOICE_EMOTIONS[number]|null;format:'wav'|'m4a'|'mp3'|'onnx'|'bin';durationMs:number|null;provider:string|null}
export interface VoiceAssets {schemaVersion:1;version:string;identityId:string;review:'draft'|'approved';license:{id:string;attribution:string;commercialRedistribution:boolean;consentReference:string;cloningAllowed:boolean};assets:VoiceAsset[]}
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const str=(x:unknown):x is string=>typeof x==='string'&&x.trim().length>0&&x.length<=2000;
/** Metadata cannot establish voice rights or runtime compatibility; approval requires developer review. */
export function validVoiceAssets(x:unknown):x is VoiceAssets {
 if(!object(x)||Object.keys(x).sort().join()!=='assets,identityId,license,review,schemaVersion,version'||x.schemaVersion!==1||!str(x.identityId)||!str(x.version)||!/^\d+\.\d+\.\d+$/.test(x.version)||!['draft','approved'].includes(String(x.review))||!object(x.license)||!Array.isArray(x.assets)||x.assets.length<1||x.assets.length>1024)return false;
 const l=x.license;if(Object.keys(l).sort().join()!=='attribution,cloningAllowed,commercialRedistribution,consentReference,id'||!str(l.id)||!str(l.attribution)||!str(l.consentReference)||typeof l.cloningAllowed!=='boolean'||typeof l.commercialRedistribution!=='boolean')return false;
 if(x.review==='approved'&&!l.commercialRedistribution)return false;
 const ids=new Set<string>(),files=new Set<string>();let total=0;
 for(const a of x.assets){
  if(!object(a)||Object.keys(a).sort().join()!=='bytes,durationMs,emotion,file,format,id,kind,provider,sha256,transcript'||!str(a.id)||!/^[a-z][a-z0-9_]{0,80}$/.test(a.id)||ids.has(a.id)||!str(a.file)||!/^assets\/[a-z0-9_-]+\.(wav|m4a|mp3|onnx|bin)$/.test(a.file)||files.has(a.file.toLowerCase())||!VOICE_ASSET_KINDS.some(k=>k===a.kind)||!Number.isSafeInteger(a.bytes)||Number(a.bytes)<1||Number(a.bytes)>512*1024*1024||typeof a.sha256!=='string'||!/^[a-f0-9]{64}$/.test(a.sha256)||!['wav','m4a','mp3','onnx','bin'].includes(String(a.format))||!a.file.endsWith('.'+a.format)||typeof a.transcript!=='string'||a.transcript.length>4000||a.emotion!==null&&!VOICE_EMOTIONS.some(e=>e===a.emotion))return false;
  if(a.kind==='speech_model'){if(!str(a.provider)||a.durationMs!==null||a.emotion!==null)return false;}else if(!str(a.transcript)||!Number.isSafeInteger(a.durationMs)||Number(a.durationMs)<100||Number(a.durationMs)>60000||a.provider!==null||!['wav','m4a','mp3'].includes(String(a.format)))return false;
  if(a.kind==='emotional_reference'&&a.emotion===null)return false;
  ids.add(a.id);files.add(a.file.toLowerCase());total+=Number(a.bytes);
 }
 return total<=1024*1024*1024;
}
