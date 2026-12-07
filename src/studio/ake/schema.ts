import {AKE_DOMAINS,AKE_ROLES} from './types.ts';
import {ALE_UNITS} from '../ale/engine.ts';
export const AKE_CONTRACT={schemaVersion:1,runtimeVersion:'1.0.0',namespace:'universal_offline_knowledge',domains:AKE_DOMAINS,roles:AKE_ROLES,
  format:'plain-utf8-json-no-archives',maximumPackBytes:262144,maximumRecordsPerPack:512,maximumInstalledPacks:16,maximumIndexBytes:1048576,
  maximumQueryCharacters:500,maximumCandidates:512,maximumHits:5,requestDeadlineMs:6000,modelDeadlineMs:4500,
  trust:'independently-reviewed-catalog-pins-required',personalMemoryAllowed:false,antpIncludesResourceBodies:false,
  requiredHostFeatures:['explicit-install-approval','authenticated-owner-mode-context','private-staging','atomic-durable-commit','rollback-recovery','storage-reservation','no-executable-content','independent-license-review'],
  referenceLifecycle:'bounded-in-memory-not-android-storage',referenceModelOutput:{ids:['K1']},
};
export const ALE_CONTRACT={schemaVersion:1,arithmetic:'bounded-recursive-descent-no-eval',maximumAbsoluteNumber:1e15,maximumExpressionTokens:128,maximumExpressionDepth:16,
  displaySignificantDigits:12,units:ALE_UNITS,dateTime:'strict-UTC-only-no-DST',maximumStatisticsSamples:1000,maximumTasks:32,
  operations:['expression','percentage','percentage_change','fraction','ratio','convert','date_difference','date_add','duration','linear','statistics','compare','boolean','plan','routine'],
  sensorInterpretation:'separate-live-host-authority-no-diagnosis',deviceExecution:false,modelGeneratedCode:false};
