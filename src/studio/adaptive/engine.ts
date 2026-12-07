import type {AleXMemoryIntelligence} from '../ami/memory.ts';
import type {MemoryHit,MemoryItem,MutationResult} from '../ami/types.ts';
import {AKE_ROLES} from '../ake/types.ts';
import {PREFERENCE_VALUES,type ActivityDefinition,type ActivityObservation,type AdaptiveAuthority,type AdaptiveSnapshot,type PreferenceTopic} from './types.ts';

const DAY=86_400_000, TOPIC='adaptive.observation', REFERENCE='adaptive-host-v1';
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const code=(v:unknown):v is string=>typeof v==='string'&&/^[a-z][a-z0-9._-]{1,63}$/.test(v);
export class AdaptiveError extends Error {readonly code:string;constructor(code:string){super(code);this.code=code;}}
function fail(code:string):never{throw new AdaptiveError(code);}
const empty=(s:ReturnType<AdaptiveAuthority['current']>,now:number):AdaptiveSnapshot=>({memoryStamp:null,binding:{ownerId:s.ownerId,assistantId:s.assistantId,epoch:s.authorizationEpoch,roleId:s.roleId,modeId:s.modeId},expiresAt:now+60000,schemaVersion:1,patterns:[],preferences:[],correlations:[],suggestions:[],windowLimit:10,grantsPermissions:false});

/** AMI is the only persistent store. Patterns are recomputed, never promoted to facts. */
export class AleXAdaptiveIntelligence {
  private readonly catalog:readonly ActivityDefinition[];
  private highWater=0;
  private lastSuggestion=0;
  private scope='';
  private readonly memory:AleXMemoryIntelligence;private readonly authority:AdaptiveAuthority;private readonly clock:()=>number;
  constructor(memory:AleXMemoryIntelligence,authority:AdaptiveAuthority,
    catalog:readonly ActivityDefinition[],clock:()=>number=Date.now){
    this.memory=memory;this.authority=authority;this.clock=clock;
    if(!Array.isArray(catalog)||catalog.length>32||catalog.some((d:ActivityDefinition)=>!d||!code(d.id)||!['command','activity','routine'].includes(d.kind)||!Array.isArray(d.roles)||d.roles.some((r:unknown)=>!AKE_ROLES.some(role=>role===r)))||new Set(catalog.map(d=>d.id)).size!==catalog.length)fail('AAI_CATALOG_INVALID');
    this.catalog=structuredClone(catalog);
  }
  private context(){
    const s=structuredClone(this.authority.current()),p=structuredClone(this.authority.settings()),now=this.clock();
    if(!Number.isSafeInteger(now)||now<0)fail('AAI_CLOCK_INVALID');this.highWater=Math.max(now,this.highWater);
    if(!s||!['owner','system'].includes(s.origin))fail('AAI_UNTRUSTED_ORIGIN');
    if(!p||typeof p.enabled!=='boolean'||typeof p.learning!=='boolean'||typeof p.suggestions!=='boolean'||!(p.quietHours===null||Array.isArray(p.quietHours)&&p.quietHours.length===2&&p.quietHours.every(n=>Number.isSafeInteger(n)&&n>=0&&n<1440)))fail('AAI_SETTINGS_INVALID');
    if(p.enabled&&s.modeId!=='basic'){
      const stamp=this.memory.contextStamp();if(!stamp)return fail('AAI_MEMORY_NOT_AUTHORIZED');
      const binding:unknown=JSON.parse(stamp);
      if(!Array.isArray(binding)||binding[0]!==s.ownerId||binding[1]!==s.assistantId||binding[2]!==s.authorizationEpoch||binding[3]!==s.roleId||binding[4]!==s.modeId||binding[5]!==s.origin)fail('AAI_MEMORY_SCOPE_MISMATCH');
    }
    const stamp=JSON.stringify([s,p]);
    const namespace=JSON.stringify([s.ownerId,s.assistantId,s.authorizationEpoch]);
    if(namespace!==this.scope){this.scope=namespace;this.lastSuggestion=0;}
    return {s,p,stamp,now:this.highWater};
  }
  private check(stamp:string,signal:AbortSignal){signal.throwIfAborted();if(this.context().stamp!==stamp)fail('AAI_CONTEXT_CHANGED');}
  private mutationGuard(stamp:string){return ()=>JSON.stringify([this.authority.current(),this.authority.settings()])===stamp;}
  private async hits(query:string,signal:AbortSignal):Promise<MemoryHit[]>{
    const result=await this.memory.execute({schemaVersion:1,operation:'search',requestId:crypto.randomUUID(),query,limit:10},signal);
    if(!Array.isArray(result))return fail('AAI_MEMORY_INVALID');return result;
  }
  async observe(value:ActivityObservation,signal:AbortSignal=new AbortController().signal):Promise<MutationResult>{
    const {s,p,stamp}=this.context();
    if(!p.enabled||!p.learning||s.modeId==='basic')fail('AAI_LEARNING_DISABLED');
    if(!obj(value)||Object.keys(value).sort().join()!=='code,minute,outcome'||!this.catalog.some(d=>d.id===value.code)||!['succeeded','failed','recognition_failed'].includes(value.outcome)||!Number.isSafeInteger(value.minute)||value.minute<0||value.minute>=1440)fail('AAI_OBSERVATION_INVALID');
    const result=await this.memory.execute({schemaVersion:1,operation:'create',requestId:crypto.randomUUID(),item:{category:'episodic',topic:TOPIC,
      content:JSON.stringify({schemaVersion:1,...value,nonce:crypto.randomUUID()}),roleId:null,assertion:'inferred',confidence:0.5,reference:REFERENCE,ttlDays:14}},signal,this.mutationGuard(stamp));
    this.check(stamp,signal);if(!('id'in result))return fail('AAI_MEMORY_INVALID');return result;
  }
  /** Confirm/correct through AMI's owner confirmation and revision checks, never by inference. */
  async preference(topic:PreferenceTopic,value:string,previous?:{id:string;revision:number},signal:AbortSignal=new AbortController().signal){
    const {s,p,stamp}=this.context();if(!p.enabled||s.modeId==='basic'||s.origin!=='owner')fail('AAI_CONFIRMATION_REQUIRED');
    if(!Object.hasOwn(PREFERENCE_VALUES,topic)||!(PREFERENCE_VALUES[topic] as readonly string[]).includes(value))fail('AAI_PREFERENCE_INVALID');
    if(previous){
      const old=await this.memory.execute({schemaVersion:1,operation:'retrieve',requestId:crypto.randomUUID(),id:previous.id},signal);
      this.check(stamp,signal);if(!('topic'in old)||old.topic!==topic||old.category!=='semantic'||old.roleId!==s.roleId)fail('AAI_PREFERENCE_INVALID');
    }
    const item={category:'semantic',topic,content:JSON.stringify({schemaVersion:1,value}),roleId:s.roleId,assertion:'confirmed',confidence:1,reference:'owner-behavior-preference-v1',ttlDays:30};
    const result=await this.memory.execute({schemaVersion:1,requestId:crypto.randomUUID(),...(previous?{operation:'update',id:previous.id,expectedRevision:previous.revision}:{operation:'create'}),item},signal,this.mutationGuard(stamp));
    this.check(stamp,signal);return result;
  }
  async snapshot(minute:number,signal:AbortSignal=new AbortController().signal):Promise<AdaptiveSnapshot>{
    const {s,p,stamp,now}=this.context();if(!Number.isSafeInteger(minute)||minute<0||minute>=1440)fail('AAI_TIME_INVALID');
    const result=empty(s,now);if(!p.enabled||s.modeId==='basic')return result;
    const memoryStamp=this.memory.contextStamp();
    const events=await this.hits(TOPIC,signal);this.check(stamp,signal);
    const valid:{item:MemoryItem;code:string;minute:number}[]=[];
    for(const h of events){const item=h.item;let v:unknown;try{v=JSON.parse(item.content);}catch{continue;}
      if(item.topic!==TOPIC||item.category!=='episodic'||item.assertion!=='inferred'||!['owner','system'].includes(item.provenance.kind)||item.provenance.reference!==REFERENCE||item.deleted||item.expiresAt<=now||item.createdAt>now||!obj(v)||Object.keys(v).sort().join()!=='code,minute,nonce,outcome,schemaVersion'||v.schemaVersion!==1||!code(v.code)||v.outcome!=='succeeded'||typeof v.nonce!=='string'||!Number.isSafeInteger(v.minute)||Number(v.minute)<0||Number(v.minute)>=1440||!this.catalog.some(d=>d.id===v.code))continue;
      valid.push({item,code:v.code,minute:Number(v.minute)});
    }
    for(const def of this.catalog){const rows=valid.filter(r=>r.code===def.id);if(!rows.length)continue;
      const days=new Set(rows.map(r=>Math.floor(r.item.createdAt/DAY))).size;
      // Circular mean avoids treating 23:59 and 00:01 as noon.
      const x=rows.reduce((n,r)=>n+Math.cos(r.minute*Math.PI/720),0),y=rows.reduce((n,r)=>n+Math.sin(r.minute*Math.PI/720),0);
      const center=(Math.round(Math.atan2(y,x)*720/Math.PI)+1440)%1440;
      const latest=Math.max(...rows.map(r=>r.item.createdAt));
      const confidence=Math.min(.85,rows.length/5*.5+days/5*.35)*Math.pow(.5,(now-latest)/(3*DAY));
      result.patterns.push({code:def.id,kind:def.kind,count:rows.length,distinctDays:days,minute:center,confidence,expiresAt:Math.min(...rows.map(r=>r.item.expiresAt)),roleRelevant:def.roles.includes(s.roleId as typeof AKE_ROLES[number]),evidenceIds:rows.map(r=>r.item.id),assertion:'inferred',authorizesAutomation:false});
    }
    const ordered=valid.sort((a,b)=>a.item.createdAt-b.item.createdAt||a.item.id.localeCompare(b.item.id));
    for(let i=1;i<ordered.length;i++){const a=ordered[i-1],b=ordered[i];if(a.code===b.code||b.item.createdAt-a.item.createdAt>30*60000||b.item.createdAt===a.item.createdAt)continue;
      const old=result.correlations.find(c=>c.before===a.code&&c.after===b.code);if(old)old.count++;else result.correlations.push({before:a.code,after:b.code,count:1,causal:false});}
    for(const topic of Object.keys(PREFERENCE_VALUES) as PreferenceTopic[]){
      const hits=await this.hits(topic,signal);this.check(stamp,signal);
      for(const h of hits){const item=h.item;let v:unknown;try{v=JSON.parse(item.content);}catch{continue;}
        if(item.topic!==topic||item.category!=='semantic'||item.assertion!=='confirmed'||item.provenance.kind!=='owner'||h.conflict||h.instructionLike||item.deleted||item.expiresAt<=now||!obj(v)||Object.keys(v).sort().join()!=='schemaVersion,value'||v.schemaVersion!==1||typeof v.value!=='string'||!(PREFERENCE_VALUES[topic] as readonly string[]).includes(v.value))continue;
        result.preferences.push({id:item.id,revision:item.revision,topic,value:v.value});}
    }
    result.patterns.sort((a,b)=>Number(b.roleRelevant)-Number(a.roleRelevant)||b.confidence-a.confidence||a.code.localeCompare(b.code));
    const quiet=p.quietHours!==null&&(p.quietHours[0]===p.quietHours[1]|| (p.quietHours[0]<p.quietHours[1]?(minute>=p.quietHours[0]&&minute<p.quietHours[1]):minute>=p.quietHours[0]||minute<p.quietHours[1]));
    if(p.suggestions&&!quiet&&!result.preferences.some(v=>v.topic==='feedback.correction'&&v.value==='suggest_less')){
      result.suggestions=result.patterns.filter(r=>r.confidence>=.6&&r.distinctDays>=3&&Math.min(Math.abs(minute-r.minute),1440-Math.abs(minute-r.minute))<=60).slice(0,1).map(r=>({kind:r.kind==='command'?'frequent_command':r.kind==='routine'?'routine_candidate':'activity_candidate',code:r.code,reason:`${r.count} successful observations on ${r.distinctDays} days in the visible AMI window; inferred, not a confirmed preference.`,confidence:r.confidence,evidenceIds:r.evidenceIds,requiresConfirmation:true,authorizesAction:false}));
    }
    this.check(stamp,signal);if(!memoryStamp||memoryStamp!==this.memory.contextStamp())fail('AAI_MEMORY_CHANGED');result.memoryStamp=memoryStamp;return result;
  }
  /** Explicit emission, separate from inspection. No scheduler or tool call. */
  async suggest(minute:number,signal:AbortSignal=new AbortController().signal){
    const {now,stamp}=this.context(),result=await this.snapshot(minute,signal);this.check(stamp,signal);
    if(this.lastSuggestion&&now-this.lastSuggestion<6*60*60*1000)return [];
    if(result.suggestions.length)this.lastSuggestion=now;return result.suggestions;
  }
  /** Confirmed routine is an AMI plan, NOT an installed schedule or device permission. */
  async confirmRoutine(activityCode:string,minute:number,signal:AbortSignal=new AbortController().signal){
    const {s,p,stamp}=this.context();if(s.origin!=='owner'||!p.enabled||s.modeId==='basic')fail('AAI_CONFIRMATION_REQUIRED');
    const snapshot=await this.snapshot(minute,signal);this.check(stamp,signal);
    const pattern=snapshot.patterns.find(r=>r.code===activityCode&&r.confidence>=.6&&r.distinctDays>=3);
    if(!pattern)return fail('AAI_PATTERN_NOT_SUPPORTED');
    const result=await this.memory.execute({schemaVersion:1,requestId:crypto.randomUUID(),operation:'create',item:{category:'procedural',topic:'adaptive.confirmed_routine',
      content:JSON.stringify({schemaVersion:1,code:activityCode,minute:pattern.minute,scheduleActive:false}),roleId:s.roleId,assertion:'confirmed',confidence:1,reference:'owner-confirmed-adaptive-routine-v1',ttlDays:30}},signal,this.mutationGuard(stamp));
    this.check(stamp,signal);return result;
  }
  reset(){this.lastSuggestion=0;}
}
