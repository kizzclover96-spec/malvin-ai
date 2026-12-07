import {AleXIntelligenceCore,type CoreDependencies} from '../aic/core.ts';
import type {AicRequest,AicResult,RuntimeContext} from '../aic/types.ts';
import type {AleXMemoryIntelligence} from '../ami/memory.ts';
import {createAmiMemoryPort} from '../ami/aic.ts';
import {WorkingConversation} from '../ami/working.ts';
import type {AleXAdaptiveIntelligence} from '../adaptive/engine.ts';
import type {AleXBehavioralEngine} from '../behavior/engine.ts';
import type {BehaviorDecision,BehaviorInput} from '../behavior/types.ts';
import type {KnowledgeRole} from '../ake/types.ts';
import {AKE_ROLES} from '../ake/types.ts';
import type {SpeechStyle} from '../speech/types.ts';

/** Host-resolved installation/session evidence, not request payload or a second identity package. */
export interface IntegratedContext extends RuntimeContext {
  authorizationEpoch:string;configurationVersion:number;resourceRevision:string;roleId:KnowledgeRole;
  active:boolean;
}
export interface IntegratedHost {current():IntegratedContext}
export interface IntegratedDependencies extends Omit<CoreDependencies,'contextGuard'|'authorityGuard'> {
  memory?:AleXMemoryIntelligence;adaptive?:AleXAdaptiveIntelligence;behavior?:AleXBehavioralEngine;
  /** SpeechController dispatches through run(). Its own authority/voice/cleanup checks remain mandatory. */
  cancelSpeech?():void;
  /** Host-reviewed essential operation IDs; scheduling priority never grants tool permission. */
  essentialToolIds?:readonly string[];
}
const denied=(requestId:string,code:string):AicResult=>({requestId,status:'denied',layer:'device',reply:'The runtime operation is not authorized.',confidence:0,code});

/** Composition/lifecycle only. Every intelligence request still goes through the existing AIC. */
export class IntegratedAleXRuntime {
  readonly working:WorkingConversation;
  private core:AleXIntelligenceCore|null=null;private stamp='';private closed=false;
  private active=new Set<AbortController>();private serial=0;
  private mutations=new Map<string,{stamp:string;fingerprint:string}>();
  private pending=0;private readonly host:IntegratedHost;private readonly dependencies:IntegratedDependencies;
  constructor(host:IntegratedHost,dependencies:IntegratedDependencies){
    this.host=host;this.dependencies=dependencies;
    this.working=new WorkingConversation(()=>{const s=this.context();return {...s,authorizationEpoch:s.authorizationEpoch};});
  }
  private context():IntegratedContext{
    const s=structuredClone(this.host.current());
    if(!s||s.active!==true||![s.ownerId,s.assistantId,s.authorizationEpoch,s.resourceRevision].every(v=>typeof v==='string'&&v.length>0&&v.length<=256)||!Number.isSafeInteger(s.configurationVersion)||s.configurationVersion<1||!AKE_ROLES.includes(s.roleId)||!['basic','spindle_0_2','spindle_0_3'].includes(s.modeId)||typeof s.online!=='boolean'||typeof s.cloudConsent!=='boolean'||!Array.isArray(s.capabilities)||s.capabilities.length>128||s.capabilities.some(c=>typeof c!=='string')||!s.memoryGates||Object.keys(s.memoryGates).sort().join()!=='authorizedPhone,configurationValidated,localMemoryInitialized,transferConfirmed'||Object.values(s.memoryGates).some(v=>typeof v!=='boolean'))throw Error('RUNTIME_CONTEXT_INVALID');
    return s;
  }
  private currentStamp(){try{return this.closed?null:JSON.stringify([this.context(),this.dependencies.memory?.contextStamp()??null]);}catch{return null;}}
  private refresh(){
    const s=this.context(),stamp=this.currentStamp();if(!stamp)throw Error('RUNTIME_CONTEXT_INVALID');if(stamp===this.stamp&&this.core)return {s,stamp,core:this.core};
    for(const controller of this.active)controller.abort();
    if(this.stamp)this.dependencies.cancelSpeech?.();this.working.clear();this.dependencies.behavior?.reset();this.dependencies.adaptive?.reset();
    this.stamp=stamp;const ports={...this.dependencies.ports};
    if(this.dependencies.memory){const memory=this.dependencies.memory,port=createAmiMemoryPort(memory);
      ports.memory=async(query,signal)=>{const stamp=memory.contextStamp();if(!stamp)throw Error('RUNTIME_MEMORY_UNAVAILABLE');const binding:unknown=JSON.parse(stamp);
        if(!Array.isArray(binding)||binding[0]!==s.ownerId||binding[1]!==s.assistantId||binding[2]!==s.authorizationEpoch||binding[3]!==s.roleId||binding[4]!==s.modeId)throw Error('RUNTIME_MEMORY_SCOPE_MISMATCH');return port(query,signal);};}
    this.core=new AleXIntelligenceCore(s,{...this.dependencies,ports,authorityGuard:()=>this.currentStamp(),isOnline:()=>this.host.current().online});
    return {s,stamp,core:this.core};
  }
  /** Host notification cancels pending work immediately; polling is only defense in depth. */
  changed(){this.serial++;for(const c of this.active)c.abort();this.dependencies.cancelSpeech?.();this.core=null;this.stamp='';this.working.clear();this.dependencies.behavior?.reset();}
  run(request:AicRequest,signal?:AbortSignal):Promise<AicResult>{return this.dispatch(request,signal,false);}
  /** Host entry point only; speech/model text must never select this lane. */
  runEssential(request:AicRequest,signal?:AbortSignal):Promise<AicResult>{
    if(request.task!=='tool'||!request.tool||!this.dependencies.essentialToolIds?.includes(request.tool.id))return Promise.resolve(denied(request.requestId,'ESSENTIAL_OPERATION_NOT_REGISTERED'));
    this.interrupt();return this.dispatch(request,signal,true);
  }
  private async dispatch(request:AicRequest,signal:AbortSignal|undefined,essential:boolean):Promise<AicResult>{
    if(this.closed)return denied(request.requestId,'RUNTIME_CLOSED');
    if(this.pending>=(essential?9:8))return {...denied(request.requestId,'RUNTIME_BUSY'),status:'unavailable'};
    let c:ReturnType<IntegratedAleXRuntime['refresh']>;try{c=this.refresh();}catch{return denied(request.requestId,'RUNTIME_CONTEXT_INVALID');}
    const {s,stamp,core}=c;
    const key=JSON.stringify([s.ownerId,s.assistantId,request.requestId]),mutation=request.task==='tool';
    if(mutation){let fingerprint:string;try{const encoded=JSON.stringify(request);if(encoded.length>64000)throw Error();fingerprint=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(encoded)))].map(b=>b.toString(16).padStart(2,'0')).join('');}catch{return denied(request.requestId,'INVALID_REQUEST');}
      if(this.currentStamp()!==stamp)return denied(request.requestId,'RUNTIME_CONTEXT_CHANGED');
      const prior=this.mutations.get(key);if(prior&&(prior.stamp!==stamp||prior.fingerprint!==fingerprint))return {...denied(request.requestId,'OPERATION_RECONCILIATION_REQUIRED'),status:'indeterminate'};
      if(!prior&&this.mutations.size>=256)return denied(request.requestId,'MUTATION_JOURNAL_FULL');this.mutations.set(key,{stamp,fingerprint});
    }
    const controller=new AbortController(),combined=AbortSignal.any([controller.signal,signal??new AbortController().signal]);this.active.add(controller);this.pending++;
    const generation=this.serial;
    const check=setInterval(()=>{if(this.currentStamp()!==stamp)controller.abort();},50);
    try{
      const result=await core.run(request,combined);
      if(this.currentStamp()!==stamp||generation!==this.serial)return {...denied(request.requestId,'RUNTIME_CONTEXT_CHANGED'),...(mutation?{status:'indeterminate' as const,reply:'The operation outcome is uncertain after a context change. Reconcile before retrying.'}:{})};
      return result;
    }finally{clearInterval(check);this.active.delete(controller);this.pending--;}
  }
  /** Explicitly private lane; never attach private history/context to ordinary cloud/web requests. */
  async recall(request:AicRequest,signal?:AbortSignal){return this.run({...request,task:'memory',allowCloud:false,history:[]},signal);}
  async expression(input:Omit<BehaviorInput,'working'>,minute:number,signal:AbortSignal=new AbortController().signal):Promise<{decision:BehaviorDecision;speech:SpeechStyle}|null>{
    const {s,stamp}=this.refresh(),behavior=this.dependencies.behavior;if(!behavior)return null;
    const adaptation=this.dependencies.adaptive&&s.modeId!=='basic'?await this.dependencies.adaptive.snapshot(minute,signal):undefined;
    signal.throwIfAborted();if(this.currentStamp()!==stamp)throw Error('RUNTIME_CONTEXT_CHANGED');
    const decision=behavior.evaluate({...input,working:this.working.snapshot()},adaptation);return {decision,speech:decision.speech};
  }
  interrupt(){this.changed();}
  close(){this.closed=true;this.changed();}
}
