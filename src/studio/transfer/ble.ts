import { BLE_TRANSFER } from './protocol';
import type { Transport } from './transport';

export const bleSupported = (): boolean => typeof navigator !== 'undefined' && !!navigator.bluetooth;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class BleTransport implements Transport {
  readonly kind = 'ble' as const;
  readonly label = 'Bluetooth';
  readonly chunkSize = 160; // 160 + 4 + 8 framing = 172 <= maxWrite
  readonly windowBytes = 1600;

  private maxWrite = 180;
  private device: BluetoothDeviceLike | null = null;
  private rx: BluetoothCharacteristicLike | null = null;
  private tx: BluetoothCharacteristicLike | null = null;
  private receiver: (b: Uint8Array) => void = () => {};
  private onValue = (e: Event) => {
    const v = (e.target as BluetoothCharacteristicLike).value;
    if (v) this.receiver(new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)));
  };

  setReceiver(cb: (b: Uint8Array) => void) {
    this.receiver = cb;
  }

  async open() {
    if (!navigator.bluetooth) throw new Error('Web Bluetooth is not available. Use Chrome or Edge.');
    this.device = await navigator.bluetooth.requestDevice({
      filters: [{ namePrefix: BLE_TRANSFER.namePrefix }],
      optionalServices: [BLE_TRANSFER.service],
    });
    const server = await this.device.gatt?.connect();
    if (!server) throw new Error('Could not open a Bluetooth connection.');
    const service = await server.getPrimaryService(BLE_TRANSFER.service);
    this.rx = await service.getCharacteristic(BLE_TRANSFER.rx);
    this.tx = await service.getCharacteristic(BLE_TRANSFER.tx);
    this.tx.addEventListener('characteristicvaluechanged', this.onValue);
    await this.tx.startNotifications();
  }

  async write(bytes: Uint8Array) {
    const rx = this.rx;
    if (!rx) throw new Error('Bluetooth is not connected.');
    for (let i = 0; i < bytes.length; i += this.maxWrite) {
      const part = bytes.subarray(i, Math.min(i + this.maxWrite, bytes.length));
      for (let attempt = 0; ; attempt++) {
        try {
          if (rx.writeValueWithoutResponse) await rx.writeValueWithoutResponse(part as BufferSource);
          else await rx.writeValue(part as BufferSource);
          break;
        } catch (err) {
          // "GATT operation already in progress" under load: back off briefly.
          if (attempt >= 20) throw err;
          await sleep(8 + attempt * 4);
        }
      }
    }
  }

  async close() {
    try { this.tx?.removeEventListener('characteristicvaluechanged', this.onValue); } catch { /* ignore */ }
    try { await this.tx?.stopNotifications(); } catch { /* ignore */ }
    try { this.device?.gatt?.disconnect(); } catch { /* ignore */ }
    this.rx = null;
    this.tx = null;
    this.device = null;
  }
}
