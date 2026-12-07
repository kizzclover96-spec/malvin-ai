import {BEHAVIOR_EVENTS,PERSONALITY_DIMENSIONS} from './types.ts';
import {SPEECH_EXPRESSIONS} from '../speech/types.ts';
import {PREFERENCE_VALUES} from '../adaptive/types.ts';
export const ADAPTIVE_BEHAVIOR_CONTRACT={
  schemaVersion:1,sdkVersion:'0.7.0',adaptiveIntelligence:'AAI',behavioralEngine:'ABE',
  persistence:'AMI only; owner/assistant scoped; no private behavior in AIM/ANTP',
  observationWindowMaximum:10,observationRetentionDays:14,preferenceRetentionDays:30,
  confidenceMaximum:.85,decayHalfLifeDays:3,suggestionCooldownHours:6,suggestionsAreAuthorizations:false,
  personalityDimensions:PERSONALITY_DIMENSIONS,personalityBounds:[0,1],
  temporaryStateTtlMs:300000,maximumPerTurnDelta:.25,safetyOverrideImmediate:true,
  events:BEHAVIOR_EVENTS,expressions:SPEECH_EXPRESSIONS,confirmedPreferenceValues:PREFERENCE_VALUES,
  simulatedEmotions:true,biologicalExperienceClaimed:false,
  visual:{schemaVersion:1,target:'future_mve',renderingImplemented:false,actuationAuthorized:false,mapVersion:1,fbrVersion:1},
  localReasoning:'AIC local port; closed social variants; no factual rewriting or cloud fallback',
  basic:{learning:false,deterministicBehavior:true},
};
