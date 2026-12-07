import {fail,speechSha256} from './validation.ts';
export interface SpeechFragment{streamId:string;sequence:number;payload:Uint8Array}
/** Typed experimental fragmentation reference, NOT the installed firmware BLE protocol. */
export function fragmentSpeech(bytes:Uint8Array,streamId:string,payloadBytes=160):SpeechFragment[]{
  if(!/^[a-zA-Z0-9_-]{1,64}$/.test(streamId)||!Number.isSafeInteger(payloadBytes)||payloadBytes<32||payloadBytes>512||!bytes.length||bytes.length>960000)fail('SPEECH_FRAGMENT_INVALID');
  const frames:SpeechFragment[]=[];for(let at=0;at<bytes.length;at+=payloadBytes)frames.push({streamId,sequence:frames.length,payload:bytes.slice(at,at+payloadBytes)});return frames;
}
export class SpeechReassembly{
  private readonly bytes:Uint8Array;private offset=0;private next=0;private closed=false;private readonly streamId:string;private readonly expectedHash:string;private readonly binding:()=>string|null;private readonly initial:string;private readonly deadline:number;
  constructor(streamId:string,size:number,sha256:string,binding:()=>string|null,timeoutMs=5000){if(!/^[a-zA-Z0-9_-]{1,64}$/.test(streamId)||!Number.isSafeInteger(size)||size<1||size>960000||!/^[a-f0-9]{64}$/.test(sha256)||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>30000)fail('SPEECH_STREAM_INVALID');const token=binding();if(!token)fail('SPEECH_STREAM_UNAUTHORIZED');this.streamId=streamId;this.bytes=new Uint8Array(size);this.expectedHash=sha256;this.binding=binding;this.initial=token!;this.deadline=performance.now()+timeoutMs;}
  private check(){if(this.closed||performance.now()>this.deadline||this.binding()!==this.initial){this.cancel();fail('SPEECH_STREAM_EXPIRED');}}
  push(frame:SpeechFragment){try{this.check();if(frame.streamId!==this.streamId||!Number.isSafeInteger(frame.sequence)||frame.sequence!==this.next||!(frame.payload instanceof Uint8Array)||!frame.payload.length||frame.payload.length>512||this.offset+frame.payload.length>this.bytes.length)fail('SPEECH_SEQUENCE_INVALID');this.bytes.set(frame.payload,this.offset);this.offset+=frame.payload.length;this.next++;if(this.next>30000)fail('SPEECH_FRAGMENT_LIMIT');}catch(error){this.cancel();throw error;}}
  async finish(){try{this.check();if(this.offset!==this.bytes.length||await speechSha256(this.bytes)!==this.expectedHash)fail('SPEECH_STREAM_INTEGRITY');this.check();const result=this.bytes.slice();this.cancel();return result;}catch(error){this.cancel();throw error;}}
  cancel(){this.bytes.fill(0);this.closed=true;}
}
