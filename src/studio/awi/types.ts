export type ProviderId='wikipedia'|'wikidata'|'crossref';
export type Intent='reference'|'academic'|'population'|'comparison'|'current';
export interface SearchIntent {kind:Intent;query:string;subject:string;timeSensitive:boolean;explicit:boolean}
export interface SearchPolicy {
  schemaVersion:1;maxResults:number;maxDocuments:number;maxBytes:number;deadlineMs:number;retries:number;
  maxRequests:number;maxRedirects:number;cacheTtlMs:number;currentCacheMaxAgeMs:number;allowStaleOffline:boolean;
}
export const DEFAULT_SEARCH_POLICY:SearchPolicy={schemaVersion:1,maxResults:5,maxDocuments:3,maxBytes:262144,
  deadlineMs:15000,retries:1,maxRequests:6,maxRedirects:2,cacheTtlMs:21600000,currentCacheMaxAgeMs:60000,allowStaleOffline:true};
export interface WebSession {
  ownerId:string;assistantId:string;authorizationEpoch:string;modeId:'basic'|'spindle_0_2'|'spindle_0_3';
  online:boolean;privateContext:boolean;permissions:readonly string[];
}
export interface WebAuthority {
  current():WebSession;
  approveQuery(disclosure:{query:string;intent:Intent;providers:ProviderId[]},signal:AbortSignal):Promise<boolean>;
}
export interface Source {
  id:string;provider:ProviderId;url:string;title:string;retrievedAt:number;publishedAt:string|null;expiresAt:number;
  license:string;attribution:string;credibility:{basis:string;score:number};
}
export interface Fact {
  id:string;sourceId:string;subject:string;predicate:string;value:string;unit:string|null;asOf:string|null;
  kind:'statement'|'quantity'|'metadata';text:string;
}
export interface Document {source:Source;facts:Fact[]}
export interface Comparison {conflicts:{key:string;factIds:string[]}[];agreements:{key:string;factIds:string[]}[]}
export interface WebResult {
  schemaVersion:1;status:'answered'|'partial'|'unavailable'|'denied';code:string;reply:string;
  sources:Source[];facts:Fact[];citations:{label:string;sourceId:string}[];
  comparison:Comparison;freshness:'fresh'|'stale'|'insufficient';limitations:string[];
  generated:boolean;cache:'miss'|'fresh'|'stale';
  answerFactIds:string[];
}
export interface JsonTransport {get(url:string,signal:AbortSignal,policy:SearchPolicy):Promise<unknown>;session?(maxRequests:number):JsonTransport}
export interface Provider {
  id:ProviderId;minimumIntervalMs:number;
  retrieve(intent:SearchIntent,transport:JsonTransport,signal:AbortSignal,policy:SearchPolicy,now:number):Promise<Document[]>;
}
export interface WebCache {
  get(scope:Pick<WebSession,'ownerId'|'assistantId'>,key:string):{result:WebResult;savedAt:number}|undefined;
  put(scope:Pick<WebSession,'ownerId'|'assistantId'>,key:string,result:WebResult,savedAt:number):void;
}
