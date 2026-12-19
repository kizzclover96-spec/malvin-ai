import {channelBinding,type NativeAuthenticatedChannel} from '../hardware/shared/channel';
import {neuralFrameFrame,type NeuralFramePreferences} from '../aim/neuralframe';
/** Existing native channel adapter. No JavaScript value creates owner authorization. */
export async function applyLighting(channel:NativeAuthenticatedChannel,ownerId:string,deviceId:string,p:NeuralFramePreferences,signal:AbortSignal){
 const current=channelBinding(channel,'hardware.lighting');
 const before=current(),identity=channel.current();
 if(!before||!identity||identity.ownerId!==ownerId||identity.deviceId!==deviceId)throw Error('LIGHTING_AUTHORIZATION_REQUIRED');
 signal.throwIfAborted();
 const result=await channel.request('hardware.v1',neuralFrameFrame(p),AbortSignal.any([signal,AbortSignal.timeout(3000)]));
 signal.throwIfAborted();
 if(before!==current())throw Error('LIGHTING_SESSION_CHANGED');
 if(result.length!==1||result[0]!==1)throw Error('LIGHTING_NOT_CONFIRMED');
 return {applied:true as const};
}
