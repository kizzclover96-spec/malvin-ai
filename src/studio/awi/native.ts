import type {JsonTransport,SearchPolicy,Source,WebAuthority,WebCache} from './types.ts';
/** Host contracts only; native Android implementation belongs to the phone project. */
export interface NativeWebHost{
  authority:WebAuthority;cache:WebCache;
  /** Must enforce vetted/pinned destinations, TLS, redirects and actual decoded-byte limits. */
  networkSession(policy:SearchPolicy,signal:AbortSignal):JsonTransport;
  connectivity():{online:boolean;metered:boolean};
  cancelOwnerRequests(ownerId:string,authorizationEpoch:string):void;
  presentSources(sources:readonly Source[]):Promise<void>;
  backgroundLease(maximumDurationMs:number,signal:AbortSignal):Promise<{release():void}>;
}
