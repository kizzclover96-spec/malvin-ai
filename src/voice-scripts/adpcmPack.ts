import type {VoiceClip} from '../studio/types'
export type AdpcmPack={format:'adpcm_ima_wav';sampleRate:16000;channels:1;blockAlign:1024;bytes:number;sha256:string;responses:{
  id:string;sourceId:string;text:string;offset:number;bytes:number;sha256:string;startSample:number;endSample:number}[]}
const steps=[7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,50,55,60,66,73,80,88,97,107,118,130,143,157,173,190,209,230,253,279,307,337,371,408,449,494,544,598,658,724,796,876,963,1060,1166,1282,1411,1552,1707,1878,2066,2272,2499,2749,3024,3327,3660,4026,4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,11487,12635,13899,15289,16818,18500,20350,22385,24623,27086,29794,32767]
const indexDelta=[-1,-1,-1,-1,2,4,6,8]
const sha=async(b:ArrayBuffer)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('')
export function decodeImaWav(data:Uint8Array,start:number,end:number):ArrayBuffer {
  const view=new DataView(data.buffer,data.byteOffset,data.byteLength)
  const u32=(p:number)=>view.getUint32(p,true),u16=(p:number)=>view.getUint16(p,true)
  if(data.length<64||String.fromCharCode(...data.slice(0,4))!=='RIFF'||u32(4)+8!==data.length||
     String.fromCharCode(...data.slice(8,12))!=='WAVE')throw Error('Invalid WAV header')
  let pos=12,fmt=false,offset=-1,size=0,samples=0
  while(pos+8<=data.length){
    const tag=String.fromCharCode(...data.slice(pos,pos+4)),length=u32(pos+4),payload=pos+8
    if(length>data.length-payload)throw Error('Invalid WAV chunk')
    if(tag==='fmt '){if(fmt||length<20||u16(payload)!==17||u16(payload+2)!==1||u32(payload+4)!==16000||
      u16(payload+12)!==1024||u16(payload+14)!==4||u16(payload+16)!==2||u16(payload+18)!==2041)
      throw Error('Unsupported IMA format');fmt=true}
    if(tag==='fact'){if(length<4)throw Error('Invalid WAV samples');samples=u32(payload)}
    if(tag==='data'){if(offset>=0)throw Error('Duplicate audio data');offset=payload;size=length}
    pos=payload+length+(length&1)
  }
  if(!fmt||offset<0||!samples||size%1024||start<0||end>samples||start>=end||pos!==data.length)
    throw Error('Invalid IMA audio bounds')
  const out=new Int16Array(end-start),blocks=size/1024
  if(samples>blocks*2041||samples<=(blocks-1)*2041)throw Error('Invalid block count')
  for(let block=0;block<blocks;block++){
    const at=offset+block*1024
    let predictor=view.getInt16(at,true),index=data[at+2]
    if(index>88||data[at+3]!==0)throw Error('Invalid IMA block')
    const first=block*2041
    if(first>=start&&first<end)out[first-start]=predictor
    for(let i=1;i<2041;i++){
      const b=data[at+4+((i-1)>>1)],code=((i-1)&1)?b>>4:b&15,step=steps[index]
      let diff=step>>3
      if(code&1)diff+=step>>2
      if(code&2)diff+=step>>1
      if(code&4)diff+=step
      predictor=Math.max(-32768,Math.min(32767,predictor+((code&8)?-diff:diff)))
      index=Math.max(0,Math.min(88,index+indexDelta[code&7]))
      const n=first+i
      if(n>=start&&n<end)out[n-start]=predictor
    }
  }
  return out.buffer
}
export function validAdpcm(p:AdpcmPack,required:string[]){
  if(!p||p.format!=='adpcm_ima_wav'||p.sampleRate!==16000||p.channels!==1||p.blockAlign!==1024||
     !Number.isSafeInteger(p.bytes)||p.bytes>6*1024*1024||!/^[a-f0-9]{64}$/.test(p.sha256)||
     !Array.isArray(p.responses)||p.responses.length!==259)return false
  let cursor=0;const ids=new Set<string>(),sources=new Set<string>()
  for(const r of p.responses){
    if(!r||!(/^[a-z][a-z0-9_]{0,63}$/.test(r.id))||ids.has(r.id)||sources.has(r.sourceId)||
      !/^MH_[A-Z0-9_]+$/.test(r.sourceId)||!r.text||r.offset!==cursor||
      !Number.isSafeInteger(r.bytes)||r.bytes<64||!/^[a-f0-9]{64}$/.test(r.sha256)||
      !Number.isInteger(r.startSample)||!Number.isInteger(r.endSample)||r.startSample<0||
      r.endSample<=r.startSample)return false
    ids.add(r.id);sources.add(r.sourceId);cursor+=Math.ceil(r.bytes/4)*4
  }
  return cursor===p.bytes&&required.every(id=>ids.has(id))
}
export async function decodeAdpcmPack(p:AdpcmPack,required:string[],buffer:ArrayBuffer):Promise<VoiceClip[]>{
  if(!validAdpcm(p,required)||buffer.byteLength!==p.bytes||await sha(buffer)!==p.sha256)
    throw Error('Sophie archive verification failed')
  const all=new Uint8Array(buffer)
  return Promise.all(p.responses.map(async r=>{
    const chunk=buffer.slice(r.offset,r.offset+r.bytes)
    if(await sha(chunk)!==r.sha256||all.slice(r.offset+r.bytes,r.offset+Math.ceil(r.bytes/4)*4).some(Boolean))
      throw Error('Sophie resource failed integrity')
    return {id:r.id,name:r.id+'.wav',rate:16000,channels:1 as const,
      pcm:decodeImaWav(new Uint8Array(chunk),r.startSample,r.endSample),adpcm:chunk}
  }))
}
