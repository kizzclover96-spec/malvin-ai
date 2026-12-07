import { checkCompatibility, validatePackageBytes, type BuiltPackage } from '../package';
import type { DeviceInfo } from '../types';
import {
  dataPayload, encodeFrame, FrameParser, jsonBytes, MSG, parseJson, readU32,
  type Frame,
} from './protocol';
import type { Transport } from './transport';

export class DeployError extends Error {
  constructor(public code: string, message: string, public details: string[] = []) {
    super(message);
  }
}

export type Stage = 'connect' | 'check' | 'send' | 'verify' | 'commit' | 'confirm' | 'done';

export interface Progress {
  stage: Stage;
  sent: number;
  total: number;
  message: string;
}

export interface InstallOptions {
  onProgress?: (p: Progress) => void;
  signal?: AbortSignal;
  ackTimeoutMs?: number;
  verifyTimeoutMs?: number;
}

/** One connection to a device: handshake, compatibility check, atomic install. */
export class DeviceSession {
  private parser = new FrameParser();
  private inbox: Frame[] = [];
  private wake: (() => void) | null = null;
  private seq = 0;
  info!: DeviceInfo;

  private constructor(private t: Transport) {
    t.setReceiver((b) => {
      this.inbox.push(...this.parser.push(b));
      this.wake?.();
    });
  }

  static async connect(
    t: Transport,
    onProgress?: (p: Progress) => void,
    helloWindowMs = 8000,
  ): Promise<DeviceSession> {
    const s = new DeviceSession(t);
    onProgress?.({ stage: 'connect', sent: 0, total: 0, message: `Opening ${t.label}…` });
    await t.open();

    // An ESP32 may reboot when the port opens, so keep asking until it answers.
    const deadline = Date.now() + helloWindowMs;
    let reply: Frame | null = null;
    while (!reply && Date.now() < deadline) {
      await s.send(MSG.HELLO, jsonBytes({ proto: 1, host: 'malvin-studio' }));
      reply = await s.next([MSG.HELLO_ACK], 700);
    }
    if (!reply) {
      await t.close();
      throw new DeployError('NO_DEVICE', 'The device did not answer. Check it is powered, running assistant firmware, and not in use by another program (like the Serial Monitor).');
    }
    s.info = parseJson<DeviceInfo>(reply.payload);
    return s;
  }

  private send(type: number, payload?: Uint8Array) {
    return this.t.write(encodeFrame(type, this.seq++, payload));
  }

  /** Next frame of one of `types` (or an ERROR), or null on timeout. */
  private async next(types: number[], timeoutMs: number): Promise<Frame | null> {
    const end = Date.now() + timeoutMs;
    for (;;) {
      const i = this.inbox.findIndex((f) => types.includes(f.type) || f.type === MSG.ERROR);
      if (i >= 0) return this.inbox.splice(i, 1)[0];
      const left = end - Date.now();
      if (left <= 0) return null;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, left);
        this.wake = () => { clearTimeout(timer); resolve(); };
      });
      this.wake = null;
    }
  }

  private fail(f: Frame): never {
    let code = 'DEVICE_ERROR';
    let message = 'The device reported an error.';
    try {
      const j = parseJson<{ code?: string; message?: string }>(f.payload);
      code = j.code ?? code;
      message = j.message ?? message;
    } catch { /* keep defaults */ }
    throw new DeployError(code, message);
  }

  private async expectJson<T>(type: number, ack: number, payload: Uint8Array | undefined, timeoutMs: number, what: string, retries = 1): Promise<T> {
    for (let attempt = 0; attempt <= retries; attempt++) {
      await this.send(type, payload);
      const f = await this.next([ack], timeoutMs);
      if (!f) continue;
      if (f.type === MSG.ERROR) this.fail(f);
      return parseJson<T>(f.payload);
    }
    throw new DeployError('TIMEOUT', `The device did not respond to ${what}.`);
  }

  /** Compatibility check against what this device just reported. Nothing is sent. */
  checkPackage(pkg: BuiltPackage) {
    return checkCompatibility(pkg.manifest, this.info, pkg.bytes.length, pkg.sha256);
  }

  async install(pkg: BuiltPackage, opts: InstallOptions = {}): Promise<NonNullable<DeviceInfo['installed']>> {
    const { onProgress, signal } = opts;
    const ackTimeout = opts.ackTimeoutMs ?? 3000;
    const total = pkg.bytes.length;
    const report = (stage: Stage, sent: number, message: string) => onProgress?.({ stage, sent, total, message });
    const checkAbort = () => {
      if (signal?.aborted) throw new DeployError('CANCELLED', 'Installation cancelled.');
    };

    report('check', 0, 'Checking package integrity…');
    const packageCheck = await validatePackageBytes(pkg.bytes);
    if (!packageCheck.ok || packageCheck.sha256 !== pkg.sha256) {
      throw new DeployError('INVALID_PACKAGE', 'The package failed its local integrity check and was not sent.', packageCheck.errors);
    }

    report('check', 0, 'Checking compatibility…');
    const compat = this.checkPackage(pkg);
    if (!compat.ok) {
      throw new DeployError('INCOMPATIBLE', 'This assistant package is not compatible with the connected device.', compat.blockers);
    }

    let begun = false;
    try {
      const begin = await this.expectJson<{ ok: boolean; code?: string; message?: string; resumeOffset?: number }>(
        MSG.BEGIN, MSG.BEGIN_ACK,
        jsonBytes({ size: total, sha256: pkg.sha256, assistantId: pkg.manifest.assistantId, packageVersion: pkg.manifest.packageVersion }),
        5000, 'the start request',
      );
      if (!begin.ok) throw new DeployError(begin.code ?? 'REJECTED', begin.message ?? 'The device refused the package.');
      begun = true;

      let acked = Math.min(Math.max(begin.resumeOffset ?? 0, 0), total);
      let sent = acked;
      let dups = 0;
      let stalls = 0;
      // After a go-back, the device still answers the frames that were already in
      // flight. Those duplicate ACKs are expected and must not trigger another go-back.
      let ignoreDups = 0;
      report('send', acked, acked > 0 ? `Resuming at ${acked} bytes…` : 'Sending assistant…');

      while (acked < total) {
        checkAbort();
        while (sent < total && sent - acked < this.t.windowBytes) {
          const n = Math.min(this.t.chunkSize, total - sent);
          await this.send(MSG.DATA, dataPayload(sent, pkg.bytes.subarray(sent, sent + n)));
          sent += n;
        }
        const f = await this.next([MSG.ACK], ackTimeout);
        if (!f) {
          if (++stalls > 5) throw new DeployError('TIMEOUT', 'The transfer stalled. Move closer or check the cable, then try again.');
          sent = acked; // nothing came back: resend from the last confirmed byte
          ignoreDups = 0;
          dups = 0;
          continue;
        }
        if (f.type === MSG.ERROR) this.fail(f);
        const n = readU32(f.payload);
        if (n > acked && n <= total) {
          acked = n;
          dups = 0;
          stalls = 0;
          report('send', acked, `Sending assistant… ${Math.round((acked / total) * 100)}%`);
        } else if (ignoreDups > 0) {
          ignoreDups--;
        } else if (++dups >= 2) {
          ignoreDups = Math.ceil((sent - acked) / this.t.chunkSize);
          sent = acked; // the device keeps asking for the same byte: go back
          dups = 0;
        }
      }

      checkAbort();
      report('verify', total, 'Device is verifying the package…');
      const verify = await this.expectJson<{ ok: boolean; code?: string; detail?: string }>(
        MSG.END, MSG.VERIFY, undefined, opts.verifyTimeoutMs ?? 30000, 'verification', 0,
      );
      if (!verify.ok) throw new DeployError(verify.code ?? 'VERIFY_FAILED', verify.detail ?? 'The device rejected the package.');

      checkAbort();
      report('commit', total, 'Switching to the new assistant…');
      const commit = await this.expectJson<{ ok: boolean; code?: string; detail?: string }>(
        MSG.COMMIT, MSG.COMMIT_ACK, undefined, 15000, 'the install step', 0,
      );
      if (!commit.ok) throw new DeployError(commit.code ?? 'COMMIT_FAILED', commit.detail ?? 'The device could not finish installing.');
      begun = false;

      report('confirm', total, 'Confirming the installed assistant…');
      const status = await this.expectJson<{ installed: DeviceInfo['installed'] }>(
        MSG.STATUS, MSG.STATUS_ACK, undefined, 5000, 'the status check',
      );
      if (!status.installed || status.installed.sha256 !== pkg.sha256) {
        throw new DeployError('NOT_CONFIRMED', 'The device did not report the new assistant after install. Your previous assistant may still be active.');
      }
      this.info.installed = status.installed;
      report('done', total, 'Installed and verified.');
      return status.installed;
    } catch (err) {
      if (begun) {
        // Best effort: throw away the staged copy. The active assistant is untouched.
        try { await this.send(MSG.ABORT); await this.next([MSG.ABORT_ACK], 1000); } catch { /* ignore */ }
      }
      throw err;
    }
  }

  async close() {
    await this.t.close();
  }
}

