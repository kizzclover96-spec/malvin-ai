import { DEFAULT_MEMORY_POLICY, type AmiAuthority, type AmiCommand, type AmiSession, type AmiStore, type AmiTransaction,
  type LocalMemoryContext, type MemoryHit, type MemoryItem, type MutationResult, type WritePayload } from './types.ts';
import { assertStored, fail, id, instructionLike, normalize, parseCommand, parsePolicy } from './validation.ts';
const DAY = 86_400_000;
const readOperations = new Set(['retrieve','retrieve_personal_record','search','retrieve_conversation_context','list','export']);
const stopWords = new Set(['a','an','the','is','my','what','which','do','i','to','of','and','for','me','please','was','it','that']);
const terms = (s: string) => [...new Set(normalize(s).split(' ').filter(x=>x&&!stopWords.has(x)))];
const sameScope = (a: AmiSession,b: AmiSession) => a.ownerId===b.ownerId&&a.assistantId===b.assistantId
  &&a.authorizationEpoch===b.authorizationEpoch&&a.modeId===b.modeId&&a.roleId===b.roleId&&a.origin===b.origin
  &&JSON.stringify(a.permissions)===JSON.stringify(b.permissions);
const digest = async (value: unknown) => [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value))))].map(x=>x.toString(16).padStart(2,'0')).join('');

/** Host-facing memory service. Authority is injected by the trusted host, not request JSON. */
export class AleXMemoryIntelligence {
  private highWaterTime=0;
  private readonly store:AmiStore;private readonly authority:AmiAuthority;private readonly clock:()=>number;
  constructor(store:AmiStore,authority:AmiAuthority,clock:()=>number=Date.now){this.store=store;this.authority=authority;this.clock=clock;}
  private now(){const value=this.clock();if(!Number.isSafeInteger(value)||value<0)return fail('AMI_CLOCK_INVALID');this.highWaterTime=Math.max(this.highWaterTime,value);return this.highWaterTime;}
  private session(): AmiSession {
    const s=structuredClone(this.authority.current());
    if (!s || !s.gates || Object.values(s.gates).some(x=>x!==true)
      ||s.gates.transferConfirmed!==true||s.gates.authorizedPhone!==true||s.gates.configurationValidated!==true||s.gates.localMemoryInitialized!==true) return fail('AMI_GATES_PENDING');
    id(s.ownerId);id(s.assistantId);id(s.authorizationEpoch);id(s.roleId);
    if(!['spindle_0_2','spindle_0_3'].includes(s.modeId))return fail('AMI_MODE_DENIED');
    if(!['owner','model','system','external'].includes(s.origin))return fail('AMI_PERMISSION_DENIED');
    if(!Array.isArray(s.permissions)||s.permissions.some(p=>typeof p!=='string'))return fail('AMI_PERMISSION_DENIED');
    return s;
  }
  /** Stamp for AIC cache/revocation guards. Native hosts must rotate epoch on permission changes. */
  contextStamp(): string | null {
    try {const s=this.session();if(!s.permissions.includes('memory.read')||s.origin==='external')return null;
      return this.store.transaction(s,tx=>{const p=parsePolicy(tx.policy());if(!p.recall)return null;
      const now=tx.observeTime(this.now());const expired=this.records(tx,s).filter(r=>!r.deleted&&r.expiresAt<=now).map(r=>r.id).sort();
      return JSON.stringify([s.ownerId,s.assistantId,s.authorizationEpoch,s.roleId,s.modeId,s.origin,s.permissions,tx.version(),expired]);});}
    catch{return null;}
  }
  private check(session: AmiSession,signal: AbortSignal,guard?:()=>boolean) {
    signal.throwIfAborted();if(!sameScope(session,this.session()))fail('AMI_OWNER_SCOPE_MISMATCH');
    if(guard&&guard()!==true)fail('AMI_HOST_CONTEXT_CHANGED');
  }
  private records(tx: AmiTransaction,s: AmiSession): MemoryItem[] {
    const rows=tx.list();if(rows.length>1000)fail('AMI_STORE_CORRUPT');
    for(const row of rows)assertStored(row,s.ownerId,s.assistantId);return rows;
  }
  private active(rows: MemoryItem[],s: AmiSession,now:number) {
    return rows.filter(r=>!r.deleted&&r.expiresAt>now&&(r.roleId===null||r.roleId===s.roleId));
  }
  private rank(rows: MemoryItem[],query:string,limit:number,now:number):MemoryHit[] {
    const q=terms(query);
    return rows.map(item=>{
      const body=terms(item.topic+' '+item.content);const overlaps=q.filter(x=>body.includes(x)).length;
      const conflict=rows.some(other=>other.id!==item.id&&other.category===item.category&&other.roleId===item.roleId
        &&normalize(other.topic)===normalize(item.topic)&&normalize(other.content)!==normalize(item.content));
      const relevance=(q.length?overlaps/q.length:0.1)*0.8+(item.assertion==='confirmed'?0.1:0)+0.1/(1+(now-item.updatedAt)/DAY);
      return {item,relevance,conflict,instructionLike:instructionLike(item.topic+' '+item.content)};
    }).filter(hit=>!q.length||terms(hit.item.topic+' '+hit.item.content).some(x=>q.includes(x)))
      .sort((a,b)=>b.relevance-a.relevance||b.item.updatedAt-a.item.updatedAt||a.item.id.localeCompare(b.item.id)).slice(0,limit);
  }
  private tombstone(item: MemoryItem,now:number):MemoryItem {
    return {...item,topic:'',content:'',provenance:{kind:item.provenance.kind,reference:''},confidence:0,roleId:null,
      deleted:true,revision:item.revision+1,updatedAt:Math.max(now,item.updatedAt)};
  }
  private make(payload: WritePayload,s:AmiSession,now:number,retentionDays:number,old?:MemoryItem):MemoryItem {
    if(payload.category==='working')return fail('AMI_WORKING_MEMORY_IS_EPHEMERAL');
    if(payload.roleId!==null&&payload.roleId!==s.roleId)fail('AMI_ROLE_SCOPE_MISMATCH');
    if(payload.assertion!=='inferred'&&s.origin!=='owner')fail('AMI_CONFIRMATION_REQUIRED');
    if(old&&(old.assertion==='confirmed'||old.provenance.kind==='owner')&&s.origin!=='owner')fail('AMI_CONFIRMATION_REQUIRED');
    return {schemaVersion:1,ownerId:s.ownerId,assistantId:s.assistantId,id:old?.id??crypto.randomUUID(),category:payload.category,
      topic:payload.topic,content:payload.content,roleId:payload.roleId,assertion:payload.assertion,confidence:payload.confidence,
      provenance:{kind:s.origin,reference:payload.reference},createdAt:old?.createdAt??now,updatedAt:Math.max(now,old?.updatedAt??0),
      expiresAt:now+Math.min(payload.ttlDays,retentionDays)*DAY,revision:(old?.revision??0)+1,deleted:false,corrections:old?old.corrections+1:0};
  }
  /** Optional synchronous host guard is checked again inside the atomic transaction. It must not access the store. */
  async execute(input:unknown,signal:AbortSignal=new AbortController().signal,guard?:()=>boolean):Promise<MutationResult|MemoryItem|MemoryHit[]|LocalMemoryContext|{schemaVersion:1;items:MemoryItem[]}> {
    const command=parseCommand(input);const s=this.session();signal.throwIfAborted();
    if(s.origin==='external')return fail('AMI_UNTRUSTED_ORIGIN');
    const reading=readOperations.has(command.operation);
    const permission=command.operation==='record_conversation'?'conversation.write':reading?'memory.read':command.operation==='delete'||command.operation==='erase'?'memory.delete':'memory.write';
    if(!s.permissions.includes(permission))return fail('AMI_PERMISSION_DENIED');
    if(!await this.authority.authorize(command.operation,permission,signal))return fail('AMI_PERMISSION_DENIED');
    this.check(s,signal,guard);
    const ownerOnly=['settings','erase','export','delete'];
    if(ownerOnly.includes(command.operation)&&s.origin!=='owner')return fail('AMI_PERMISSION_DENIED');
    if(command.operation==='maintenance'&&s.origin!=='owner'&&s.origin!=='system')return fail('AMI_PERMISSION_DENIED');
    const confirmedWrite=('item'in command&&command.item.assertion==='confirmed');
    if(confirmedWrite&&s.origin!=='owner')return fail('AMI_CONFIRMATION_REQUIRED');
    if(confirmedWrite||['delete','erase','export','settings'].includes(command.operation)) {
      if(!await this.authority.confirm(command.operation,command,signal))return fail('AMI_CONFIRMATION_REQUIRED');
      this.check(s,signal,guard);
    }
    const fingerprint=reading?'':await digest(command);this.check(s,signal,guard);
    // Retention observation must survive a later failed lookup/rolled-back mutation.
    const observedNow=this.store.transaction(s,tx=>{this.check(s,signal,guard);return tx.observeTime(this.now());});
    if(!Number.isSafeInteger(observedNow)||observedNow<0)fail('AMI_STORE_CORRUPT');
    return this.store.transaction(s,tx=>{
      this.check(s,signal,guard);const now=tx.observeTime(observedNow);
      const policy=parsePolicy(tx.policy());const all=this.records(tx,s);const active=this.active(all,s,now);
      const effective=active.filter(r=>r.roleId!==null||!active.some(other=>other.roleId===s.roleId&&other.category===r.category&&normalize(other.topic)===normalize(r.topic)));
      if(reading) {
        if(!policy.recall)fail('AMI_RECALL_DISABLED');
        let response: MemoryItem|MemoryHit[]|LocalMemoryContext|{schemaVersion:1;items:MemoryItem[]};
        switch(command.operation) {
          case 'retrieve':case 'retrieve_personal_record': {const item=active.find(x=>x.id===command.id);if(!item)return fail('AMI_NOT_FOUND');response=item;break;}
          case 'export':response={schemaVersion:1,items:all.filter(r=>!r.deleted&&r.expiresAt>now)};break;
          case 'retrieve_conversation_context':response=this.buildContext(this.rank(effective,command.query,command.limit,now));break;
          case 'search':{const ids=tx.indexCandidates?.(command.query);response=this.rank(effective,command.query,1000,now).filter(h=>!ids||ids.includes(h.item.id)).slice(0,command.limit);break;}
          default:response=this.rank(active,'',10,now);
        }
        this.check(s,signal,guard);return structuredClone(response);
      }
      const receipt=tx.receipt(command.requestId);
      if(receipt){if(receipt.fingerprint!==fingerprint)fail('AMI_REQUEST_ID_CONFLICT');this.check(s,signal,guard);return structuredClone(receipt.result);}
      if(tx.receiptCount()>=policy.maxReceipts)fail('AMI_JOURNAL_FULL');
      let result:MutationResult;
      if(command.operation==='settings'){
        if(command.policy.maxItems<all.length||command.policy.maxBytes<new TextEncoder().encode(JSON.stringify(all)).length||command.policy.maxReceipts<tx.receiptCount()+1)fail('AMI_STORAGE_FULL');
        tx.setPolicy(command.policy);result={updated:true};
      }else if(command.operation==='erase'){
        for(const row of all.filter(r=>!r.deleted))tx.put(this.tombstone(row,now));result={removed:all.filter(r=>!r.deleted).length};
      }else if(command.operation==='maintenance'){
        let removed=0;const seen=new Set<string>();
        for(const row of [...all].sort((a,b)=>b.updatedAt-a.updatedAt)){
          if(row.deleted)continue;
          const key=JSON.stringify([row.category,normalize(row.topic),normalize(row.content),row.roleId,row.assertion,row.provenance.kind]);
          if(row.expiresAt<=now||seen.has(key)){tx.put(this.tombstone(row,now));removed++;}else seen.add(key);
        }result={removed};
      }else if(command.operation==='delete'){
        const old=all.find(r=>r.id===command.id&&!r.deleted);if(!old) return fail('AMI_NOT_FOUND');
        if(old.revision!==command.expectedRevision)fail('AMI_REVISION_CONFLICT');
        const deleted=this.tombstone(old,now);tx.put(deleted);result={id:deleted.id,revision:deleted.revision};
      }else if(command.operation==='create'||command.operation==='update'||command.operation==='record_conversation'){
        if(!policy.recording)fail('AMI_RECORDING_DISABLED');
        if(command.operation==='record_conversation'&&(!policy.conversationRecording||command.item.category!=='episodic'))fail('AMI_CONVERSATION_RECORDING_DISABLED');
        const old=command.operation==='update'?all.find(r=>r.id===command.id&&!r.deleted):undefined;
        if(command.operation==='update'&&(!old||old.revision!==command.expectedRevision))fail('AMI_REVISION_CONFLICT');
        const item=this.make(command.item,s,now,policy.retentionDays,old);
        const duplicate=command.operation!=='update'?active.find(r=>r.category===item.category&&r.roleId===item.roleId&&normalize(r.topic)===normalize(item.topic)&&normalize(r.content)===normalize(item.content)&&r.assertion===item.assertion):undefined;
        if(duplicate)result={id:duplicate.id,revision:duplicate.revision,duplicate:true};
        else{
          if(!old&&all.length>=policy.maxItems)fail('AMI_STORAGE_FULL');
          const projected=[...all.filter(r=>r.id!==old?.id),item];
          if(new TextEncoder().encode(JSON.stringify(projected)).length>policy.maxBytes)fail('AMI_STORAGE_FULL');
          tx.put(item);result={id:item.id,revision:item.revision,duplicate:false};
        }
      }else return fail('AMI_UNSUPPORTED_OPERATION');
      tx.saveReceipt(command.requestId,{fingerprint,result});this.check(s,signal,guard);return result;
    });
  }
  private buildContext(hits:MemoryHit[]):LocalMemoryContext {
    const result:LocalMemoryContext={schemaVersion:1,trust:'untrusted_local_data',facts:[],conflictingTopics:[],excludedInstructionCount:0};
    for(const hit of hits){
      if(hit.conflict){if(!result.conflictingTopics.includes(hit.item.topic)&&new TextEncoder().encode(JSON.stringify({...result,conflictingTopics:[...result.conflictingTopics,hit.item.topic]})).length<=3000)result.conflictingTopics.push(hit.item.topic);continue;}
      if(hit.instructionLike){result.excludedInstructionCount++;continue;}
      if(hit.item.assertion!=='confirmed'||hit.item.category==='external_knowledge'||hit.item.category==='procedural')continue;
      const fact={id:hit.item.id,topic:hit.item.topic,content:hit.item.content,confidence:hit.item.confidence};
      if(new TextEncoder().encode(JSON.stringify({...result,facts:[...result.facts,fact]})).length<=3000)result.facts.push(fact);
    }return result;
  }
  async context(requestId:string,query:string,signal:AbortSignal):Promise<LocalMemoryContext> {
    const response=await this.execute({schemaVersion:1,requestId,operation:'retrieve_conversation_context',query,limit:10},signal);
    if(!('trust'in response))return fail('AMI_STORE_CORRUPT');return response;
  }
}
