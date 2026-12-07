import type { EnginePort, LocalReasoningQuery } from '../aic/types.ts';
import type { AleXMemoryIntelligence } from './memory.ts';
import { fail } from './validation.ts';
import type { WorkingConversation } from './working.ts';
export function createAmiMemoryPort(memory:AleXMemoryIntelligence):EnginePort {
  return async(query,signal)=>{
    if(query.source==='external')return fail('AMI_UNTRUSTED_ORIGIN');
    const data=await memory.context(query.requestId,query.text.slice(0,500),signal);
    return {reply:data.facts.length?data.facts.map(f=>`${f.topic}: ${f.content}`).join('\n'):
      data.conflictingTopics.length?'Stored information conflicts; ask the owner to resolve it.':'No relevant confirmed memory is available.',confidence:data.facts.length?0.5:0};
  };
}
export function withAmiReasoning(memory:AleXMemoryIntelligence,local:(query:LocalReasoningQuery,signal:AbortSignal)=>ReturnType<EnginePort>,working?:WorkingConversation){
  return async(query:LocalReasoningQuery,signal:AbortSignal):ReturnType<EnginePort>=>{
    if(query.source==='external')return fail('AMI_UNTRUSTED_ORIGIN');
    let context=await memory.context(query.requestId,query.text.slice(0,500),signal);
    const previous=working?.snapshot().previousTopic;
    let resolvedSubject:string|undefined;
    if(!context.facts.length&&!context.conflictingTopics.length&&previous&&/\b(it|that|one|they|earlier|again|mentioned|das|es|diese)\b/i.test(query.text)){
      context=await memory.context(query.requestId,query.text.slice(0,350)+' '+previous,signal);if(context.facts.length)resolvedSubject=previous;
    }
    working?.observe(query.text.slice(0,500),context.facts[0]?.topic);
    // Missing/conflicting personal facts are not a creative-generation task.
    if(context.conflictingTopics.length)return {reply:'Stored information conflicts. Please clarify the correct information with the owner.',confidence:0};
    if(!context.facts.length)return {reply:'No relevant confirmed memory is available. I do not know that personal information.',confidence:0};
    const text=resolvedSubject?`The owner's question refers to their ${JSON.stringify(resolvedSubject)}. ${query.text}`:query.text;
    const answer=await local({...query,text,localMemory:context},signal);
    if(!answer) return fail('AMI_LOCAL_REASONING_UNAVAILABLE');
    return answer;
  };
}
