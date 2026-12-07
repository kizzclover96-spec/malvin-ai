import type {AmiSession} from '../ami/types.ts';
import type {KnowledgeRole} from '../ake/types.ts';

export const ADAPTIVE_VERSION = 1 as const;
export interface ActivityDefinition {id:string; kind:'command'|'activity'|'routine'; roles:KnowledgeRole[]}
export interface AdaptiveSettings {enabled:boolean; learning:boolean; suggestions:boolean; quietHours:[number,number]|null}
export interface AdaptiveAuthority {current():AmiSession; settings():AdaptiveSettings}
/** Host-observed outcome, not a transcript, model output or permission grant. */
export interface ActivityObservation {code:string; outcome:'succeeded'|'failed'|'recognition_failed'; minute:number}
export const PREFERENCE_VALUES = {
  'communication.formality':['casual','balanced','formal'],
  'communication.humor':['off','gentle'],
  'communication.sarcasm':['off','mild'],
  'routine.time_preference':['early','regular','late'],
  'role.communication':['concise','balanced','detailed'],
  'feedback.correction':['suggest_less','suggest_normally'],
} as const;
export type PreferenceTopic = keyof typeof PREFERENCE_VALUES;
export interface ConfirmedPreference {id:string; revision:number; topic:PreferenceTopic; value:string}
export interface AdaptivePattern {
  code:string; kind:ActivityDefinition['kind']; count:number; distinctDays:number; minute:number;
  confidence:number; expiresAt:number; roleRelevant:boolean; evidenceIds:string[];
  assertion:'inferred'; authorizesAutomation:false;
}
export interface AdaptiveSuggestion {
  kind:'routine_candidate'|'frequent_command'|'activity_candidate'; code:string; reason:string;
  confidence:number; evidenceIds:string[]; requiresConfirmation:true; authorizesAction:false;
}
export interface AdaptiveSnapshot {
  memoryStamp:string|null;
  binding:{ownerId:string;assistantId:string;epoch:string;roleId:string;modeId:string}; expiresAt:number;
  schemaVersion:1; patterns:AdaptivePattern[]; preferences:ConfirmedPreference[];
  correlations:{before:string;after:string;count:number;causal:false}[];
  suggestions:AdaptiveSuggestion[]; windowLimit:10; grantsPermissions:false;
}
