import type {Comparison,Document,Fact,SearchIntent,WebResult} from './types.ts';
import {instructionLike,object,fail} from './policy.ts';
const normalized=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
export function compareFacts(facts:Fact[]):Comparison{
  const groups=new Map<string,Fact[]>();
  for(const f of facts){if(f.kind!=='quantity')continue;const key=JSON.stringify([normalized(f.subject),f.predicate,f.unit,f.asOf]);groups.set(key,[...(groups.get(key)??[]),f]);}
  const result:Comparison={conflicts:[],agreements:[]};
  for(const[key,group]of groups){if(group.length<2)continue;const values=new Set(group.map(f=>normalized(f.value)));
    if(values.size>1)result.conflicts.push({key,factIds:group.map(f=>f.id)});
    else if(new Set(group.map(f=>f.sourceId)).size>1)result.agreements.push({key,factIds:group.map(f=>f.id)});
  }return result;
}
export function rankDocuments(documents:Document[],intent:SearchIntent):Document[]{
  const terms=normalized(intent.subject).split(/\W+/).filter(w=>w.length>2);
  return [...documents].sort((a,b)=>{
    const score=(d:Document)=>terms.filter(t=>normalized(d.source.title+' '+d.facts.map(f=>f.text).join(' ')).includes(t)).length+d.source.credibility.score+(normalized(d.source.title)===normalized(intent.subject)?5:0);
    return score(b)-score(a)||a.source.id.localeCompare(b.source.id);
  });
}
export function validateDocuments(documents:Document[],now:number):Document[]{
  const ids=new Set<string>(),factIds=new Set<string>();
  return documents.filter(d=>{
    if(!object(d)||!object(d.source)||!Array.isArray(d.facts))return false;
    const s=d.source;let url:URL;try{url=new URL(s.url);}catch{return false;}
    if(url.protocol!=='https:'||url.port||url.username||url.password||url.hash||s.title.length>200||!s.title||!Number.isSafeInteger(s.retrievedAt)||s.retrievedAt>now||s.expiresAt<=s.retrievedAt||ids.has(s.id))return false;
    if(!((s.provider==='wikipedia'&&url.hostname==='en.wikipedia.org')||(s.provider==='wikidata'&&url.hostname==='www.wikidata.org'&&/^\/wiki\/Q[1-9]\d*$/.test(url.pathname))||(s.provider==='crossref'&&url.hostname==='doi.org')))return false;
    if(instructionLike(s.title))return false;ids.add(s.id);
    const facts=d.facts.filter(f=>{
      if(!object(f)||f.sourceId!==s.id||typeof f.id!=='string'||factIds.has(f.id)||typeof f.text!=='string'||!f.text||f.text.length>400||typeof f.value!=='string'||f.value.length>240||instructionLike(f.text))return false;
      if(f.kind==='quantity'&&!/^[+-]?\d+(?:\.\d+)?$/.test(f.value))return false;
      factIds.add(f.id);return true;
    }).slice(0,3);
    return facts.length>0&&(d.facts=facts,true);
  });
}
export function emptyResult(status:WebResult['status'],code:string,limitations:string[]=[]):WebResult{
  return {schemaVersion:1,status,code,reply:status==='denied'?'This lookup is not authorized.':'No sufficiently current, supported information is available.',
    sources:[],facts:[],citations:[],comparison:{conflicts:[],agreements:[]},freshness:'insufficient',limitations,generated:false,cache:'miss',answerFactIds:[]};
}
export function constructAnswer(documents:Document[],intent:SearchIntent,now:number,limitations:string[]=[]):WebResult{
  const sources=documents.map(d=>d.source),facts=documents.flatMap(d=>d.facts),comparison=compareFacts(facts);
  const citations=sources.map((s,i)=>({label:'S'+(i+1),sourceId:s.id}));const labels=new Map(citations.map(c=>[c.sourceId,c.label]));
  const conflicts=new Set(comparison.conflicts.flatMap(c=>c.factIds));
  const recentFacts=intent.timeSensitive?facts.filter(f=>(intent.kind!=='academic'||f.predicate==='published work')&&f.asOf&&Number.isFinite(Date.parse(f.asOf))&&Date.parse(f.asOf)<=now&&now-Date.parse(f.asOf)<=30*86400000):facts;
  const selected=recentFacts.filter(f=>!conflicts.has(f.id)).slice(0,3);
  if(intent.timeSensitive&&recentFacts.length===0)limitations.push('No verified measurement/publication within 30 days; retrieval time is not fact freshness.');
  if(comparison.conflicts.length)limitations.push('Conflicting same-date quantities were not resolved automatically.');
  const lines=selected.map(f=>`${f.text} [${labels.get(f.sourceId)}]`);
  const references=citations.map(c=>{const s=sources.find(s=>s.id===c.sourceId)!;return `[${c.label}] ${s.title} — ${s.url} — ${s.attribution}`;});
  return {schemaVersion:1,status:selected.length&&!limitations.length?'answered':sources.length?'partial':'unavailable',code:selected.length?'AWI_EVIDENCE_READY':comparison.conflicts.length?'AWI_CONFLICT':'AWI_INSUFFICIENT_EVIDENCE',
    reply:[...(lines.length?lines:['Information is insufficient or conflicting; no unsupported answer was generated.']),...limitations,...references].join('\n'),sources,facts,citations,comparison,
    freshness:intent.timeSensitive&&!recentFacts.length?'insufficient':'fresh',limitations,generated:false,cache:'miss',answerFactIds:selected.map(f=>f.id)};
}
/** Local model chooses only existing extractive facts. It cannot manufacture prose, numbers or citations. */
export function applyModelSelection(result:WebResult,text:string,aliases:Map<string,string>=new Map(result.answerFactIds.map(id=>[id,id]))):WebResult{
  let value:unknown;try{value=JSON.parse(text);}catch{return fail('AWI_SYNTHESIS_REJECTED');}
  if(!object(value)||Object.keys(value).sort().join()!=='factIds,intro'||!Array.isArray(value.factIds)||value.factIds.length<1||value.factIds.length>3
    ||new Set(value.factIds).size!==value.factIds.length||!['The sources report:','Here is the retrieved information:'].includes(String(value.intro)))return fail('AWI_SYNTHESIS_REJECTED');
  const forbidden=new Set(result.comparison.conflicts.flatMap(c=>c.factIds));const selected:Fact[]=[];
  for(const id of value.factIds){const realId=typeof id==='string'?aliases.get(id):undefined;const f=result.facts.find(f=>f.id===realId);if(!f||forbidden.has(f.id)||!result.answerFactIds.includes(f.id))return fail('AWI_SYNTHESIS_REJECTED');selected.push(f);}
  const labels=new Map(result.citations.map(c=>[c.sourceId,c.label]));
  const reply=[String(value.intro),...selected.map(f=>`${f.text} [${labels.get(f.sourceId)}]`),...result.citations.map(c=>{const s=result.sources.find(s=>s.id===c.sourceId)!;return `[${c.label}] ${s.title} — ${s.url} — ${s.attribution}`;})].join('\n');
  return {...result,reply,generated:true,answerFactIds:selected.map(f=>f.id)};
}
export function validWebResult(value:unknown):value is WebResult{
  const exact=(v:unknown,keys:string[])=>object(v)&&Object.keys(v).sort().join()===keys.sort().join();
  const string=(v:unknown,max:number)=>typeof v==='string'&&v.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v);
  const integer=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
  if(!exact(value,['schemaVersion','status','code','reply','sources','facts','citations','comparison','freshness','limitations','generated','cache','answerFactIds']))return false;
  if(!object(value)||value.schemaVersion!==1||!['answered','partial','unavailable','denied'].includes(String(value.status))||typeof value.reply!=='string'||value.reply.length>16000
    ||!Array.isArray(value.sources)||value.sources.length>5||!Array.isArray(value.facts)||value.facts.length>15||!Array.isArray(value.citations)||!Array.isArray(value.answerFactIds))return false;
  if(typeof value.code!=='string'||!/^AWI_[A-Z0-9_]+$/.test(value.code)||!['fresh','stale','insufficient'].includes(String(value.freshness))||!['miss','fresh','stale'].includes(String(value.cache))||typeof value.generated!=='boolean'
    ||!Array.isArray(value.limitations)||value.limitations.length>12||!value.limitations.every(v=>string(v,400))||value.answerFactIds.length>3)return false;
  if(new TextEncoder().encode(JSON.stringify(value)).length>65536)return false;
  const ids=new Set<string>();for(const s of value.sources){if(!object(s)||!exact(s,['id','provider','url','title','retrievedAt','publishedAt','expiresAt','license','attribution','credibility'])||typeof s.id!=='string'||!s.id||s.id.length>300||ids.has(s.id)
    ||typeof s.url!=='string'||s.url.length>500||!string(s.title,200)||!s.title||!integer(s.retrievedAt)||!integer(s.expiresAt)||Number(s.expiresAt)<=Number(s.retrievedAt)
    ||!(s.publishedAt===null||string(s.publishedAt,100))||!string(s.license,400)||!string(s.attribution,400)||!exact(s.credibility,['basis','score'])||!object(s.credibility)||!string(s.credibility.basis,400)
    ||typeof s.credibility.score!=='number'||!Number.isFinite(s.credibility.score)||s.credibility.score<0||s.credibility.score>1)return false;
    let url:URL;try{url=new URL(s.url);}catch{return false;}if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash
      ||!((s.provider==='wikipedia'&&url.hostname==='en.wikipedia.org')||(s.provider==='wikidata'&&url.hostname==='www.wikidata.org')||(s.provider==='crossref'&&url.hostname==='doi.org')))return false;ids.add(s.id);}
  const facts=new Set<string>();for(const f of value.facts){if(!object(f)||!exact(f,['id','sourceId','subject','predicate','value','unit','asOf','kind','text'])||typeof f.id!=='string'||f.id.length>400||facts.has(f.id)||typeof f.sourceId!=='string'||!ids.has(f.sourceId)
    ||!string(f.text,400)||!string(f.subject,160)||!string(f.predicate,400)||!string(f.value,240)||!(f.unit===null||string(f.unit,100))||!(f.asOf===null||string(f.asOf,100))||!['statement','quantity','metadata'].includes(String(f.kind)))return false;facts.add(f.id);}
  const labels=new Set<string>(),cited=new Set<string>();for(const c of value.citations){if(!object(c)||!exact(c,['label','sourceId'])||typeof c.sourceId!=='string'||!ids.has(c.sourceId)||cited.has(c.sourceId)||typeof c.label!=='string'||!/^S[1-5]$/.test(c.label)||labels.has(c.label))return false;labels.add(c.label);cited.add(c.sourceId);}
  if(!object(value.comparison)||!exact(value.comparison,['conflicts','agreements']))return false;
  for(const key of ['conflicts','agreements']){const groups=value.comparison[key];if(!Array.isArray(groups)||groups.length>15)return false;
    for(const g of groups)if(!object(g)||!exact(g,['key','factIds'])||!string(g.key,500)||!Array.isArray(g.factIds)||g.factIds.length>15||!g.factIds.every(id=>typeof id==='string'&&facts.has(id)))return false;}
  return value.citations.length===ids.size&&new Set(value.answerFactIds).size===value.answerFactIds.length&&value.answerFactIds.every(id=>typeof id==='string'&&facts.has(id));
}
