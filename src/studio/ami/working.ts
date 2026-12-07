import type { Namespace } from './types.ts';
import { id, normalize, text, fail } from './validation.ts';
import type { MemoryHit } from './types.ts';
export interface BehavioralSignals {
  schemaVersion: 1; temporary: true; repeatedRequests: number; activeTasks: string[]; completedTasks: string[];
  interruptions: number; previousTopic: string | null; emotionalExperienceClaimed: false;
}
/** Temporary conversational observations only. No adaptation, inference or scheduling. */
export class WorkingConversation {
  private scope='';private last=0;private requests=new Map<string,number>();
  private tasks=new Map<string,'active'|'completed'>();private interruptions=0;private previousTopic:string|null=null;
  private readonly current:()=>Namespace&{authorizationEpoch:string};private readonly clock:()=>number;
  constructor(current:()=>Namespace&{authorizationEpoch:string},clock:()=>number=Date.now){this.current=current;this.clock=clock;}
  private guard(touch=false){const s=this.current();const scope=JSON.stringify([id(s.ownerId),id(s.assistantId),id(s.authorizationEpoch)]);const now=this.clock();
    if(!Number.isSafeInteger(now)||now<0)fail('AMI_CLOCK_INVALID');
    if(scope!==this.scope||now-this.last>300_000||now<this.last){this.clear();this.last=now;}this.scope=scope;if(touch)this.last=now;}
  clear(){this.requests.clear();this.tasks.clear();this.interruptions=0;this.previousTopic=null;}
  observe(request:string,topic?:string):BehavioralSignals{
    this.guard(true);const key=normalize(text(request,500));if(this.requests.size>=32&&!this.requests.has(key))this.requests.delete(this.requests.keys().next().value!);
    this.requests.set(key,Math.min(100,(this.requests.get(key)??0)+1));if(topic!==undefined)this.previousTopic=text(topic,120);
    return this.snapshot();
  }
  task(taskId:string,state:'active'|'completed'){this.guard(true);id(taskId);if(state!=='active'&&state!=='completed')fail('AMI_INVALID_REQUEST');
    if(this.tasks.size>=16&&!this.tasks.has(taskId))this.tasks.delete(this.tasks.keys().next().value!);this.tasks.set(taskId,state);}
  interrupt(){this.guard(true);this.interruptions=Math.min(100,this.interruptions+1);}
  snapshot():BehavioralSignals{this.guard();return {schemaVersion:1,temporary:true,repeatedRequests:Math.max(0,...this.requests.values()),
    activeTasks:[...this.tasks].filter(([,state])=>state==='active').map(([key])=>key),completedTasks:[...this.tasks].filter(([,state])=>state==='completed').map(([key])=>key),
    interruptions:this.interruptions,previousTopic:this.previousTopic,emotionalExperienceClaimed:false};}
}
export const BEHAVIOR_TOPICS=['communication.formality','communication.humor','communication.sarcasm','routine.time_preference','role.communication','feedback.correction'] as const;
/** Compatibility payload for future ABE; no behavior changes or emotional inference. */
export function prepareAbeContext(temporary:BehavioralSignals,hits:MemoryHit[]){
  return {schemaVersion:1,temporary:structuredClone(temporary),preferences:hits.filter(h=>h.item.assertion==='confirmed'&&!h.conflict&&!h.instructionLike
    &&BEHAVIOR_TOPICS.some(topic=>topic===h.item.topic)).map(h=>({recordId:h.item.id,revision:h.item.revision,topic:h.item.topic,value:h.item.content,roleId:h.item.roleId,updatedAt:h.item.updatedAt,corrections:h.item.corrections})),
    grantsPermissions:false,emotionalExperienceClaimed:false};
}
