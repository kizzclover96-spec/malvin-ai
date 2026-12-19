import type {VoiceClip,ResourceEntry} from '../studio/types'
export interface VoiceReference {id:string;version:string;sha256:string;bytes:number}
export interface VoiceLibrary {bytes:Uint8Array;sha256:string;reference:VoiceReference;manifest:{
  format:'alex-voice-library';version:1;packId:string;packVersion:string;resources:ResourceEntry[]}}
export const pad=(n:number)=>Math.ceil(n/4)*4
export async function digest(data:Uint8Array){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',Uint8Array.from(data).buffer)),v=>v.toString(16).padStart(2,'0')).join('')}
export function validVoiceReference(x:unknown):x is VoiceReference {
  if(!x||typeof x!=='object'||Array.isArray(x))return false
  const p=x as Record<string,unknown>
  return Object.keys(p).sort().join() === 'bytes,id,sha256,version' &&
    typeof p.id==='string'&&/^[a-z0-9-]{1,48}$/.test(p.id)&&typeof p.version==='string'&&/^\d+\.\d+\.\d+$/.test(p.version)&&
    typeof p.sha256==='string'&&/^[a-f0-9]{64}$/.test(p.sha256)&&Number.isSafeInteger(p.bytes)&&Number(p.bytes)>48&&Number(p.bytes)<=6*1024*1024
}
export async function buildVoiceLibrary(id:string,version:string,clips:Map<string,VoiceClip>):Promise<VoiceLibrary>{
  const resources:ResourceEntry[]=[],chunks:Uint8Array[]=[];let offset=0
  for(const [key,c] of [...clips].sort(([a],[b])=>a.localeCompare(b))){
    if(!key.startsWith(id+'::'))continue
    const data=new Uint8Array(c.adpcm??c.mp3??c.pcm)
    resources.push({id:key.slice(id.length+2),kind:'voice',voicePackId:id,format:c.adpcm?'adpcm_ima_wav':c.mp3?'mp3':'pcm_s16le',rate:c.mp3?24000:c.rate,channels:1,bits:16,offset,size:data.length,sha256:await digest(data)})
    chunks.push(data);offset+=pad(data.length)
  }
  if(!resources.length||resources.length>512)throw Error('Voice library resource count invalid')
  const manifest={format:'alex-voice-library' as const,version:1 as const,packId:id,packVersion:version,resources}
  const json=new TextEncoder().encode(JSON.stringify(manifest)),bytes=new Uint8Array(16+pad(json.length)+offset+32)
  if(json.length>192*1024)throw Error('Voice manifest too large')
  bytes.set([65,86,80,75,1,0,0,0]);const view=new DataView(bytes.buffer)
  view.setUint32(8,json.length,true);view.setUint32(12,offset,true);bytes.set(json,16)
  chunks.forEach((b,i)=>bytes.set(b,16+pad(json.length)+resources[i].offset))
  const hash=await digest(bytes.subarray(0,-32))
  bytes.set(Uint8Array.from(hash.match(/../g)!,v=>parseInt(v,16)),bytes.length-32)
  const reference={id,version,sha256:hash,bytes:bytes.length}
  if(!validVoiceReference(reference))throw Error('Invalid voice identity')
  return {bytes,sha256:hash,reference,manifest}
}
export async function verifyVoiceLibrary(bytes:Uint8Array,reference:VoiceReference){
  if(!validVoiceReference(reference)||bytes.length!==reference.bytes||bytes.length<48||
    String.fromCharCode(...bytes.slice(0,4))!=='AVPK'||bytes[4]!==1||bytes[5]||bytes[6]||bytes[7])throw Error('Invalid voice envelope')
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),n=view.getUint32(8,true),length=view.getUint32(12,true),start=16+pad(n)
  if(n<2||n>192*1024||start+length+32!==bytes.length||bytes.slice(16+n,start).some(Boolean))throw Error('Invalid voice framing')
  const hash=await digest(bytes.subarray(0,-32))
  if(hash!==reference.sha256||Array.from(bytes.slice(-32),v=>v.toString(16).padStart(2,'0')).join('')!==hash)throw Error('Invalid voice digest')
  const manifest:VoiceLibrary['manifest']=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.slice(16,16+n)))
  if(manifest.format!=='alex-voice-library'||manifest.version!==1||manifest.packId!==reference.id||manifest.packVersion!==reference.version||
    !Array.isArray(manifest.resources)||!manifest.resources.length||manifest.resources.length>512)throw Error('Invalid voice identity')
  let cursor=0;const ids=new Set<string>()
  for(const r of manifest.resources){
    if(!r||!r.id||ids.has(r.id)||r.kind!=='voice'||r.voicePackId!==reference.id||r.offset!==cursor||
      !Number.isSafeInteger(r.size)||r.size<1||r.size>length-cursor||!['pcm_s16le','mp3','adpcm_ima_wav'].includes(r.format)||
      r.channels!==1||r.bits!==16||r.rate!==(r.format==='mp3'?24000:16000))throw Error('Invalid voice resource')
    if(await digest(bytes.slice(start+cursor,start+cursor+r.size))!==r.sha256||
       bytes.slice(start+cursor+r.size,start+cursor+pad(r.size)).some(Boolean))throw Error('Invalid voice resource hash')
    ids.add(r.id);cursor+=pad(r.size)
  }
  if(cursor!==length)throw Error('Voice payload length mismatch')
  return manifest
}
