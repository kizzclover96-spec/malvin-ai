import type {EngineQuery,WebPort} from '../aic/types.ts';
import type {AleXWebIntelligence} from './engine.ts';
import {detectSearchIntent,fail} from './policy.ts';
import type {WebResult} from './types.ts';
import type {AleXMemoryIntelligence} from '../ami/memory.ts';
import {emptyResult} from './evidence.ts';
export function createAwiPort(engine:AleXWebIntelligence):WebPort{
  const port:WebPort=async(query,signal)=>{
    if(query.source==='external'){const web=emptyResult('denied','AWI_UNTRUSTED_ORIGIN');return {reply:web.reply,confidence:0,web};}
    const result=await engine.search(query.text,signal);return {reply:result.reply,confidence:result.status==='answered'?0.6:0,web:result};
  };
  port.supportsOfflineCache=true;port.noRetainedResults=true;
  port.matchesIntent=(query:EngineQuery)=>{try{return detectSearchIntent(query.text).explicit;}catch{return /\b(search|online|sources|latest|current)\b/i.test(query.text);}};
  port.isTimeSensitive=text=>{try{return detectSearchIntent(text).timeSensitive;}catch{return true;}};return port;
}
/** Explicit snapshot retention only; never promotes external evidence into confirmed owner facts. */
export async function retainExternalKnowledge(memory:AleXMemoryIntelligence,result:WebResult,sourceId:string,requestId:string,
  approve:(snapshot:unknown,signal:AbortSignal)=>Promise<boolean>,signal:AbortSignal=new AbortController().signal){
  const source=result.sources.find(s=>s.id===sourceId);if(!source)return fail('AWI_SOURCE_UNKNOWN');
  const snapshot={schemaVersion:1,sourceUrl:source.url,sourceTitle:source.title,provider:source.provider,retrievedAt:source.retrievedAt,publishedAt:source.publishedAt,
    expiresAt:source.expiresAt,information:result.facts.filter(f=>f.sourceId===source.id).slice(0,1).map(f=>f.text.slice(0,180)),confidence:source.credibility.score,
    provenance:'external_snapshot_not_owner_fact',attribution:source.attribution,license:source.license};
  if(!await approve(structuredClone(snapshot),signal))return fail('AWI_RETENTION_NOT_APPROVED');signal.throwIfAborted();
  const content=JSON.stringify(snapshot);if(content.length>1000)return fail('AWI_RETENTION_TOO_LARGE');
  return memory.execute({schemaVersion:1,requestId,operation:'create',item:{category:'external_knowledge',topic:source.title.slice(0,120),content,
    roleId:null,assertion:'inferred',confidence:source.credibility.score,reference:source.url.slice(0,160),ttlDays:1}},signal);
}
