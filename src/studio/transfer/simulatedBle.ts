import {MockDevice} from './mockDevice';
import type {Transport} from './transport';
/** Same installer/ANTP state machine, fragmented like GATT; never a source of native authorization. */
export class SimulatedBleTransport implements Transport {
 readonly kind='simulated' as const;readonly label='Simulated BLE';readonly chunkSize=160;readonly windowBytes=640;
 private receive:(bytes:Uint8Array)=>void=()=>{};
 constructor(readonly device:MockDevice){device.setReceiver(bytes=>{for(let at=0;at<bytes.length;at+=180)this.receive(bytes.slice(at,at+180));});}
 setReceiver(callback:(bytes:Uint8Array)=>void){this.receive=callback;}
 open(){return this.device.open();}
 async write(bytes:Uint8Array){for(let at=0;at<bytes.length;at+=180)await this.device.write(bytes.slice(at,at+180));}
 close(){return this.device.close();}
}
