export interface LinkAuthorization {
 ownerId:string;deviceId:string;connectionId:string;epoch:string;expiresAt:number;permissions:readonly string[];
 /** Supplied only after native BOOTINS1 acceptance. Never derived from the package or browser consent. */
 installation?:Readonly<{bodySha256:string;bytes:number}>;
}
export interface NativeAuthenticatedChannel {
 readonly domain:'live'|'simulation';
 current():LinkAuthorization|null;
 request(purpose:'hardware.v1'|'audio.v1'|'antp.v1',bytes:Uint8Array,signal:AbortSignal):Promise<Uint8Array>;
}
/** Compatibility default: no application authority exists until native enrollment, trusted time
 * and operation-specific installation are verified. Unfreezing development does not grant access. */
export const frozenNativeChannel:NativeAuthenticatedChannel={domain:'live',current:()=>null,request:async()=>{throw Error('PHASE1_AUTHENTICATION_UNAVAILABLE');}};
export function channelBinding(channel:NativeAuthenticatedChannel,permission:string,now=()=>performance.now()){
 return ()=>authorizationStamp(channel.current(),permission,now());
}
export function authorizationStamp(c:LinkAuthorization|null,permission:string,now:number) {
 if(!c||![c.ownerId,c.deviceId,c.connectionId,c.epoch].every(x=>typeof x==='string'&&x.length>0&&x.length<=128)
   ||!Number.isFinite(now)||!Number.isFinite(c.expiresAt)||c.expiresAt<=now||!Array.isArray(c.permissions)||!c.permissions.includes(permission))return null;
 return JSON.stringify([c.ownerId,c.deviceId,c.connectionId,c.epoch,permission]);
}
