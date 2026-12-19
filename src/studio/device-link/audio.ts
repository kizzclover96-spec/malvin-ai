import {encodeIma,decodeIma} from './adpcm.ts';
export interface AudioDescriptor {version:1;stream:number;codec:'ima-adpcm-16k-v1';samples:number;bytes:number;sha256:string}
export interface AudioAck {next:number;credit:number}
export interface AudioPeer {begin(d:AudioDescriptor):Promise<AudioAck>;push(packet:Uint8Array):Promise<AudioAck>;finish():Promise<{verified:true;played:boolean}>;cancel():Promise<void>}
export const digest=async(bytes:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(bytes).buffer)),v=>v.toString(16).padStart(2,'0')).join('');
export function audioPacket(stream:number,seq:number,bytes:Uint8Array){
 if(!Number.isSafeInteger(stream)||stream<1||stream>0xffffffff||!Number.isSafeInteger(seq)||seq<0||seq>=1875||bytes.length!==132)throw Error('AUDIO_PACKET_INVALID');const out=new Uint8Array(152),v=new DataView(out.buffer);out.set([0x41,0x37,1,0]);v.setUint32(4,stream,true);v.setUint32(8,seq,true);v.setUint32(12,seq*132,true);v.setUint16(16,132,true);v.setUint16(18,256,true);out.set(bytes,20);return out;
}
/** Operates only INSIDE a native-authenticated purpose-bound channel; a hash is not authentication. */
export class AudioReceiver implements AudioPeer {
 private descriptor:AudioDescriptor|null=null;private data:Uint8Array|null=null;private next=0;private initial='';private deadline=0;private used=new Set<number>();private completed:{stream:number;receipt:{verified:true;played:boolean}}|null=null;
 private binding:()=>string|null;private deliver:(pcm:Int16Array,signal:AbortSignal)=>Promise<boolean>;private clock:()=>number;private playing=new AbortController();
 constructor(binding:()=>string|null,deliver:(pcm:Int16Array,signal:AbortSignal)=>Promise<boolean>,clock=()=>performance.now()){this.binding=binding;this.deliver=deliver;this.clock=clock;}
 private check(){if(!this.initial||this.binding()!==this.initial||this.clock()>this.deadline){this.clear();throw Error('AUDIO_AUTHORIZATION_EXPIRED');}}
 private clear(){this.data?.fill(0);this.data=null;this.descriptor=null;this.next=0;}
 async begin(d:AudioDescriptor){
  const token=this.binding();if(!token)throw Error('AUTHENTICATED_AUDIO_REQUIRED');if(this.descriptor)throw Error('AUDIO_BUSY');if(this.used.size>=16)throw Error('AUDIO_SESSION_CAPACITY');
  if(d.version!==1||d.codec!=='ima-adpcm-16k-v1'||!Number.isSafeInteger(d.stream)||d.stream<1||d.stream>0xffffffff||!Number.isSafeInteger(d.samples)||d.samples<1||d.samples>480000||d.bytes!==Math.ceil(d.samples/256)*132||d.bytes>247500||!/^[a-f0-9]{64}$/.test(d.sha256)||this.used.has(d.stream))throw Error('AUDIO_DESCRIPTOR_INVALID');
  this.completed=null;this.playing=new AbortController();this.initial=token;this.deadline=this.clock()+45000;this.descriptor={...d};this.data=new Uint8Array(d.bytes);this.next=0;this.used.add(d.stream);return {next:0,credit:4};
 }
 async push(packet:Uint8Array){try{this.check();const d=this.descriptor;if(!d||!this.data||!(packet instanceof Uint8Array)||packet.length!==152)throw Error('AUDIO_PACKET_INVALID');const v=new DataView(packet.buffer,packet.byteOffset,packet.byteLength),seq=v.getUint32(8,true);if(packet[0]!==65||packet[1]!==55||packet[2]!==1||packet[3]!==0||v.getUint32(4,true)!==d.stream||v.getUint32(12,true)!==seq*132||v.getUint16(16,true)!==132||v.getUint16(18,true)!==256||seq>this.next||seq*132+132>d.bytes)throw Error('AUDIO_SEQUENCE_INVALID');if(seq<this.next){for(let i=0;i<132;i++)if(this.data[seq*132+i]!==packet[20+i])throw Error('AUDIO_DUPLICATE_CHANGED');}else{this.data.set(packet.subarray(20),seq*132);this.next++;}return {next:this.next,credit:4};}catch(e){this.clear();throw e;}}
 async finish(){this.check();if(this.completed)return this.completed.receipt;const d=this.descriptor;if(!d||!this.data||this.next*132!==d.bytes)throw Error('AUDIO_INCOMPLETE');const data=this.data;
  try{if(await digest(data)!==d.sha256)throw Error('AUDIO_INTEGRITY');this.check();const pcm=decodeIma(data,d.samples);const poll=setInterval(()=>{try{this.check();}catch{this.playing.abort();}},50);try{const played=await this.deliver(pcm,this.playing.signal);this.playing.signal.throwIfAborted();this.check();this.completed={stream:d.stream,receipt:{verified:true,played}};return this.completed.receipt;}finally{clearInterval(poll);pcm.fill(0);}}finally{this.clear();}
 }
 async cancel(){this.playing.abort();this.clear();this.initial='';this.completed=null;}
}
/** At most four 152-byte frames in flight; stop-and-wait ACK checkpoints bound retries/resources. */
export async function sendAudio(pcm:Int16Array,stream:number,peer:AudioPeer,binding:()=>string|null,signal:AbortSignal){
 const token=binding();if(!token)throw Error('AUTHENTICATED_AUDIO_REQUIRED');const encoded=encodeIma(pcm),until=performance.now()+45000;const check=()=>{signal.throwIfAborted();if(binding()!==token||performance.now()>until)throw Error('AUDIO_AUTHORIZATION_EXPIRED');};
 const bounded=<T>(work:Promise<T>,limit=2000)=>new Promise<T>((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('AUDIO_ACK_TIMEOUT')),limit),abort=()=>reject(signal.reason);signal.addEventListener('abort',abort,{once:true});work.then(resolve,reject).finally(()=>{clearTimeout(timeout);signal.removeEventListener('abort',abort);});});
 try{check();let ack=await bounded(peer.begin({version:1,stream,codec:'ima-adpcm-16k-v1',samples:pcm.length,bytes:encoded.length,sha256:await digest(encoded)}));let next=0,retries=0;const blocks=encoded.length/132;
  while(next<blocks){check();if(!Number.isSafeInteger(ack.next)||ack.next!==next||!Number.isSafeInteger(ack.credit)||ack.credit<1||ack.credit>4)throw Error('AUDIO_ACK_INVALID');const end=Math.min(blocks,next+ack.credit);let sent=next;
   try{while(sent<end){check();ack=await bounded(peer.push(audioPacket(stream,sent,encoded.subarray(sent*132,(sent+1)*132))));sent++;if(sent%4===0)await new Promise<void>(r=>setTimeout(r,0));if(!Number.isSafeInteger(ack.next)||ack.next<next||ack.next>sent||!Number.isSafeInteger(ack.credit)||ack.credit<1||ack.credit>4)throw Error('AUDIO_ACK_INVALID');}if(ack.next<=next)throw Error('AUDIO_ACK_INVALID');next=ack.next;retries=0;}catch(e){check();if(!(e instanceof Error)||e.message!=='AUDIO_ACK_TIMEOUT'||++retries>2)throw e;ack={next,credit:1};}
  }check();const result=await bounded(peer.finish(),Math.max(1,Math.min(30000,until-performance.now())));check();if(result.verified!==true)throw Error('AUDIO_NOT_VERIFIED');return result;
 }catch(e){await Promise.race([peer.cancel().catch(()=>{}),new Promise<void>(r=>setTimeout(r,500))]);throw e;}finally{encoded.fill(0);}
}
