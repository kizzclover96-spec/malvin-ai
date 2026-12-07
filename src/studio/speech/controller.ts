import type {AicResult} from '../aic/types.ts';
import type {VoiceProfile,SpeechAuthority,SpeechPorts,SpeechAudio,AudioRoute,SpeechState,SpeechOutcome,CapturedAudio,SpeechContext,SpeechStyle} from './types.ts';
import {validVoiceProfile,validSpeechPin,NEUTRAL_SPEECH_STYLE,resolveSpeechStyle,validateSpeechAudio,verifySpeechResource,SpeechError,fail} from './validation.ts';
import {recognizeBoundedCommand} from './aic.ts';
export class AudioCoordinator{
  private active:string|null=null;
  acquire(token:string){if(this.active!==null)fail('SPEECH_BUSY');this.active=token;let released=false;return ()=>{if(!released&&this.active===token)this.active=null;released=true;};}
  busy(){return this.active!==null;}
}
export const DEFAULT_AUDIO_COORDINATOR=new AudioCoordinator();
const stamp=(s:SpeechContext)=>JSON.stringify(s);
const inputs=new Set(['phone_microphone','spine_microphone']),outputs=new Set(['phone_speaker','spine_speaker','earbuds']);
async function bounded<T>(promise:Promise<T>,signal:AbortSignal):Promise<T>{signal.throwIfAborted();let abort=()=>{};try{return await Promise.race([promise,new Promise<T>((_,reject)=>{abort=()=>reject(signal.reason);signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();})]);}finally{signal.removeEventListener('abort',abort);}}
/** Speak exact validated evidence without reading an arbitrarily truncated number/claim. */
export function speechText(result:AicResult):string{
  let text=result.reply;
  if(result.engineOutput?.actions.length&&!result.toolResult)return 'A device action was proposed. Completion has not been acknowledged.';
  if(result.knowledge?.status==='answered'){const k=result.knowledge;text=k.selectedIds.map(id=>k.hits.find(h=>h.record.id===id)!.record.text).join(' ');text+=' '+k.limitations.join(' ');}
  if(result.web){const w=result.web;text=w.answerFactIds.length?w.answerFactIds.map(id=>w.facts.find(f=>f.id===id)!.text).join(' '):'The retrieved information is insufficient or unavailable.';text+=' '+w.limitations.join(' ');}
  if(typeof text!=='string'||!text.trim()||text.length>1200||/[\u0000-\u0008<>]/.test(text))return fail('SPEECH_TEXT_LIMIT');return text.trim();
}
export class SpeechController{
  private readonly authority:SpeechAuthority;private readonly ports:SpeechPorts;private readonly dispatch:(text:string,id:string,signal:AbortSignal)=>Promise<AicResult>;
  private readonly profile:VoiceProfile;private readonly coordinator:AudioCoordinator;private readonly observe:(state:SpeechState)=>void;private readonly deadlineMs:number;
  private active:AbortController|null=null;private closed=false;private ownsAudio=false;private seen=new Set<string>();private contextEpoch='';
  constructor(options:{authority:SpeechAuthority;ports:SpeechPorts;profile:VoiceProfile;dispatch:(text:string,id:string,signal:AbortSignal)=>Promise<AicResult>;coordinator?:AudioCoordinator;onState?:(state:SpeechState)=>void;deadlineMs?:number}){
    if(!validVoiceProfile(options.profile))fail('SPEECH_PROFILE_INVALID');this.authority=options.authority;this.ports=options.ports;this.dispatch=options.dispatch;this.profile=structuredClone(options.profile);this.coordinator=options.coordinator??DEFAULT_AUDIO_COORDINATOR;this.observe=options.onState??(()=>{});this.deadlineMs=options.deadlineMs??45000;
    if(!Number.isSafeInteger(this.deadlineMs)||this.deadlineMs<100||this.deadlineMs>60000)fail('SPEECH_DEADLINE_INVALID');
  }
  private state(state:SpeechState){try{this.observe(state);}catch{/* Observers cannot change authorization. */}}
  private context(input:AudioRoute,output:AudioRoute){const c=structuredClone(this.authority.current());
    if(!c||!['basic','spindle_0_2','spindle_0_3'].includes(c.modeId)||!['studio','native','evaluation'].includes(c.environment)||typeof c.ownerId!=='string'||!c.ownerId||c.ownerId.length>128||typeof c.assistantId!=='string'||!c.assistantId||typeof c.epoch!=='string'||!c.epoch
      ||c.microphoneAllowed!==true||c.playbackAllowed!==true||!Array.isArray(c.inputRoutes)||!c.inputRoutes.includes(input)||!Array.isArray(c.outputRoutes)||!c.outputRoutes.includes(output)||!inputs.has(input)||!outputs.has(output))return fail('SPEECH_AUTHORIZATION_DENIED');
    if(c.voiceId!==this.profile.id||c.voiceVersion!==this.profile.version||!this.profile.languages.includes(c.locale))return fail('SPEECH_VOICE_MISMATCH');
    if(this.profile.status!=='approved'&&c.environment!=='evaluation')return fail('SPEECH_PROFILE_NOT_APPROVED');return c;
  }
  cancel(){this.active?.abort();}
  async dispose(){this.closed=true;this.cancel();if(!this.ownsAudio)return true;return Promise.race([Promise.allSettled([Promise.resolve().then(()=>this.ports.stopAll()),Promise.resolve().then(()=>this.ports.eraseTemporaryAudio())]).then(r=>r.every(x=>x.status==='fulfilled')),new Promise<boolean>(resolve=>setTimeout(()=>resolve(false),750))]);}
  async run(input:AudioRoute,output:AudioRoute,options:{style?:SpeechStyle;signal?:AbortSignal}={}):Promise<SpeechOutcome>{
    const outcome:SpeechOutcome={schemaVersion:1,status:'unavailable',code:'SPEECH_UNAVAILABLE',result:null,recognitionEngine:null,voiceId:null,warnings:[]};
    if(this.closed)return {...outcome,status:'denied',code:'SPEECH_DISPOSED'};if(this.active)return {...outcome,code:'SPEECH_BUSY'};
    const controller=new AbortController();this.active=controller;const deadline=AbortSignal.timeout(this.deadlineMs),signal=AbortSignal.any([controller.signal,options.signal??new AbortController().signal,deadline]);
    let captured:CapturedAudio|undefined,release:(()=>void)|undefined,timer:ReturnType<typeof setInterval>|undefined;const buffers:Uint8Array[]=[];
    let initialContext:string|null=null,completed=false;
    const released=new WeakMap<CapturedAudio,Promise<void>>();const close=async(c:CapturedAudio|undefined)=>{if(!c)return;let work=released.get(c);if(!work){work=Promise.resolve().then(()=>c.release());released.set(c,work);}await work;};
    try{
      signal.throwIfAborted();const c=this.context(input,output),epoch=stamp(c);initialContext=epoch;const unlock=this.coordinator.acquire(crypto.randomUUID());this.ownsAudio=true;release=()=>{unlock();this.ownsAudio=false;};
      if(this.contextEpoch!==epoch){this.seen.clear();this.contextEpoch=epoch;}
      const check=()=>{signal.throwIfAborted();if(epoch!==stamp(this.context(input,output)))fail('SPEECH_CONTEXT_CHANGED');};
      timer=setInterval(()=>{try{check();}catch{controller.abort();}},50);
      const style=resolveSpeechStyle(this.profile,options.style??NEUTRAL_SPEECH_STYLE);outcome.warnings=style.warnings;
      this.state('authorizing');if(!await bounded(this.authority.authorizeCapture(input,signal),signal))fail('SPEECH_CAPTURE_DENIED');check();
      const recognizer=c.modeId==='basic'?this.ports.commands:this.ports.stt;
      if(!recognizer||recognizer.offline!==true)return fail('SPEECH_OFFLINE_RECOGNIZER_UNAVAILABLE');
      this.state('capturing');const pending=this.ports.capture(input,signal);
      void pending.then(late=>{if(signal.aborted){late.audio.bytes.fill(0);void close(late).catch(()=>{});}},()=>{}).catch(()=>{});
      captured=await bounded(pending,signal);check();validateSpeechAudio(captured.audio,'input');buffers.push(captured.audio.bytes);
      if(typeof captured.utteranceId!=='string'||!/^[A-Za-z0-9_.-]{1,128}$/.test(captured.utteranceId))fail('SPEECH_UTTERANCE_INVALID');
      if(this.seen.has(captured.utteranceId))fail('SPEECH_DUPLICATE_UTTERANCE');if(this.seen.size>=128)fail('SPEECH_SESSION_CAPACITY');this.seen.add(captured.utteranceId);
      this.state('recognizing');const recognized=await bounded(recognizer.recognize(captured.audio,c.locale,signal),signal);check();
      if(recognized.engineId!==recognizer.id||recognized.language!==c.locale||recognized.complete!==true||typeof recognized.text!=='string'||!recognized.text.trim()||recognized.text.length>500||/[<>\u0000-\u001f]/.test(recognized.text)||/^\s*[\[(](?:blank[_ ]audio|silence|music|noise)[\])]/i.test(recognized.text)
        ||!Array.isArray(recognized.alternatives)||recognized.alternatives.length>1||recognized.alternatives.some(x=>x!==recognized.text)||recognized.confidence!==null&&(typeof recognized.confidence!=='number'||!Number.isFinite(recognized.confidence)||recognized.confidence<.85||recognized.confidence>1))fail('SPEECH_RECOGNITION_UNCERTAIN');
      outcome.recognitionEngine=recognizer.id;
      const command=c.modeId==='basic'?recognizeBoundedCommand(recognized.text,this.ports.commands?.library??[]):null;
      if(c.modeId==='basic'&&!command)fail('SPEECH_COMMAND_NOT_RECOGNIZED');
      // Capture must end before AIC/speaker work: half-duplex prevents self-triggered replies.
      await bounded(close(captured),signal);captured.audio.bytes.fill(0);
      this.state('thinking');const result=await bounded(this.dispatch(command?.text??recognized.text,captured.utteranceId,signal),signal);check();outcome.result=result;
      if(result.status==='cancelled'||result.status==='indeterminate')fail('SPEECH_INTELLIGENCE_UNCERTAIN');
      const ids=result.engineOutput?.speech.map(s=>s.key)??[];let audio:SpeechAudio[]=[];
      if(ids.length&&this.profile.recordings&&this.ports.recordings){
        const recordings=await bounded(this.ports.recordings.resolve(structuredClone(this.profile),ids,signal),signal);check();
        if(recordings.length!==ids.length)fail('SPEECH_RECORDING_MISSING');
        for(const [index,recording] of recordings.entries()){if(recording.identityId!==this.profile.identityId||recording.packId!==this.profile.recordings.packId||recording.packVersion!==this.profile.recordings.version)fail('SPEECH_VOICE_MISMATCH');validateSpeechAudio(recording.audio,'output');buffers.push(recording.audio.bytes);const expected=this.profile.recordings.resources.find(p=>p.id===ids[index]);if(!expected)fail('SPEECH_RECORDING_MISSING');await verifySpeechResource(recording.audio.bytes,expected!);audio.push(recording.audio);}
      }else{
        if(c.modeId==='basic')fail('SPEECH_BASIC_RECORDING_REQUIRED');
        const tts=this.ports.tts,synthesis=this.profile.synthesis;
        if(!synthesis||!tts||tts.offline!==true||tts.id!==synthesis.engineId)return fail('SPEECH_DYNAMIC_UNAVAILABLE');
        if(!validSpeechPin(tts.model)||!(['id','version','bytes','sha256','license','attribution'] as const).every(key=>tts.model[key]===synthesis.model[key]))fail('SPEECH_MODEL_MISMATCH');
        if(this.profile.recordings&&this.profile.consistency.status!=='validated')fail('SPEECH_IDENTITY_NOT_VALIDATED');
        this.state('synthesizing');const pendingAudio=tts.synthesize(speechText(result),structuredClone(this.profile),structuredClone(style.style),signal);
        void pendingAudio.then(late=>{if(signal.aborted)late.bytes.fill(0);},()=>{}).catch(()=>{});
        const rendered=await bounded(pendingAudio,signal);if(rendered?.bytes instanceof Uint8Array)buffers.push(rendered.bytes);validateSpeechAudio(rendered,'output');audio=[rendered];
      }
      check();outcome.voiceId=this.profile.id;
      this.state('playing');for(const frame of audio){check();await bounded(this.ports.playback(frame,output,signal),signal);}
      check();completed=true;return {...outcome,status:'completed',code:'SPEECH_COMPLETED'};
    }catch(error){const timedOut=deadline.aborted&&!controller.signal.aborted&&!options.signal?.aborted,code=signal.aborted?(timedOut?'SPEECH_TIMEOUT':'SPEECH_CANCELLED'):error instanceof SpeechError?error.code:'SPEECH_PROCESSING_FAILED';const cancelled=signal.aborted&&!timedOut;
      if(signal.aborted||/DENIED|MISMATCH|NOT_APPROVED|CONTEXT/.test(code))outcome.result=null;
      this.state(cancelled?'cancelled':'failed');return {...outcome,status:cancelled?'cancelled':/DENIED|MISMATCH|NOT_APPROVED/.test(code)?'denied':'unavailable',code};
    }finally{
      if(timer)clearInterval(timer);for(const buffer of buffers)buffer.fill(0);
      if(captured?.audio?.bytes instanceof Uint8Array)captured.audio.bytes.fill(0);
      // Cleanup runs on a separate bounded budget even after the request signal is aborted.
      const cleanup=Promise.allSettled([Promise.resolve().then(()=>close(captured)),Promise.resolve().then(()=>release?this.ports.stopAll():undefined),Promise.resolve().then(()=>release?this.ports.eraseTemporaryAudio():undefined)]);
      let cleanupTimer:ReturnType<typeof setTimeout>|undefined;
      const cleaned=await Promise.race([cleanup.then(r=>r.every(x=>x.status==='fulfilled')),new Promise<boolean>(resolve=>{cleanupTimer=setTimeout(()=>resolve(false),750);})]);
      if(cleanupTimer)clearTimeout(cleanupTimer);this.active=null;
      if(cleaned)release?.();else {this.state('failed');void cleanup.then(r=>{if(r.every(x=>x.status==='fulfilled'))release?.();});return {...outcome,status:'unavailable',code:'SPEECH_CLEANUP_UNCONFIRMED',result:null};}
      if(initialContext!==null){let current=false;try{current=initialContext===stamp(this.context(input,output));}catch{}if(!current)return {...outcome,status:'denied',code:'SPEECH_CONTEXT_CHANGED',result:null};}
      if(completed&&signal.aborted){this.state('cancelled');return {...outcome,status:'cancelled',code:deadline.aborted?'SPEECH_TIMEOUT':'SPEECH_CANCELLED',result:null};}
      if(completed)this.state('completed');
    }
  }
}
