import type { AmiStore, Namespace } from './types.ts';
/** Contract only. Implemented later by the independently developed native host. */
export interface NativeAmiInitialization extends Namespace {
  authorizationEpoch:string;
  installationVerified:boolean;phoneAuthorized:boolean;configurationVerified:boolean;
}
export interface NativeAmiReadiness {
  schemaVersion:1;encryptedStorageVerified:boolean;ownerIsolationVerified:boolean;
  keyAvailable:boolean;indexReady:boolean;freeBytes:number;
}
export interface NativeAmiProvider {
  /** Resolve evidence in the authoritative host; request JSON cannot establish these flags. */
  initialize(context:NativeAmiInitialization,signal:AbortSignal):Promise<{store:AmiStore;readiness:NativeAmiReadiness}>;
  suspend(scope:Namespace):Promise<void>;
  close(scope:Namespace):Promise<void>;
  /** Background work must revalidate host authorization, bound time/rows and support cancellation. */
  maintenance(scope:Namespace,budget:{maximumRows:number;deadlineMs:number},signal:AbortSignal):Promise<void>;
}
