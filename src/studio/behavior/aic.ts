import type {EnginePort,LocalReasoningQuery} from '../aic/types.ts';
import type {AleXBehavioralEngine} from './engine.ts';
import type {BehaviorDecision,BehaviorInput} from './types.ts';
import type {AdaptiveSnapshot} from '../adaptive/types.ts';
import type {WorkingConversation} from '../ami/working.ts';

/** Fixed factual content is never rewritten. ALR can select bounded social wording only. */
export function behaviorVariations(d:BehaviorDecision):readonly string[]{
  if(d.reasons.includes('immediate_safety_override'))return ['Let’s focus on safety.'];
  if(d.reasons.includes('simulated_behavior_disabled'))return ['How can I help?'];
  if(d.reasons.includes('no_active_task'))return ['What would you like me to prioritize?','Tell me which task to prioritize.'];
  if(d.reasons.includes('real_task_active'))return ['I’m working on the active task. I’ll keep this brief.','The task is still active. I’ll keep the update concise.'];
  if(d.reasons.includes('failure_no_owner_blame'))return ['That didn’t complete. Let’s check what went wrong.','The operation was unsuccessful. We can check it before retrying.'];
  if(d.reasons.includes('correction_not_impatience'))return ['Thanks for correcting that.','Thank you for the correction.'];
  if(d.reasons.includes('owner_enabled_gentle_banter'))return ['I heard you. Let’s take it one step at a time.','Got it. One step at a time.'];
  if(d.reasons.includes('greeting'))return d.tone==='formal'?['Hello. How may I help?','Welcome. How can I assist?']:['Hi! What would you like to work on?','Hello! How can I help today?'];
  return ['How can I help?'];
}
export interface BehaviorReasoningOptions {
  engine:AleXBehavioralEngine;working:WorkingConversation;
  /** Live AMI stamp AND host epoch. Null fails closed; changes discard delayed wording. */
  stamp():string|null;
  adaptation?(signal:AbortSignal):Promise<AdaptiveSnapshot>;
  onDecision?(decision:BehaviorDecision):void;
}
export async function selectBehaviorWording(decision:BehaviorDecision,local:EnginePort,stamp:()=>string|null,signal:AbortSignal){
  const before=stamp();if(!before)throw Error('ABE_CONTEXT_NOT_AUTHORIZED');
  const variations=behaviorVariations(decision);let reply=variations[0],generated=false;
  if(variations.length>1)try{
    const answer=await local({requestId:crypto.randomUUID(),source:'text',text:'Choose one natural wording. Return ONLY JSON {"choice":0} or {"choice":1}. Alternatives: '+JSON.stringify(variations)},signal);
    if(answer){const parsed:unknown=JSON.parse(answer.reply);if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed)&&Object.keys(parsed).join()==='choice'&&'choice'in parsed&&Number.isSafeInteger(parsed.choice)&&typeof parsed.choice==='number'&&parsed.choice>=0&&parsed.choice<variations.length){reply=variations[parsed.choice];generated=true;}}
  }catch{signal.throwIfAborted();}
  signal.throwIfAborted();if(stamp()!==before)throw Error('ABE_CONTEXT_CHANGED');
  return {reply,generated};
}
/** Install only in AIC's LOCAL port. No cloud port or tool executor is accepted. */
export function withBehaviorReasoning(local:(q:LocalReasoningQuery,s:AbortSignal)=>ReturnType<EnginePort>,options:BehaviorReasoningOptions){
  return async(query:LocalReasoningQuery,signal:AbortSignal):ReturnType<EnginePort>=>{
    const text=query.text.trim().toLowerCase();
    const event:BehaviorInput['event']|null=/^(hi|hello|hey)[!.]?$/.test(text)?'greeting':/^(hurry|hurry up|please hurry)[!.]?$/.test(text)?'hurry':null;
    if(event===null)return local(query,signal);
    if(query.source==='external')return null;
    const before=options.stamp();if(!before)throw Error('ABE_CONTEXT_NOT_AUTHORIZED');
    const workStamp=JSON.stringify(options.working.snapshot());
    const adaptation=await options.adaptation?.(signal);signal.throwIfAborted();
    if(options.stamp()!==before)throw Error('ABE_CONTEXT_CHANGED');
    const decision=options.engine.evaluate({event,safety:false,acknowledged:false,working:options.working.snapshot()},adaptation);
    options.onDecision?.(structuredClone(decision));
    // The model sees only allowlisted alternatives, never memories/tasks or raw external content.
    const current=()=>options.stamp()===before&&JSON.stringify(options.working.snapshot())===workStamp?before:null;
    const answer=await selectBehaviorWording(decision,local,current,signal);
    return {reply:answer.reply,confidence:1};
  };
}
