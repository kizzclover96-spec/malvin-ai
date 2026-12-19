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
  /** Link interruption may retain device staging. Explicit cancellation still aborts it. */
  preserveInterruptedStaging?:boolean;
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

    if(pkg.manifest.voiceManifest.external){
      if(!pkg.sharedVoice||JSON.stringify(pkg.sharedVoice.reference)!==JSON.stringify(pkg.manifest.voiceManifest.external))
        throw new DeployError('VOICE_MISSING','The referenced voice library must be loaded before installation.');
      await this.ensureVoice(pkg.sharedVoice,opts);
    }

    this.t.requireTarget?.(pkg.sha256, total);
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

      const resume=begin.resumeOffset??0;
      if(!Number.isSafeInteger(resume)||resume<0||resume>total)throw new DeployError('INVALID_RESUME','The device returned an invalid resume position.');
      let acked = resume;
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
        if(f.payload.length!==4)throw new DeployError('INVALID_ACK','Malformed device acknowledgement.');
        const n = readU32(f.payload);
        if(n>sent)throw new DeployError('INVALID_ACK','The device acknowledged bytes that were not sent.');
        if (n > acked && n <= sent) {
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
      if (!status.installed || status.installed.sha256 !== pkg.sha256||status.installed.assistantId!==pkg.manifest.assistantId||status.installed.packageVersion!==pkg.manifest.packageVersion) {
        throw new DeployError('NOT_CONFIRMED', 'The device did not report the new assistant after install. Your previous assistant may still be active.');
      }
      this.info.installed = status.installed;
      report('done', total, 'Installed and verified.');
      return status.installed;
    } catch (err) {
      if (begun&&(!opts.preserveInterruptedStaging||signal?.aborted||!(err instanceof DeployError)||err.code!=='TIMEOUT')) {
        // Best effort: throw away the staged copy. The active assistant is untouched.
        try { await this.send(MSG.ABORT); await this.next([MSG.ABORT_ACK], 1000); } catch { /* ignore */ }
      }
      throw err;
    }
  }

  async close() {
    await this.t.close();
  }

  async ensureVoice(library:import('../../voice-scripts/sharedVoice').VoiceLibrary,opts:InstallOptions={}){
    opts.signal?.throwIfAborted();
    if(!this.info.audio.codecs?.includes('shared_voice_v1'))throw new DeployError('VOICE_PROTOCOL','This firmware cannot install independent voice libraries.');
    const {verifyVoiceLibrary}=await import('../../voice-scripts/sharedVoice');
    await verifyVoiceLibrary(library.bytes,library.reference);
    this.t.requireTarget?.(library.sha256,library.bytes.length);
    const begin=await this.expectJson<{ok:boolean;already?:boolean;resumeOffset?:number}>(MSG.BEGIN,MSG.BEGIN_ACK,
      jsonBytes({kind:'voice',size:library.bytes.length,sha256:library.sha256}),3000,'voice BEGIN');
    if(!begin.ok)throw new DeployError('VOICE_STORAGE','Voice staging failed. Existing files are retained.');
    try { if(!begin.already){
      let offset=begin.resumeOffset??0;
      if(!Number.isInteger(offset)||offset<0||offset>library.bytes.length)throw new DeployError('VOICE_ACK','Invalid voice resume offset.');
      while(offset<library.bytes.length){
        opts.signal?.throwIfAborted();
        const end=Math.min(offset+768,library.bytes.length);
        await this.send(MSG.DATA,dataPayload(offset,library.bytes.subarray(offset,end)));
        const ack=await this.next([MSG.ACK],3000);
        if(!ack)throw new DeployError('TIMEOUT','Voice transfer interrupted. Retry to resume.');
        if(ack.type===MSG.ERROR)this.fail(ack);
        if(ack.payload.length!==4||readU32(ack.payload)!==end)throw new DeployError('VOICE_ACK','Invalid voice acknowledgement.');
        offset=end;
        opts.onProgress?.({stage:'send',sent:offset,total:library.bytes.length,message:'Installing selected voice library…'});
      }
      const verified=await this.expectJson<{ok:boolean}>(MSG.END,MSG.VERIFY,undefined,30000,'voice verification',0);
      if(!verified.ok)throw new DeployError('VOICE_VERIFY','The device rejected the voice library.');
      const commit=await this.expectJson<{ok:boolean;sha256:string;bytes:number}>(MSG.COMMIT,MSG.COMMIT_ACK,undefined,10000,'voice commit',0);
      if(!commit.ok||commit.sha256!==library.sha256||commit.bytes!==library.bytes.length)
        throw new DeployError('VOICE_COMMIT','Voice installation was not confirmed. Retry checks the installed hash.');
    }
    this.info=await this.expectJson<DeviceInfo>(MSG.HELLO,MSG.HELLO_ACK,jsonBytes({proto:1,host:'malvin-studio'}),3000,'storage refresh');
    }catch(error){
      if(opts.signal?.aborted){
        try{await this.send(MSG.ABORT);await this.next([MSG.ABORT_ACK],1000);}catch{/* Session loss retains an uncommitted partial file only. */}
      }
      throw error;
    }
  }
  async removeVoice(reference:import('../../voice-scripts/sharedVoice').VoiceReference){
    const {validVoiceReference}=await import('../../voice-scripts/sharedVoice');
    if(!validVoiceReference(reference)||!this.info.audio.codecs?.includes('shared_voice_v1'))
      throw new DeployError('VOICE_PROTOCOL','Independent voice management is unavailable.');
    this.t.requireTarget?.(reference.sha256,reference.bytes);
    const result=await this.expectJson<{ok:boolean}>(MSG.BEGIN,MSG.BEGIN_ACK,
      jsonBytes({kind:'voice-remove',size:reference.bytes,sha256:reference.sha256}),10000,'voice removal',0);
    if(!result.ok)throw new DeployError('VOICE_IN_USE','Voice removal refused. Active and recoverable installations retain their voice resources.');
  }
}

