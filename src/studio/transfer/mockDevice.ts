// A software NeuralSpine. It implements the device side of the protocol so the
// whole install flow can be tested without hardware, and it is the reference the
// firmware should match (stage -> verify -> commit; the active package is only
// replaced at COMMIT).

import { checkCompatibility, validatePackageBytes } from '../package';
import type { DeviceInfo } from '../types';
import {
  encodeFrame, FrameParser, jsonBytes, MSG, parseJson, readU32, u32,
  type Frame,
} from './protocol';
import type { Transport } from './transport';

export interface Faults {
  /** Silently drop the Nth DATA frame received (1-based) once. */
  dropDataFrame?: number;
  /** Flip a byte in the Nth DATA frame (1-based) once so the CRC fails. */
  corruptDataFrame?: number;
  /** Fail verification regardless of content. */
  failVerify?: boolean;
  /** Go silent after this many staged bytes (simulates a lost link). */
  stopAfterBytes?: number;
}

export function simulatedInfo(over: Partial<DeviceInfo> = {}): DeviceInfo {
  return {
    proto: 1,
    fw: '0.3.0',
    hw: 'neuralspine-s3-n16r8',
    caps: ['biometric', 'haptics', 'radar', 'led'],
    audio: { out: false, in: false, codecs: ['mp3'] },
    storage: { free: 6 * 1024 * 1024, max: 8 * 1024 * 1024 },
    installed: null,
    ...over,
  };
}

export class MockDevice implements Transport {
  readonly kind = 'simulated' as const;
  readonly label = 'Simulated NeuralSpine';
  readonly chunkSize = 480;
  readonly windowBytes = 4096;

  /** The currently active (committed) package. */
  active: Uint8Array | null = null;
  private staging: { sha: string; size: number; buf: Uint8Array; next: number; verified: boolean } | null = null;
  private rx: (b: Uint8Array) => void = () => {};
  private parser = new FrameParser();
  private queue: Promise<void> = Promise.resolve();
  private dataFrames = 0;
  private dropped = false;
  private corrupted = false;
  private silent = false;
  private interrupted = false;
  rejectedFrames = 0;

  constructor(public info: DeviceInfo = simulatedInfo(), public faults: Faults = {}) {}

  setReceiver(cb: (b: Uint8Array) => void) {
    this.rx = cb;
  }
  async open() { this.silent=false; }
  async close() {}

  async write(bytes: Uint8Array) {
    let data = bytes;
    // Frame corruption is applied to the raw bytes so the CRC check really runs.
    if (this.faults.corruptDataFrame && bytes[2] === MSG.DATA && !this.corrupted &&
        this.dataFrames + 1 === this.faults.corruptDataFrame) {
      data = bytes.slice();
      data[10] ^= 0xff;
      this.corrupted = true;
      this.dataFrames++; // counted, but it will fail CRC and be ignored
    }
    for (const f of this.parser.push(data)) {
      this.queue = this.queue.then(() => this.handle(f));
    }
    if (this.parser.badCrc > this.rejectedFrames) this.rejectedFrames = this.parser.badCrc;
  }

  private reply(type: number, payload?: Uint8Array) {
    if (this.silent) return;
    setTimeout(() => this.rx(encodeFrame(type, 0, payload)), 0);
  }
  private json(type: number, v: unknown) {
    this.reply(type, jsonBytes(v));
  }

  private async handle(f: Frame): Promise<void> {
    if (this.silent) return;
    switch (f.type) {
      case MSG.HELLO:
        return this.json(MSG.HELLO_ACK, this.info);

      case MSG.BEGIN: {
        const b = parseJson<{ size: number; sha256: string }>(f.payload);
        if (!(b.size > 0) || b.size > this.info.storage.max) {
          return this.json(MSG.BEGIN_ACK, { ok: false, code: 'NO_SPACE', message: 'Package is larger than the device allows.' });
        }
        if (b.size > this.info.storage.free) {
          return this.json(MSG.BEGIN_ACK, { ok: false, code: 'NO_SPACE', message: 'Not enough free space.' });
        }
        if (this.staging && this.staging.sha === b.sha256 && this.staging.size === b.size) {
          return this.json(MSG.BEGIN_ACK, { ok: true, resumeOffset: this.staging.next });
        }
        this.staging = { sha: b.sha256, size: b.size, buf: new Uint8Array(b.size), next: 0, verified: false };
        return this.json(MSG.BEGIN_ACK, { ok: true, resumeOffset: 0 });
      }

      case MSG.DATA: {
        if (!this.staging) return this.json(MSG.ERROR, { code: 'NO_SESSION', message: 'No transfer in progress.' });
        this.dataFrames++;
        if (this.faults.dropDataFrame === this.dataFrames && !this.dropped) {
          this.dropped = true;
          return;
        }
        const offset = readU32(f.payload);
        const chunk = f.payload.subarray(4);
        const s = this.staging;
        if (offset === s.next && offset + chunk.length <= s.size) {
          s.buf.set(chunk, offset);
          s.next += chunk.length;
        }
        if (!this.interrupted && this.faults.stopAfterBytes !== undefined && s.next >= this.faults.stopAfterBytes) {
          this.interrupted=true;
          this.silent = true;
          return;
        }
        return this.reply(MSG.ACK, u32(s.next)); // always ack what we have (also resyncs the host)
      }

      case MSG.END: {
        const s = this.staging;
        if (!s || s.next !== s.size) {
          return this.json(MSG.VERIFY, { ok: false, code: 'INCOMPLETE', detail: 'Not all bytes were received.' });
        }
        if (this.faults.failVerify) {
          return this.json(MSG.VERIFY, { ok: false, code: 'VERIFY_FAILED', detail: 'Simulated verification failure.' });
        }
        const check = await validatePackageBytes(s.buf);
        if (!check.ok || !check.manifest) {
          return this.json(MSG.VERIFY, { ok: false, code: 'BAD_PACKAGE', detail: check.errors.join(' ') });
        }
        if (check.sha256 !== s.sha) {
          return this.json(MSG.VERIFY, { ok: false, code: 'HASH_MISMATCH', detail: 'Package hash differs from the announced hash.' });
        }
        const compat = checkCompatibility(check.manifest, this.info, s.size, check.sha256);
        if (!compat.ok) {
          return this.json(MSG.VERIFY, { ok: false, code: 'INCOMPATIBLE', detail: compat.blockers.join(' ') });
        }
        s.verified = true;
        return this.json(MSG.VERIFY, { ok: true });
      }

      case MSG.COMMIT: {
        const s = this.staging;
        if (!s || !s.verified) {
          return this.json(MSG.COMMIT_ACK, { ok: false, code: 'NOT_VERIFIED', detail: 'Verify before commit.' });
        }
        const check = await validatePackageBytes(s.buf);
        this.active = s.buf; // the only moment the active assistant changes
        this.info = {
          ...this.info,
          installed: {
            assistantId: check.manifest!.assistantId,
            packageVersion: check.manifest!.packageVersion,
            sha256: s.sha,
          },
        };
        this.staging = null;
        return this.json(MSG.COMMIT_ACK, { ok: true, installed: this.info.installed });
      }

      case MSG.ABORT:
        this.staging = null;
        return this.reply(MSG.ABORT_ACK);

      case MSG.STATUS:
        return this.json(MSG.STATUS_ACK, { installed: this.info.installed });

      default:
        return this.json(MSG.ERROR, { code: 'UNKNOWN_MESSAGE', message: `Unknown message 0x${f.type.toString(16)}` });
    }
  }
}
