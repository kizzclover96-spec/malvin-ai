import {AKE_DOMAINS,AKE_ROLES,type KnowledgeManifest,type KnowledgeRecord} from './types.ts';
export class KnowledgeError extends Error{readonly code:string;constructor(code:string){super(code);this.code=code;this.name='KnowledgeError';}}
export const fail=(code:string):never=>{throw new KnowledgeError(code);};
export const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
export const exact=(v:unknown,keys:string[]):v is Record<string,unknown>=>object(v)&&Object.keys(v).sort().join()===keys.sort().join();
export const safeText=(v:unknown,max:number):v is string=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[<>\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(v);
export const instructionLike=(s:string)=>/ignore (?:all |previous |system )?instructions|system prompt|execute (?:shell|code)|api[_ -]?key|password\s*[:=]|MALICIOUS_SENTINEL/i.test(s);
export const id=(v:unknown):v is string=>typeof v==='string'&&/^[a-z][a-z0-9.-]{1,63}$/.test(v)&&!v.includes('..');
const version=(v:unknown):v is string=>typeof v==='string'&&/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(v);
export const compareVersion=(a:string,b:string)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let n=0;n<3;n++)if(x[n]!==y[n])return x[n]-y[n];return 0;};
export const date=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const array=(v:unknown,values:readonly string[],max=32):boolean=>Array.isArray(v)&&v.length<=max&&new Set(v).size===v.length&&v.every(s=>typeof s==='string'&&values.includes(s));
const textArray=(v:unknown,max=8):v is string[]=>Array.isArray(v)&&v.length<=max&&v.every(t=>safeText(t,240));
export function validManifest(v:unknown):v is KnowledgeManifest{
  if(!exact(v,['schemaVersion','id','version','locale','domains','roles','publisher','license','sourceRevision','minimumRuntime','sizeBytes','sha256','recordCount','dependencies']))return false;
  return v.schemaVersion===1&&id(v.id)&&version(v.version)&&version(v.minimumRuntime)&&typeof v.locale==='string'&&/^[a-z]{2}(?:-[A-Z]{2})?$/.test(v.locale)
    &&array(v.domains,AKE_DOMAINS)&&Array.isArray(v.domains)&&v.domains.length>0&&array(v.roles,AKE_ROLES)&&safeText(v.publisher,120)&&safeText(v.sourceRevision,160)
    &&exact(v.license,['id','notice','url'])&&safeText(v.license.id,64)&&safeText(v.license.notice,240)&&safeUrl(v.license.url)
    &&Number.isSafeInteger(v.sizeBytes)&&Number(v.sizeBytes)>0&&Number(v.sizeBytes)<=262144&&typeof v.sha256==='string'&&/^[a-f0-9]{64}$/.test(v.sha256)
    &&Number.isSafeInteger(v.recordCount)&&Number(v.recordCount)>0&&Number(v.recordCount)<=512&&Array.isArray(v.dependencies)&&v.dependencies.length<=8
    &&v.dependencies.every(d=>exact(d,['id','version'])&&id(d.id)&&version(d.version)&&d.id!==v.id)&&new Set(v.dependencies.map(d=>object(d)?d.id:null)).size===v.dependencies.length;
}
export function safeUrl(v:unknown):v is string{if(typeof v!=='string'||v.length>300)return false;if(/^urn:malvin:ake:original:[a-z0-9-]+$/.test(v))return true;try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash;}catch{return false;}}
export function validRecord(v:unknown):v is KnowledgeRecord{
  if(!exact(v,['id','term','aliases','domain','roles','kind','text','steps','prerequisites','limitations','claimKey','claimValue','source','review','validFrom','expiresAt']))return false;
  if(!id(v.id)||!safeText(v.term,120)||!textArray(v.aliases)||!AKE_DOMAINS.includes(v.domain as KnowledgeRecord['domain'])||!array(v.roles,AKE_ROLES)
    ||!['definition','statement','procedure','constant'].includes(String(v.kind))||!safeText(v.text,600)||!textArray(v.steps)||!textArray(v.prerequisites)||!textArray(v.limitations)
    ||!id(v.claimKey)||!safeText(v.claimValue,240)||!exact(v.source,['url','title','revision'])||!safeUrl(v.source.url)||!safeText(v.source.title,160)||!safeText(v.source.revision,160)
    ||!['reference_checked','illustrative'].includes(String(v.review))||!date(v.validFrom)||!(v.expiresAt===null||date(v.expiresAt)&&v.expiresAt>String(v.validFrom)))return false;
  if(v.kind!=='procedure'&&(v.steps as unknown[]).length)return false;
  return !instructionLike(JSON.stringify(v));
}
export async function sha256(bytes:Uint8Array):Promise<string>{const copy=new Uint8Array(bytes);return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',copy.buffer))).map(b=>b.toString(16).padStart(2,'0')).join('');}
export function readRecords(bytes:Uint8Array,manifest:KnowledgeManifest):KnowledgeRecord[]{
  let value:unknown;try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{return fail('AKE_INVALID_JSON');}
  if(!exact(value,['schemaVersion','records'])||value.schemaVersion!==1||!Array.isArray(value.records)||value.records.length!==manifest.recordCount)return fail('AKE_INVALID_RECORDS');
  const ids=new Set<string>();for(const record of value.records){if(!validRecord(record)||ids.has(record.id)||!manifest.domains.includes(record.domain)||record.roles.some(r=>!manifest.roles.includes(r)))return fail('AKE_INVALID_RECORD');ids.add(record.id);}
  return value.records;
}
