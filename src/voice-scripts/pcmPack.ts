/** Developer-only, predecoded PCM. Each slice becomes a normal ANTP resource. */
export type PcmPack = {
  format:'pcm_s16le';sampleRate:16000;channels:1;bytes:number;sha256:string
  responses:{id:string;sourceId:string;text:string;bytes:number;offset:number;sha256:string;sourceSha256:string}[]
}
const digest=(s:string)=>typeof s==='string' && /^[a-f0-9]{64}$/.test(s)
export function validPcm(p:PcmPack,required:string[]){
  if(!p||p.format!=='pcm_s16le'||p.sampleRate!==16000||p.channels!==1||!digest(p.sha256)||
    !Array.isArray(p.responses)||!p.responses.length||p.responses.length>256||p.bytes>6*1024*1024)return false
  let offset=0
  const ids=new Set<string>(),sources=new Set<string>()
  for(const r of p.responses){
    if(!r||typeof r.id!=='string'||!/^[a-z][a-z0-9_]{0,63}$/.test(r.id)||ids.has(r.id)||
      typeof r.sourceId!=='string'||!r.sourceId||sources.has(r.sourceId)||typeof r.text!=='string'||!r.text.trim()||
      !Number.isSafeInteger(r.bytes)||r.bytes<=0||r.bytes%2||r.offset!==offset||!digest(r.sha256)||!digest(r.sourceSha256))return false
    ids.add(r.id);sources.add(r.sourceId);offset+=Math.ceil(r.bytes/4)*4
  }
  return p.bytes===offset&&required.every(id=>ids.has(id))
}
async function hash(data:ArrayBuffer){
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('')
}
export async function decodePack(p:PcmPack,required:string[],buffer:ArrayBuffer){
  if(!validPcm(p,required)||buffer.byteLength!==p.bytes||await hash(buffer)!==p.sha256)throw Error('Voice archive failed verification')
  return Promise.all(p.responses.map(async r=>{
    const end=r.offset+r.bytes,pcm=buffer.slice(r.offset,end)
    if(await hash(pcm)!==r.sha256||new Uint8Array(buffer,end,(4-end%4)%4).some(Boolean))throw Error('Invalid voice resource '+r.id)
    return {id:r.id,name:r.id+'.pcm',pcm,rate:p.sampleRate,channels:1 as const}
  }))
}
