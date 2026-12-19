import { BLE_TRANSFER,FrameParser,MSG } from './protocol';
import type { Transport } from './transport';

export const bleSupported = (): boolean => typeof navigator !== 'undefined' && !!navigator.bluetooth && globalThis.isSecureContext===true;
export const wirelessInstallationStatus=()=>({available:false as const,code:'PHASE1_AUTHENTICATION_UNAVAILABLE',message:'Bluetooth is the intended primary installation route. Live writes remain blocked until native owner authentication and secure transport are ready.'});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class BleTransport implements Transport {
  readonly kind = 'ble' as const;
  readonly label = 'Bluetooth';
  readonly chunkSize = 160; // 160 + 4 + 8 framing = 172 <= maxWrite
  readonly windowBytes = 1600;

  private maxWrite = 20; // Web Bluetooth exposes no negotiated MTU; use the conservative ATT payload.
  private device: BluetoothDeviceLike | null = null;
  private rx: BluetoothCharacteristicLike | null = null;
  private tx: BluetoothCharacteristicLike | null = null;
  private receiver: (b: Uint8Array) => void = () => {};
  private closed=true;
  private writes:Promise<void>=Promise.resolve();
  private disconnected=()=>{this.closed=true;this.rx=null;};
  private onValue = (e: Event) => {
    const v = (e.target as BluetoothCharacteristicLike).value;
    if (v) this.receiver(new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)));
  };

  setReceiver(cb: (b: Uint8Array) => void) {
    this.receiver = cb;
  }

  async open() {
    if (!bleSupported()||!navigator.bluetooth) throw new Error('Web Bluetooth requires a supported browser and HTTPS or loopback. Use a compatible Chromium browser, or USB fallback.');
    try{
    this.device = await navigator.bluetooth.requestDevice({
      filters: [{ namePrefix: BLE_TRANSFER.namePrefix }],
      optionalServices: [BLE_TRANSFER.service],
    });
    this.device.addEventListener('gattserverdisconnected',this.disconnected);
    const server = await this.device.gatt?.connect();
    if (!server) throw new Error('Could not open a Bluetooth connection.');
    const service = await server.getPrimaryService(BLE_TRANSFER.service);
    this.rx = await service.getCharacteristic(BLE_TRANSFER.rx);
    this.tx = await service.getCharacteristic(BLE_TRANSFER.tx);
    this.tx.addEventListener('characteristicvaluechanged', this.onValue);
    await this.tx.startNotifications();
    this.closed=false;
    }catch(error){await this.close();throw error;}
  }

  async write(bytes: Uint8Array) {
    // CRC is not authentication. With Phase 1 frozen only public HELLO/STATUS probes may pass.
    if(!(bytes instanceof Uint8Array)||bytes.length<8||bytes.length>1032)throw Error('BLE_FRAME_LIMIT');
    const parser=new FrameParser(),frames=parser.push(bytes);
    if(frames.length!==1||parser.badCrc||frames[0].payload.length+8!==bytes.length||(frames[0].type!==MSG.HELLO&&frames[0].type!==MSG.STATUS))throw Error('PHASE1_AUTHENTICATION_UNAVAILABLE');
    const work=this.writes.then(()=>this.writeProbe(bytes));this.writes=work.catch(()=>{});return work;
  }
  private async writeProbe(bytes:Uint8Array){
    const rx = this.rx;
    if (!rx||this.closed) throw new Error('Bluetooth is not connected.');
    for (let i = 0; i < bytes.length; i += this.maxWrite) {
      const part = bytes.subarray(i, Math.min(i + this.maxWrite, bytes.length));
      for (let attempt = 0; ; attempt++) {
        if(this.closed)throw Error('BLE_DISCONNECTED');
        try {
          if (rx.writeValueWithoutResponse) await rx.writeValueWithoutResponse(part as BufferSource);
          else await rx.writeValue(part as BufferSource);
          break;
        } catch (err) {
          // "GATT operation already in progress" under load: back off briefly.
          if (attempt >= 3) throw err;
          await sleep(8 + attempt * 4);
        }
      }
    }
  }

  async close() {
    this.closed=true;
    this.device?.removeEventListener('gattserverdisconnected',this.disconnected);
    try { this.tx?.removeEventListener('characteristicvaluechanged', this.onValue); } catch { /* ignore */ }
    try { await this.tx?.stopNotifications(); } catch { /* ignore */ }
    try { this.device?.gatt?.disconnect(); } catch { /* ignore */ }
    this.rx = null;
    this.tx = null;
    this.device = null;
  }
}
