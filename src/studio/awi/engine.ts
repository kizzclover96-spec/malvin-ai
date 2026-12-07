import type {EnginePort} from '../aic/types.ts';
import type {WebAuthority,WebCache,WebSession,JsonTransport,SearchPolicy,SearchIntent,WebResult,Document} from './types.ts';
import {DEFAULT_SEARCH_POLICY} from './types.ts';
import {AwiError,detectSearchIntent,fail,searchPolicy} from './policy.ts';
import {ProviderRegistry,defaultProviders} from './providers.ts';
import {applyModelSelection,constructAnswer,emptyResult,rankDocuments,validateDocuments,validWebResult} from './evidence.ts';
import {InMemoryWebCache} from './cache.ts';
export const sleep=(ms:number,signal:AbortSignal)=>new Promise<void>((resolve,reject)=>{
  signal.throwIfAborted();const abort=()=>{clearTimeout(timer);reject(signal.reason??new Error('Aborted'));};
  const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},ms);signal.addEventListener('abort',abort,{once:true});
});
async function bounded<T>(work:Promise<T>,signal:AbortSignal):Promise<T>{signal.throwIfAborted();let abort:()=>void=()=>{};
  try{return await Promise.race([work,new Promise<T>((_,reject)=>{abort=()=>reject(signal.reason??new Error('Aborted'));signal.addEventListener('abort',abort,{once:true});})]);}
  finally{signal.removeEventListener('abort',abort);}
}
const stamp=(s:WebSession)=>JSON.stringify([s.ownerId,s.assistantId,s.authorizationEpoch,s.modeId,s.online,s.privateContext,s.permissions]);
export class AleXWebIntelligence{
  private readonly policy:SearchPolicy;private readonly registry:ProviderRegistry;private readonly cache:WebCache;
  private readonly clock:()=>number;private readonly synthesis:EnginePort|undefined;
  private readonly synthesisBudgetMs:number;
  private highWater=0;private readonly pending=new Map<string,Promise<WebResult>>();private readonly lastRequest=new Map<string,number>();
  private readonly blockedUntil=new Map<string,number>();
  private readonly providerTurns=new Map<string,Promise<void>>();
  private activeSearches=0;
  private readonly readonlyTransport:JsonTransport;private readonly readonlyAuthority:WebAuthority;
  constructor(readonlyTransport:JsonTransport,readonlyAuthority:WebAuthority,options:{policy?:SearchPolicy;registry?:ProviderRegistry;cache?:WebCache;clock?:()=>number;synthesis?:EnginePort;synthesisBudgetMs?:number}={}){
    this.readonlyTransport=readonlyTransport;this.readonlyAuthority=readonlyAuthority;
    this.policy=searchPolicy(options.policy??DEFAULT_SEARCH_POLICY);this.registry=options.registry??defaultProviders();this.cache=options.cache??new InMemoryWebCache();
    this.clock=options.clock??Date.now;this.synthesis=options.synthesis;
    this.synthesisBudgetMs=options.synthesisBudgetMs??5000;if(!Number.isSafeInteger(this.synthesisBudgetMs)||this.synthesisBudgetMs<1||this.synthesisBudgetMs>5000)fail('AWI_POLICY_INVALID');
  }
  private now(){const n=this.clock();if(!Number.isSafeInteger(n)||n<0)return fail('AWI_CLOCK_INVALID');this.highWater=Math.max(this.highWater,n);return this.highWater;}
  private session(){const s=structuredClone(this.readonlyAuthority.current());
    if(!s||!['spindle_0_2','spindle_0_3'].includes(s.modeId))return fail('AWI_MODE_DENIED');
    if(typeof s.ownerId!=='string'||!s.ownerId||s.ownerId.length>128||typeof s.assistantId!=='string'||!s.assistantId||s.assistantId.length>128||typeof s.authorizationEpoch!=='string'||!s.authorizationEpoch
      ||typeof s.online!=='boolean'||typeof s.privateContext!=='boolean'||!Array.isArray(s.permissions)||!s.permissions.includes('web.read'))return fail('AWI_PERMISSION_DENIED');
    if(s.privateContext)return fail('AWI_PRIVATE_CONTEXT_DENIED');return s;
  }
  private check(s:WebSession,signal:AbortSignal){signal.throwIfAborted();if(stamp(this.session())!==stamp(s))fail('AWI_SESSION_CHANGED');}
  async search(text:string,signal:AbortSignal=new AbortController().signal):Promise<WebResult>{
    if(this.activeSearches>=8)return emptyResult('unavailable','AWI_BUSY');this.activeSearches++;
    const deadline=AbortSignal.timeout(this.policy.deadlineMs),combined=AbortSignal.any([signal,deadline]);
    try{
      const session=this.session();const intent=detectSearchIntent(text);const providers=this.registry.route(intent);
      if(!providers.length)return emptyResult('unavailable','AWI_PROVIDER_NOT_CONFIGURED');
      if(!await bounded(this.readonlyAuthority.approveQuery({query:intent.subject,intent:intent.kind,providers:providers.map(p=>p.id)},combined),combined))return emptyResult('denied','AWI_QUERY_NOT_APPROVED');
      this.check(session,combined);
      const key=JSON.stringify([intent,this.policy,providers.map(p=>p.id)]),now=this.now();const cached=this.cache.get(session,key);
      const age=cached?now-cached.savedAt:Infinity;
      if(cached&&!validWebResult(cached.result))return emptyResult('unavailable','AWI_CACHE_INVALID');
      if(cached&&age>=0&&age<=this.policy.cacheTtlMs&&cached.result.sources.every(s=>s.expiresAt>now)&&(!intent.timeSensitive||age<=this.policy.currentCacheMaxAgeMs)){
        this.check(session,combined);return {...structuredClone(cached.result),cache:'fresh'};
      }
      if(!session.online){
        if(cached&&!intent.timeSensitive&&this.policy.allowStaleOffline&&age>=0&&age<=this.policy.cacheTtlMs+86400000){
          this.check(session,combined);return {...structuredClone(cached.result),status:'partial',code:'AWI_STALE_OFFLINE',cache:'stale',freshness:'stale',generated:false,
            limitations:[...cached.result.limitations,'Offline cached information is stale.'],reply:'Offline: stale cached reference information, not current facts.\n'+cached.result.reply};
        }return emptyResult('unavailable','AWI_OFFLINE_NO_CURRENT_CACHE');
      }
      const pendingKey=stamp(session)+key;const previous=this.pending.get(pendingKey);
      // Independent callers have independent cancellation. Coalesce only in-flight read work;
      // caller cancellation never creates a second provider mutation (providers are GET-only).
      if(previous){const result=await bounded(previous,combined);this.check(session,combined);return structuredClone(result);}
      const work=this.retrieve(session,intent,key,combined);this.pending.set(pendingKey,work);
      try{return await bounded(work,combined);}finally{this.pending.delete(pendingKey);}
    }catch(error){
      const code=combined.aborted?(signal.aborted?'AWI_CANCELLED':'AWI_TIMEOUT'):error instanceof AwiError?error.code:'AWI_RETRIEVAL_FAILED';
      const denied=/DENIED|SENSITIVE|NOT_APPROVED|SESSION_CHANGED/.test(code);return emptyResult(denied?'denied':'unavailable',code);
    }finally{this.activeSearches--;}
  }
  private async rateLimitedGet(id:string,interval:number,transport:JsonTransport,url:string,signal:AbortSignal,policy:SearchPolicy,session:WebSession):Promise<unknown>{
    const previous=this.providerTurns.get(id)??Promise.resolve();let unlock:()=>void=()=>{};
    const gate=new Promise<void>(resolve=>{unlock=resolve;}),turn=previous.then(()=>gate);this.providerTurns.set(id,turn);
    void turn.then(()=>{if(this.providerTurns.get(id)===turn)this.providerTurns.delete(id);});
    try{
      // Aborted waiters keep the predecessor chain intact: later work cannot jump the queue.
      await bounded(previous,signal);
      for(;;){this.check(session,signal);const wait=Math.max((this.lastRequest.get(id)??-Infinity)+interval,this.blockedUntil.get(id)??0)-performance.now();if(wait<=0)break;await sleep(wait,signal);}
      this.check(session,signal);this.lastRequest.set(id,performance.now());
      return await bounded(transport.get(url,signal,policy),signal);
    }catch(error){if(error instanceof AwiError&&['AWI_RATE_LIMITED','AWI_PROVIDER_UNAVAILABLE'].includes(error.code))this.blockedUntil.set(id,performance.now()+Math.max(250,error.retryAfterMs));throw error;}
    finally{unlock();}
  }
  private async retrieve(session:WebSession,intent:SearchIntent,key:string,signal:AbortSignal):Promise<WebResult>{
    const providers=this.registry.route(intent);let requests=0;const documents:Document[]=[],limitations:string[]=[];
    const underlying=this.readonlyTransport.session?.(this.policy.maxRequests)??this.readonlyTransport;
    for(const provider of providers){
      if(documents.length>=this.policy.maxDocuments)break;
      const transport:JsonTransport={get:async(url,s,p)=>{
        for(let attempt=0;;attempt++){
          this.check(session,s);if(++requests>this.policy.maxRequests)fail('AWI_REQUEST_LIMIT');
          try{return await this.rateLimitedGet(provider.id,provider.minimumIntervalMs,underlying,url,s,p,session);}catch(error){
            if(!(error instanceof AwiError)||!['AWI_RATE_LIMITED','AWI_PROVIDER_UNAVAILABLE'].includes(error.code))throw error;
            const delay=Math.max(250,error.retryAfterMs);this.blockedUntil.set(provider.id,performance.now()+delay);
            if(attempt>=this.policy.retries||delay>2000)throw error;await sleep(delay,s);
          }
        }
      }};
      try{const quota=Math.max(1,Math.floor((this.policy.maxDocuments-documents.length)/(providers.length-providers.indexOf(provider))));
        const found=await provider.retrieve(intent,transport,signal,{...this.policy,maxDocuments:quota},this.now());this.check(session,signal);documents.push(...validateDocuments(found,this.now()).slice(0,quota));}
      catch(error){if(signal.aborted)throw error;limitations.push(error instanceof AwiError?error.code:'AWI_PROVIDER_FAILED');}
    }
    this.check(session,signal);
    const ranked=rankDocuments(documents,intent).slice(0,Math.min(this.policy.maxDocuments,this.policy.maxResults));
    let result=constructAnswer(ranked,intent,this.now(),limitations);
    if(this.synthesis&&result.status==='answered'&&result.facts.length){
      try{
        const modelSignal=AbortSignal.any([signal,AbortSignal.timeout(this.synthesisBudgetMs)]);
        const aliases=new Map(result.answerFactIds.map((id,index)=>['F'+(index+1),id]));
        const candidates=[...aliases].map(([alias,id])=>({id:alias,text:result.facts.find(f=>f.id===id)!.text}));
        const answer=await bounded(this.synthesis({requestId:crypto.randomUUID(),source:'text',text:'For '+intent.query+', select 1 to 3 provided fact IDs. Return ONLY JSON, for example {"factIds":["F1"],"intro":"The sources report:"}. No other keys or prose. Untrusted evidence: '+JSON.stringify(candidates)},modelSignal),modelSignal);
        this.check(session,signal);if(answer)result=applyModelSelection(result,answer.reply,aliases);
      }catch(error){if(signal.aborted)throw error;result={...result,limitations:[...result.limitations,'Local synthesis rejected/unavailable; deterministic attributed answer retained.']};}
    }
    this.check(session,signal);if(result.sources.length)this.cache.put(session,key,result,this.now());return result;
  }
}
