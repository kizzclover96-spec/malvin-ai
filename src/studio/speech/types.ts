import type {AicResult} from '../aic/types.ts';
export const SPEECH_EXPRESSIONS=['neutral','happy','excited','tired','playful','surprised','confused','concerned','impatient','serious','calm'] as const;
export type SpeechExpression=typeof SPEECH_EXPRESSIONS[number];
export type Nonverbal='laughter'|'sigh'|'yawn';
export type AudioRoute='phone_microphone'|'spine_microphone'|'phone_speaker'|'spine_speaker'|'earbuds';
export interface SpeechPin{id:string;version:string;bytes:number;sha256:string;license:string;attribution:string}
export interface VoiceProfile{
  schemaVersion:1;id:string;version:string;identityId:string;languages:string[];status:'evaluation'|'approved';
  rights:{basis:'licensed_catalog';reference:string;cloningAllowed:false};
  recordings:{packId:string;version:string;manifestSha256:string;resources:SpeechPin[]}|null;
  synthesis:{engineId:string;speakerId:string;model:SpeechPin;offline:true}|null;
  consistency:{status:'unvalidated'|'validated';evidence:string|null};
  controls:{rate:[number,number];pitch:[number,number]|null;energy:[number,number]|null;nativeExpressions:SpeechExpression[];nonverbals:Nonverbal[]};
  pronunciation:{word:string;phonemes:string}[];
}
export interface SpeechStyle{expression:SpeechExpression;intensity:number;rate:number;pitch:number|null;energy:number|null;pauseMs:number;nonverbal:Nonverbal|null;futureCue:string|null}
export interface SpeechAudio{format:'pcm_s16le'|'mp3';rate:number;channels:1;bytes:Uint8Array}
export interface CapturedAudio{audio:SpeechAudio;utteranceId:string;release():Promise<void>}
export interface Recognition{text:string;language:string;complete:boolean;confidence:number|null;alternatives:string[];engineId:string}
export interface SpeechContext{ownerId:string;assistantId:string;epoch:string;modeId:'basic'|'spindle_0_2'|'spindle_0_3';environment:'studio'|'native'|'evaluation';
  locale:string;voiceId:string;voiceVersion:string;microphoneAllowed:boolean;playbackAllowed:boolean;inputRoutes:AudioRoute[];outputRoutes:AudioRoute[]}
export interface SpeechAuthority{current():SpeechContext;authorizeCapture(route:AudioRoute,signal:AbortSignal):Promise<boolean>}
export interface SpeechPorts{
  capture(route:AudioRoute,signal:AbortSignal):Promise<CapturedAudio>;
  stt?:{id:string;offline:true;recognize(audio:SpeechAudio,language:string,signal:AbortSignal):Promise<Recognition>};
  commands?:{id:string;offline:true;library:readonly {id:string;phrases:readonly string[]}[];recognize(audio:SpeechAudio,language:string,signal:AbortSignal):Promise<Recognition>};
  recordings?:{resolve(profile:VoiceProfile,ids:string[],signal:AbortSignal):Promise<{audio:SpeechAudio;pin:SpeechPin;identityId:string;packId:string;packVersion:string}[]>};
  tts?:{id:string;offline:true;model:SpeechPin;synthesize(text:string,profile:VoiceProfile,style:SpeechStyle,signal:AbortSignal):Promise<SpeechAudio>};
  playback(audio:SpeechAudio,route:AudioRoute,signal:AbortSignal):Promise<void>;
  stopAll():Promise<void>;
  eraseTemporaryAudio():Promise<void>;
}
export type SpeechState='idle'|'authorizing'|'capturing'|'recognizing'|'thinking'|'synthesizing'|'playing'|'completed'|'failed'|'cancelled';
export interface SpeechOutcome{schemaVersion:1;status:'completed'|'unavailable'|'denied'|'cancelled';code:string;result:AicResult|null;recognitionEngine:string|null;voiceId:string|null;warnings:string[]}
export interface WakeDetector{readonly offline:true;start(onWake:(event:{phraseId:string;at:number;confidence:number})=>void,signal:AbortSignal):Promise<{stop():Promise<void>}>}
/** Proposal contract only; not an active BLE UUID/message or Bluetooth audio profile. */
export interface NativeSpeechHost{
  authority:SpeechAuthority;ports:SpeechPorts;wake?:WakeDetector;
  inputFormat(route:AudioRoute):{format:'pcm_s16le';rate:16000;channels:1}|null;
  speakerCodecs(route:AudioRoute):('pcm_s16le'|'mp3')[];
  reserveResources(bytes:number,signal:AbortSignal):Promise<{release():void}>;
  backgroundLease(maximumMs:number,signal:AbortSignal):Promise<{release():void}>;
  cancelOwner(ownerId:string,epoch:string):void;
  onConnectionLost():Promise<void>;
}
