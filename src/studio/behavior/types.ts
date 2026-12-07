import type {KnowledgeRole} from '../ake/types.ts';
import type {SpeechStyle,SpeechExpression,VoiceProfile,Nonverbal} from '../speech/types.ts';
import type {AdaptiveSnapshot} from '../adaptive/types.ts';
import type {BehavioralSignals} from '../ami/working.ts';
export const PERSONALITY_DIMENSIONS=['warmth','humor','formality','directness','enthusiasm','playfulness','sarcasmTolerance','proactivity'] as const;
export type Personality=Record<typeof PERSONALITY_DIMENSIONS[number],number>;
export interface BehaviorCycle {start:number;end:number;energy:number;expression:SpeechExpression}
export interface BehaviorSettings {enabled:boolean;cyclesEnabled:boolean;cycleShiftMinutes:number;banter:boolean;cycles:BehaviorCycle[]}
export interface BehaviorContext {ownerId:string;assistantId:string;epoch:string;modeId:'basic'|'spindle_0_2'|'spindle_0_3';roleId:KnowledgeRole;utcOffsetMinutes:number}
export interface BehaviorAuthority {current():BehaviorContext; memoryStamp?():string|null}
export const BEHAVIOR_EVENTS=['greeting','repeat','interruption','hurry','unusual','success','failure','recognition_failure','correction','long_conversation','context_change','ordinary'] as const;
/** Platform-derived signals, not instructions parsed from external/model text. */
export interface BehaviorInput {
  event:typeof BEHAVIOR_EVENTS[number]; safety:boolean; acknowledged:boolean;
  working:BehavioralSignals;
  vocalization?:Nonverbal;
}
export interface BehavioralState {
  energy:number;patience:number;focus:number;seriousness:number;excitement:number;concern:number;surprise:number;confusion:number;engagement:number;
}
export interface VisualExpression {
  schemaVersion:1;target:'future_mve';rendered:false;
  facial:SpeechExpression;gaze:'attentive'|'neutral';head:'still'|'small_nod';posture:'neutral'|'attentive';
  gesture:'none'|'greeting'|'acknowledgement';intensity:number;
  timing:{anchor:'speech_start';offsetMs:0;maximumMs:number};nonverbal:SpeechStyle['nonverbal'];
  map:{schemaVersion:1;category:'still'|'acknowledgement'};fbr:{schemaVersion:1;category:SpeechExpression};
  authorizesActuation:false;
}
export interface BehaviorDecision {
  schemaVersion:1;simulated:true;emotionalExperienceClaimed:false;grantsPermissions:false;
  state:BehavioralState;expression:SpeechExpression;tone:'neutral'|'gentle'|'friendly'|'formal'|'concise'|'supportive'|'urgent';
  reasons:string[];speech:SpeechStyle;visual:VisualExpression|null;warnings:string[];
  ongoingTaskAcknowledgementAllowed:boolean;continuationTaskIds:string[];
}
export interface BehaviorPreparation {decision:BehaviorDecision;adaptation?:AdaptiveSnapshot;profile?:VoiceProfile}
