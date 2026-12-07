// Device transfer protocol v1. The same byte stream runs over USB serial and BLE.
//
// Frame:  A5 5A | type u8 | seq u8 | len u16 LE | payload[len] | crc16 u16 LE
// CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF) over type, seq, len, payload.
// Anything that is not a valid frame (boot logs, noise) is skipped by resyncing on A5 5A.

export const SOF0 = 0xa5;
export const SOF1 = 0x5a;
export const FRAME_OVERHEAD = 8;
export const MAX_PAYLOAD = 1024;

export const MSG = {
  HELLO: 0x01,
  BEGIN: 0x02,
  DATA: 0x03,
  END: 0x04,
  COMMIT: 0x05,
  ABORT: 0x06,
  STATUS: 0x07,
  HELLO_ACK: 0x81,
  BEGIN_ACK: 0x82,
  ACK: 0x83,
  VERIFY: 0x84,
  COMMIT_ACK: 0x85,
  ABORT_ACK: 0x86,
  STATUS_ACK: 0x87,
  ERROR: 0xff,
} as const;

export type MsgType = (typeof MSG)[keyof typeof MSG];

export interface Frame {
  type: number;
  seq: number;
  payload: Uint8Array;
}

export function crc16(bytes: Uint8Array, init = 0xffff): number {
  let crc = init;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i] << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

export function encodeFrame(type: number, seq: number, payload: Uint8Array = new Uint8Array(0)): Uint8Array {
  if (payload.length > MAX_PAYLOAD) throw new RangeError('Payload too large');
  const out = new Uint8Array(FRAME_OVERHEAD + payload.length);
  out[0] = SOF0;
  out[1] = SOF1;
  out[2] = type;
  out[3] = seq & 0xff;
  out[4] = payload.length & 0xff;
  out[5] = payload.length >> 8;
  out.set(payload, 6);
  const crc = crc16(out.subarray(2, 6 + payload.length));
  out[6 + payload.length] = crc & 0xff;
  out[7 + payload.length] = crc >> 8;
  return out;
}

export class FrameParser {
  private buf: number[] = [];
  badCrc = 0;

  push(chunk: Uint8Array): Frame[] {
    for (const b of chunk) this.buf.push(b);
    const frames: Frame[] = [];

    for (;;) {
      // find start of frame
      let s = 0;
      while (s + 1 < this.buf.length && !(this.buf[s] === SOF0 && this.buf[s + 1] === SOF1)) s++;
      if (s > 0) this.buf.splice(0, s);
      if (this.buf.length < 6) break;

      const len = this.buf[4] | (this.buf[5] << 8);
      if (len > MAX_PAYLOAD) {
        this.buf.splice(0, 2); // not a real frame start
        continue;
      }
      const total = FRAME_OVERHEAD + len;
      if (this.buf.length < total) break;

      const body = Uint8Array.from(this.buf.slice(2, 6 + len));
      const crc = this.buf[6 + len] | (this.buf[7 + len] << 8);
      if (crc16(body) !== crc) {
        this.badCrc++;
        this.buf.splice(0, 2);
        continue;
      }
      frames.push({
        type: this.buf[2],
        seq: this.buf[3],
        payload: Uint8Array.from(this.buf.slice(6, 6 + len)),
      });
      this.buf.splice(0, total);
    }
    return frames;
  }
}

const enc = new TextEncoder();
const dec = new TextDecoder();
export const jsonBytes = (v: unknown): Uint8Array => enc.encode(JSON.stringify(v));
export const parseJson = <T>(b: Uint8Array): T => JSON.parse(dec.decode(b)) as T;

export function dataPayload(offset: number, chunk: Uint8Array): Uint8Array {
  const out = new Uint8Array(4 + chunk.length);
  new DataView(out.buffer).setUint32(0, offset, true);
  out.set(chunk, 4);
  return out;
}

export const readU32 = (b: Uint8Array): number =>
  new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(0, true);

export const u32 = (n: number): Uint8Array => {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, n, true);
  return out;
};

// ---- BLE transfer service (Web Bluetooth) --------------------------------
export const BLE_TRANSFER = {
  service: 'a3c87510-8ed3-4bdf-8a39-a01bebede295',
  rx: 'a3c87511-8ed3-4bdf-8a39-a01bebede295', // host -> device (write without response)
  tx: 'a3c87512-8ed3-4bdf-8a39-a01bebede295', // device -> host (notify)
  namePrefix: 'ANTHONY',
} as const;
