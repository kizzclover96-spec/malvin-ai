export const AKE_VERSION='1.0.0';
export const AKE_DOMAINS=['dictionary','vocabulary','mathematics','physics','chemistry','biology','geography','history','technology','programming','business','economics','daily','practical','education','fitness','wellness'] as const;
export const AKE_ROLES=['personal-companion','academic-assistant','business-assistant','daily-life-assistant','body-coach'] as const;
export type KnowledgeDomain=typeof AKE_DOMAINS[number];
export type KnowledgeRole=typeof AKE_ROLES[number];
export interface KnowledgeRecord{
  id:string;term:string;aliases:string[];domain:KnowledgeDomain;roles:KnowledgeRole[];
  kind:'definition'|'statement'|'procedure'|'constant';text:string;steps:string[];prerequisites:string[];limitations:string[];
  claimKey:string;claimValue:string;source:{url:string;title:string;revision:string};review:'reference_checked'|'illustrative';
  validFrom:string;expiresAt:string|null;
}
export interface KnowledgeManifest{
  schemaVersion:1;id:string;version:string;locale:string;domains:KnowledgeDomain[];roles:KnowledgeRole[];
  publisher:string;license:{id:string;notice:string;url:string};sourceRevision:string;minimumRuntime:string;
  sizeBytes:number;sha256:string;recordCount:number;dependencies:{id:string;version:string}[];
}
export interface KnowledgeSession{ownerId:string;assistantId:string;authorizationEpoch:string;modeId:'basic'|'spindle_0_2'|'spindle_0_3';roleId:KnowledgeRole;locale:string;permissions:string[]}
export interface KnowledgeAuthority{current():KnowledgeSession}
export interface KnowledgeHit{record:KnowledgeRecord;packId:string;packVersion:string;license:KnowledgeManifest['license'];score:number}
export interface KnowledgeResult{schemaVersion:1;status:'answered'|'unavailable'|'denied'|'ambiguous'|'conflict';code:string;reply:string;hits:KnowledgeHit[];selectedIds:string[];generated:boolean;limitations:string[];resourceRevision:number}
export interface NativeKnowledgeHost{
  trustedCatalog():readonly KnowledgeManifest[];
  reserveStaging(bytes:number,signal:AbortSignal):Promise<{release():void}>;
  readPinnedResource(id:string,version:string,signal:AbortSignal):AsyncIterable<Uint8Array>;
  commitAtomically(id:string,version:string,bytes:Uint8Array,signal:AbortSignal):Promise<void>;
  recoverPreviousVersion(id:string):Promise<void>;
}
