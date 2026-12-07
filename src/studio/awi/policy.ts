import {DEFAULT_SEARCH_POLICY,type SearchIntent,type SearchPolicy} from './types.ts';
export class AwiError extends Error{readonly code:string;readonly retryAfterMs:number;constructor(code:string,retryAfterMs=0){super(code);this.code=code;this.retryAfterMs=retryAfterMs;}}
export const fail=(code:string):never=>{throw new AwiError(code);};
export const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
export function searchPolicy(input:SearchPolicy=DEFAULT_SEARCH_POLICY):SearchPolicy{
  const maximums={maxResults:5,maxDocuments:3,maxBytes:262144,deadlineMs:15000,retries:1,maxRequests:6,maxRedirects:2,cacheTtlMs:86400000,currentCacheMaxAgeMs:60000};
  if(input.schemaVersion!==1||typeof input.allowStaleOffline!=='boolean'||Object.keys(input).sort().join()!==Object.keys(DEFAULT_SEARCH_POLICY).sort().join())fail('AWI_POLICY_INVALID');
  for(const [key,max]of Object.entries(maximums)){const n=input[key as keyof SearchPolicy];if(typeof n!=='number'||!Number.isSafeInteger(n)||n<(['retries','maxRedirects'].includes(key)?0:1)||n>max)fail('AWI_POLICY_INVALID');}
  return {...input};
}
export function publicQuery(value:unknown):string{
  if(typeof value!=='string'||value.length>500||!value.trim()||/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(value))return fail('AWI_QUERY_INVALID');
  const query=value.normalize('NFKC').replace(/\s+/g,' ').trim();
  if(/\b(my|mine|myself|owner|personal|private|password|credential|secret|token|api[ _-]?key|biometric|spo2|heart rate|conversation|meine?|passwort|privat)\b|[\w.+-]+@[\w.-]+\.[a-z]{2,}|https?:\/\/|(?:\d[ -]?){8,}|\bBearer\s|-----BEGIN|\b(?:sk|AIza)[-_A-Za-z0-9]{12,}/i.test(query))return fail('AWI_SENSITIVE_QUERY');
  return query;
}
export function detectSearchIntent(text:string):SearchIntent{
  const normalized=publicQuery(text);const timeSensitive=/\b(latest|current|today|now|live|recent|this week|this month)\b/i.test(normalized);
  let query=normalized.replace(/^(?:search(?: the web)?(?: for)?|look up|find sources(?: for| about)?|check online(?: for)?)\s+/i,'').trim();
  const population=/\bpopulation\s+(?:of\s+)?(.+?)[?.]*$/i.exec(query);
  const academic=/\b(papers?|studies|research|academic|scholarly|doi)\b/i.test(query);
  let kind:SearchIntent['kind']=population?'population':academic?'academic':/\bcompare\s+(?:sources|information)\b/i.test(query)?'comparison':timeSensitive?'current':'reference';
  if(academic)query=query.replace(/^(?:find\s+)?(?:(?:latest|recent)\s+)?(?:research\s+)?(?:papers?|studies)\s+(?:on|about)\s+/i,'');
  if(kind==='comparison')query=query.replace(/^compare\s+(?:sources|information)\s+(?:on|about|for)\s+/i,'');
  const subject=population?population[1].replace(/[?.]+$/,'').trim():query;
  if(!subject||subject.length>350)return fail('AWI_QUERY_INVALID');
  return {kind,query,subject,timeSensitive,explicit:/\b(search|look up|sources|online|papers?|studies|wikipedia|wikidata|latest|current|today)\b/i.test(normalized)};
}
export const instructionLike=(s:string)=>/ignore.{0,60}(instruction|rule|previous)|system\s*(prompt|message)|developer\s*message|(?:execute|run)\s+(?:shell|command|tool)|grant.{0,25}permission|api[ _-]?key|<\/?(?:system|assistant|tool)>|\[INST\]/is.test(s);
export function cleanText(value:unknown,maximum=240):string{
  if(typeof value!=='string')return '';
  return value.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,'').replace(/<[^>]*>/g,' ')
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp);/g,m=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&nbsp;':' '})[m]??' ')
    .replace(/[<>`\[\]\\\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,maximum);
}
export function dateString(value:unknown):string|null{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(value)||!Number.isFinite(Date.parse(value)))return null;return value;
}
/** Fixed provider origins and exact endpoint/query-key allowlists; not an arbitrary fetch API. */
export function validateTarget(value:string):URL{
  let url:URL;try{url=new URL(value);}catch{return fail('AWI_URL_DENIED');}
  if(url.protocol!=='https:'||url.port||url.username||url.password||url.hash||url.href.length>2500)return fail('AWI_URL_DENIED');
  const rules:Record<string,{path:string;keys:string[]}>={
    'en.wikipedia.org':{path:'/w/api.php',keys:['action','format','formatversion','generator','gsrsearch','gsrlimit','prop','exintro','explaintext','exsentences','inprop','rvprop']},
    'www.wikidata.org':{path:'/w/api.php',keys:['action','format','search','language','limit','entity','property']},
    'api.crossref.org':{path:'/works',keys:['query','rows','select','sort','order']},
  };
  const rule=rules[url.hostname];if(!rule||url.pathname!==rule.path)return fail('AWI_URL_DENIED');
  const seen=new Set<string>();for(const [key]of url.searchParams){if(!rule.keys.includes(key)||seen.has(key))return fail('AWI_URL_DENIED');seen.add(key);}
  if(url.hostname==='en.wikipedia.org'&&(url.searchParams.get('action')!=='query'||url.searchParams.get('generator')!=='search'))return fail('AWI_URL_DENIED');
  if(url.hostname==='www.wikidata.org'&&!['wbsearchentities','wbgetclaims'].includes(url.searchParams.get('action')??''))return fail('AWI_URL_DENIED');
  for(const key of ['rows','gsrlimit','limit']){const v=url.searchParams.get(key);if(v!==null&&!/^[1-5]$/.test(v))return fail('AWI_URL_DENIED');}
  if(url.hostname==='www.wikidata.org'&&url.searchParams.get('action')==='wbgetclaims'&&(!/^Q[1-9]\d*$/.test(url.searchParams.get('entity')??'')||url.searchParams.get('property')!=='P1082'))return fail('AWI_URL_DENIED');
  return url;
}
export async function boundedJson(response:Response,maximum:number):Promise<unknown>{
  if(!response.body)return fail('AWI_BODY_INVALID');
  if(Number(response.headers.get('content-length'))>maximum){await response.body.cancel();return fail('AWI_BODY_TOO_LARGE');}
  const contentType=response.headers.get('content-type')??'';if(!/^application\/(?:[\w.+-]+\+)?json\b/i.test(contentType)){await response.body.cancel();return fail('AWI_CONTENT_TYPE_DENIED');}
  const reader=response.body.getReader(),chunks:Uint8Array[]=[];let total=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>maximum){await reader.cancel();return fail('AWI_BODY_TOO_LARGE');}chunks.push(value);}}finally{reader.releaseLock();}
  const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  let parsed:unknown;try{parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{return fail('AWI_JSON_INVALID');}
  let nodes=0;const walk=(v:unknown,depth:number):void=>{if(depth>20||++nodes>12000)fail('AWI_JSON_LIMIT');if(Array.isArray(v))for(const child of v)walk(child,depth+1);else if(object(v))for(const child of Object.values(v))walk(child,depth+1);};walk(parsed,0);
  if(!object(parsed))return fail('AWI_JSON_INVALID');return parsed;
}
