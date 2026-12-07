import type { EngineOutput } from '../engine';
import type { AicRequest, AicResult, EnginePort, EnginePorts, EngineReply, Layer, RuntimeContext } from './types';
import type { ToolRegistry } from './tools';
import { validWebResult } from '../awi/evidence.ts';
import { validKnowledgeResult } from '../ake/engine.ts';
import { validLogicResult } from '../ale/engine.ts';

const advancedTasks = new Set(['memory', 'knowledge', 'logic', 'local_reasoning', 'web', 'cloud']);
const tasks = new Set(['utterance', 'memory', 'knowledge', 'logic', 'local_reasoning', 'web', 'cloud', 'tool']);
const sources = new Set(['text', 'voice', 'sensor', 'phone', 'schedule', 'routine', 'external']);

export interface CoreDependencies {
  deterministic(request: AicRequest): EngineOutput;
  ports?: EnginePorts;
  tools?: ToolRegistry;
  onLocalResult?(request: AicRequest, result: EngineOutput): void;
  timeoutMs?: number;
  isOnline?(): boolean;
  /** Optional trusted-host guard for private context; changes invalidate cached/pending results. */
  contextGuard?(): string | null;
  /** Live platform lifecycle guard; unlike contextGuard it does not mark a conversation private. */
  authorityGuard?(): string | null;
}

/** One runtime session, shared by all modes. Ports remain absent until actually installed. */
export class AleXIntelligenceCore {
  private readonly requests = new Map<string, { fingerprint: string; result: Promise<AicResult>; mutation: boolean; pending: boolean }>();
  private readonly context: RuntimeContext;
  private readonly dependencies: CoreDependencies;
  constructor(context: RuntimeContext, dependencies: CoreDependencies) {
    this.context = structuredClone(context);
    this.dependencies = dependencies;
  }

  run(request: AicRequest, signal?: AbortSignal): Promise<AicResult> {
    const result = (status: AicResult['status'], code: string, reply: string): AicResult =>
      ({ requestId: request.requestId, status, code, layer: 'device', reply, confidence: 0 });
    let contextStamp:string|null='';
    try {contextStamp=this.dependencies.contextGuard?.()??(this.dependencies.contextGuard?null:'');}catch{contextStamp=null;}
    if(contextStamp===null||(this.dependencies.contextGuard&&(typeof contextStamp!=='string'||!contextStamp)))return Promise.resolve(result('denied','CONTEXT_NOT_AUTHORIZED','The private intelligence context is no longer authorized.'));
    let authorityStamp:string|null='';
    try{authorityStamp=this.dependencies.authorityGuard?.()??(this.dependencies.authorityGuard?null:'');}catch{authorityStamp=null;}
    if(authorityStamp===null||this.dependencies.authorityGuard&&!authorityStamp)return Promise.resolve(result('denied','AUTHORITY_NOT_AUTHORIZED','The runtime context is no longer authorized.'));
    if (!/^[A-Za-z0-9_.-]{1,128}$/.test(request.requestId) || typeof request.input?.text !== 'string'
      || request.input.text.length > 4000 || !sources.has(request.source) || !tasks.has(request.task ?? 'utterance')) {
      return Promise.resolve(result('denied', 'INVALID_REQUEST', 'The intelligence request is invalid.'));
    }
    if (signal?.aborted) return Promise.resolve(result('cancelled', 'CANCELLED', 'The intelligence request was cancelled.'));
    let copy: AicRequest, fingerprint: string;
    try {
      copy = structuredClone(request); fingerprint = JSON.stringify([copy,contextStamp,authorityStamp]);
      if (fingerprint.length > 64_000) throw new Error('Request too large.');
    }
    catch { return Promise.resolve(result('denied', 'INVALID_REQUEST', 'The intelligence request must contain serializable data.')); }
    const previous = this.requests.get(request.requestId);
    if (previous) return previous.fingerprint === fingerprint ? previous.result
      : Promise.resolve(result('denied', 'REQUEST_ID_CONFLICT', 'That request ID belongs to another operation.'));
    if (this.requests.size >= 256) {
      const completedRead = [...this.requests].find(([, entry]) => !entry.mutation && !entry.pending);
      if (completedRead) this.requests.delete(completedRead[0]);
      else return Promise.resolve(result('unavailable', 'SESSION_CAPACITY', 'The intelligence session is busy. Reconcile pending operations before adding more.'));
    }
    const controller = new AbortController();
    let timedOut = false;
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) controller.abort();
    const duration = Math.max(100, Math.min(this.dependencies.timeoutMs ?? 8000, 30_000));
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, duration);
    let rejectCancellation: () => void = () => {};
    const cancellation = new Promise<AicResult>(resolve => {
      rejectCancellation = () => resolve(result(copy.task === 'tool' ? 'indeterminate' : 'cancelled',
        timedOut ? 'TIMEOUT' : 'CANCELLED', copy.task === 'tool'
          ? 'The operation outcome is uncertain. Check the destination before retrying.'
          : 'The intelligence request was cancelled or timed out.'));
      controller.signal.addEventListener('abort', rejectCancellation, { once: true });
      if (controller.signal.aborted) rejectCancellation();
    });
    let ephemeralRead=false;
    const pending = Promise.race([this.route(copy, controller.signal), cancellation]).then(output => {
      if(this.dependencies.authorityGuard){let current:string|null=null;try{current=this.dependencies.authorityGuard();}catch{/* fail closed */}
        if(current!==authorityStamp)return result(copy.task==='tool'?'indeterminate':'denied','AUTHORITY_CHANGED',copy.task==='tool'?'The operation outcome is uncertain after an authority change. Reconcile with the destination before retrying.':'The runtime context changed during this request.');}
      ephemeralRead=output.layer==='web'&&this.dependencies.ports?.web?.noRetainedResults===true
        ||output.knowledge!==undefined&&this.dependencies.ports?.knowledge?.noRetainedResults===true;
      if(this.dependencies.contextGuard){let current:string|null=null;try{current=this.dependencies.contextGuard();}catch{/* fail closed */}
        if(current!==contextStamp)return result('denied','CONTEXT_CHANGED','The private intelligence context changed during this request.');}
      if (output.engineOutput && output.layer !== 'cloud') {
        try { this.dependencies.onLocalResult?.(copy, output.engineOutput); }
        catch { return { ...output, code: 'LOCAL_ACCOUNTING_UNAVAILABLE' }; }
      }
      return output;
    }).catch(() => result('failed', 'ENGINE_FAILED', 'The intelligence engine could not complete this request.'))
      .finally(() => {
        const entry = this.requests.get(request.requestId);
        if (entry) entry.pending = false;
        if(ephemeralRead)this.requests.delete(request.requestId);
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        controller.signal.removeEventListener('abort', rejectCancellation);
      });
    // The pending result is retained even after a timeout; retries cannot duplicate a mutation.
    this.requests.set(request.requestId, { fingerprint, result: pending, mutation: request.task === 'tool', pending: true });
    return pending;
  }

  private async route(request: AicRequest, signal: AbortSignal): Promise<AicResult> {
    signal.throwIfAborted();
    const task = request.task ?? 'utterance';
    const ports = this.dependencies.ports ?? {};
    const context = this.context;
    const online = this.dependencies.isOnline?.() ?? context.online;
    const unavailable = (code: string, layer: Layer = 'local_reasoning'): AicResult => ({
      requestId: request.requestId, status: 'unavailable', layer, confidence: 0, code,
      reply: 'That intelligence resource is unavailable. Supported local commands remain available.',
    });
    const denied = (code: string): AicResult => ({ ...unavailable(code), status: 'denied', reply: 'This intelligence operation is not permitted.' });
    if (!['basic', 'spindle_0_2', 'spindle_0_3'].includes(context.modeId)) return denied('INVALID_MODE');
    if (request.source === 'external' && !['knowledge', 'web'].includes(task)) return denied('UNTRUSTED_INPUT');
    if (context.modeId === 'basic' && advancedTasks.has(task)) return denied('BASIC_MODE_RESTRICTION');
    if (task === 'cloud' && context.modeId !== 'spindle_0_3') return denied('CLOUD_MODE_RESTRICTION');
    if(task==='cloud'&&this.dependencies.contextGuard)return denied('PRIVATE_CONTEXT_CLOUD_RESTRICTED');
    if (task === 'tool') {
      const stamp=this.dependencies.authorityGuard?.();
      return this.dependencies.tools?.dispatch(request, context, signal,this.dependencies.authorityGuard?()=>this.dependencies.authorityGuard?.()===stamp&&stamp!==null:undefined) ?? denied('TOOLS_UNAVAILABLE');
    }
    const query = { requestId: request.requestId, text: request.input.text, source: request.source, ...(task==='logic'?{logic:request.logic}:{}) };
    const invoke = async (port: EnginePort | undefined, layer: Layer): Promise<AicResult> => {
      if (!port) return unavailable('RESOURCE_NOT_INSTALLED', layer);
      const answer = await port(query, signal);
      signal.throwIfAborted();
      return this.answer(request.requestId, answer, layer);
    };
    if (task === 'memory') {
      if (context.memoryGates?.transferConfirmed !== true || context.memoryGates?.authorizedPhone !== true
        || context.memoryGates?.configurationValidated !== true || context.memoryGates?.localMemoryInitialized !== true) return denied('MEMORY_NOT_INITIALIZED');
      return invoke(ports.memory, 'personal');
    }
    if (task === 'knowledge') return invoke(ports.knowledge, 'logic');
    if (task === 'logic') return invoke(ports.logic,'logic');
    if(task==='web'||(task==='utterance'&&context.modeId!=='basic'&&ports.web?.matchesIntent?.(query))){
      if(request.source==='external'&&(this.dependencies.contextGuard||ports.web?.noRetainedResults))return denied('UNTRUSTED_WEB_REQUEST');
      const local=this.dependencies.deterministic(request);
      if(local.matched!==null)return {requestId:request.requestId,status:'answered',layer:local.matched==='offline.calculate'?'logic':'device',reply:local.reply,confidence:local.score,engineOutput:local};
      if(this.dependencies.contextGuard){
        if(ports.memory&&context.memoryGates?.transferConfirmed===true&&context.memoryGates?.authorizedPhone===true&&context.memoryGates?.configurationValidated===true&&context.memoryGates?.localMemoryInitialized===true&&/\b(my|mine|personal)\b/i.test(query.text))return invoke(ports.memory,'personal');
        return denied('PRIVATE_CONTEXT_WEB_RESTRICTED');
      }
      if(ports.knowledge&&!ports.web?.isTimeSensitive?.(query.text)){
        const answer=await ports.knowledge(query,signal);signal.throwIfAborted();
        if(answer&&answer.confidence>=0.8)return this.answer(request.requestId,answer,'logic');
      }
      return online||ports.web?.supportsOfflineCache?invoke(ports.web,'web'):unavailable('OFFLINE','web');
    }
    if (task === 'local_reasoning') {
      const port = ports.localReasoning;
      return invoke(port ? (query, signal) => port({ ...query, history: request.history }, signal) : undefined, 'local_reasoning');
    }

    const local = this.dependencies.deterministic(request);
    if (local.matched !== null) return { requestId: request.requestId, status: 'answered',
      layer: local.matched === 'offline.calculate' ? 'logic' : 'device',
      reply: local.reply, confidence: local.score, engineOutput: local };
    // Additive portable ports: installed devices keep their existing deterministic priority.
    if(context.modeId!=='basic'&&task==='utterance'){
      if(ports.knowledge?.noRetainedResults&&/\b(my|mine|personal|owner)\b/i.test(query.text)){
        if(!ports.memory)return denied('PERSONAL_MEMORY_UNAVAILABLE');
        if(context.memoryGates?.transferConfirmed!==true||context.memoryGates?.authorizedPhone!==true||context.memoryGates?.configurationValidated!==true||context.memoryGates?.localMemoryInitialized!==true)return denied('MEMORY_NOT_INITIALIZED');
        return invoke(ports.memory,'personal');
      }
      if(ports.logic?.matchesIntent?.(query))return invoke(ports.logic,'logic');
      if(ports.knowledge?.matchesIntent?.(query)){
        if(this.dependencies.contextGuard)return denied('PRIVATE_CONTEXT_KNOWLEDGE_RESTRICTED');
        if(ports.knowledge.isTimeSensitive?.(query.text))return online||ports.web?.supportsOfflineCache?invoke(ports.web,'web'):unavailable('CURRENT_INFORMATION_UNAVAILABLE','web');
        return invoke(ports.knowledge,'logic');
      }
    }
    if (context.modeId !== 'basic' && task !== 'cloud' && ports.localReasoning) {
      try {
        const answer = await ports.localReasoning({ ...query, history: request.history }, signal);
        signal.throwIfAborted();
        if (answer) return this.answer(request.requestId, answer, 'local_reasoning');
      } catch {
        signal.throwIfAborted();
        return { ...unavailable('LOCAL_REASONING_UNAVAILABLE'), engineOutput: local };
      }
    }
    if (context.modeId === 'spindle_0_3' && (task === 'cloud' || request.allowCloud === true)) {
      // Private-context conversations may already contain recalled data in history.
      if(this.dependencies.contextGuard)return denied('PRIVATE_CONTEXT_CLOUD_RESTRICTED');
      if (!context.cloudConsent) return denied('CLOUD_CONSENT_REQUIRED');
      if (!online) return { ...unavailable('OFFLINE'), reply: local.reply, engineOutput: local };
      if (!ports.cloud) return unavailable('CLOUD_UNAVAILABLE', 'cloud');
      try {
        const answer = await ports.cloud({ ...query, history: request.history }, signal);
        signal.throwIfAborted();
        return this.answer(request.requestId, answer, 'cloud');
      } catch {
        signal.throwIfAborted();
        return { ...unavailable('CLOUD_UNAVAILABLE'), reply: local.reply, engineOutput: local };
      }
    }
    return { ...unavailable('LOCAL_REASONING_NOT_INSTALLED'), reply: local.reply, engineOutput: local };
  }

  private answer(requestId: string, answer: EngineReply | null, layer: Layer): AicResult {
    if (!answer || typeof answer.reply !== 'string' || answer.reply.length > 16_000
      || !Number.isFinite(answer.confidence) || answer.confidence < 0 || answer.confidence > 1) {
      return { requestId, status: 'unavailable', layer, reply: 'The engine did not provide a valid answer.', confidence: 0, code: 'INVALID_ENGINE_RESULT' };
    }
    if(answer.knowledge){
      if(!validKnowledgeResult(answer.knowledge))return {requestId,status:'failed',layer,reply:'The offline evidence was invalid.',confidence:0,code:'INVALID_KNOWLEDGE_EVIDENCE'};
      const knowledge=answer.knowledge;return {requestId,status:knowledge.status==='answered'?'answered':knowledge.status==='denied'?'denied':'unavailable',layer,reply:knowledge.reply,confidence:answer.confidence,code:knowledge.code,knowledge};
    }
    if(answer.logic){if(!validLogicResult(answer.logic))return {requestId,status:'failed',layer,reply:'The computation receipt was invalid.',confidence:0,code:'INVALID_LOGIC_RESULT'};
      return {requestId,status:answer.logic.status,layer,reply:answer.logic.reply,confidence:answer.confidence,code:answer.logic.code,logic:answer.logic};}
    if(layer==='web'&&answer.web){
      if(!validWebResult(answer.web))return {requestId,status:'failed',layer,reply:'The web evidence was invalid.',confidence:0,code:'INVALID_WEB_EVIDENCE'};
      return {requestId,status:answer.web.status==='answered'||answer.web.status==='partial'?'answered':answer.web.status,layer,reply:answer.web.reply,confidence:answer.confidence,code:answer.web.code,web:answer.web};
    }
    const usage = layer === 'cloud' && answer.cloudUsage
      && Number.isFinite(answer.cloudUsage.vins) && answer.cloudUsage.vins >= 0
      && Number.isFinite(answer.cloudUsage.remaining) && answer.cloudUsage.remaining >= 0 ? answer.cloudUsage : undefined;
    return { requestId, status: 'answered', layer, reply: answer.reply, confidence: answer.confidence, cloudUsage: usage };
  }
}
