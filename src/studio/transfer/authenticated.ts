import type {Transport} from './transport.ts';
import type {NativeAuthenticatedChannel} from '../device-link/channel.ts';
import {authorizationStamp} from '../device-link/channel.ts';

/** Existing ANTP frames carried unchanged inside an independently authorized native channel.
 * Web Bluetooth discovery/bonding and package contents never create this channel. */
export class AuthenticatedInstallationTransport implements Transport {
  readonly kind='ble' as const;
  readonly label='Authenticated Bluetooth';
  readonly chunkSize=160;
  readonly windowBytes=160;
  private receive:(bytes:Uint8Array)=>void=()=>{};
  private controller:AbortController|null=null;
  private stamp:string|null=null;
  private tail:Promise<void>=Promise.resolve();
  private queued=0;
  private readonly channel:NativeAuthenticatedChannel;
  private scope(c=this.channel.current()){
    const tag=authorizationStamp(c,'configuration.install',performance.now());
    if(!tag||!c)return null;
    const grant=c.installation;
    if(!grant)return this.channel.domain==='simulation'?tag:null;
    if(!/^[a-f0-9]{64}$/.test(grant.bodySha256)||!Number.isSafeInteger(grant.bytes)||grant.bytes<48||grant.bytes>0x5f0000)return null;
    return JSON.stringify([tag,grant.bodySha256,grant.bytes]);
  }
  requireTarget(bodySha256:string,bytes:number){
    const c=this.channel.current(),grant=c?.installation;
    if(!this.stamp||this.scope(c)!==this.stamp||!grant||bodySha256!==grant.bodySha256||bytes!==grant.bytes)
      throw Error('NATIVE_PACKAGE_APPROVAL_MISMATCH');
  }
  constructor(channel:NativeAuthenticatedChannel){this.channel=channel;}
  setReceiver(receive:(bytes:Uint8Array)=>void){this.receive=receive;}
  async open(){this.controller?.abort();this.stamp=this.scope();if(!this.stamp)throw Error('NATIVE_INSTALL_AUTHORIZATION_REQUIRED');this.controller=new AbortController();}
  async write(bytes:Uint8Array){
    if(!(bytes instanceof Uint8Array)||bytes.length<8||bytes.length>1000)throw Error('INSTALL_FRAME_LIMIT');
    if(this.queued>=4)throw Error('INSTALL_QUEUE_LIMIT');this.queued++;
    const copy=bytes.slice(),stamp=this.stamp,controller=this.controller;
    const work=this.tail.then(async()=>{try{
      if(!stamp||!controller||controller.signal.aborted||this.scope()!==stamp)throw Error('NATIVE_INSTALL_AUTHORIZATION_REVOKED');
      const response=await this.channel.request('antp.v1',copy,AbortSignal.any([controller.signal,AbortSignal.timeout(5000)]));
      if(controller.signal.aborted||this.scope()!==stamp)throw Error('NATIVE_INSTALL_AUTHORIZATION_REVOKED');
      if(!(response instanceof Uint8Array)||response.length>1032)throw Error('INSTALL_RESPONSE_LIMIT');
      if(response.length)this.receive(response);
    }finally{copy.fill(0);this.queued--;}});
    this.tail=work.catch(()=>{});return work;
  }
  async close(){this.controller?.abort();this.controller=null;this.stamp=null;}
}
