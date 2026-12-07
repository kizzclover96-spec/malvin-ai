import { VOICE_RATE } from './package';
import type { VoiceClip } from './types';

export const MAX_CLIP_SECONDS = 12;

export class AudioImportError extends Error {}

interface Decoded {
  rate: number;
  channels: Float32Array[]; // one array per channel, -1..1
}

function parseWav(buf: ArrayBuffer): Decoded | null {
  const v = new DataView(buf);
  if (buf.byteLength < 44) return null;
  const tag = (o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;

  let fmt: { format: number; channels: number; rate: number; bits: number } | null = null;
  let dataOff = -1;
  let dataLen = 0;
  let off = 12;
  while (off + 8 <= buf.byteLength) {
    const id = tag(off);
    const size = v.getUint32(off + 4, true);
    const body = off + 8;
    if (id === 'fmt ') {
      let format = v.getUint16(body, true);
      if (format === 0xfffe && size >= 26) format = v.getUint16(body + 24, true); // extensible
      fmt = { format, channels: v.getUint16(body + 2, true), rate: v.getUint32(body + 4, true), bits: v.getUint16(body + 14, true) };
    } else if (id === 'data') {
      dataOff = body;
      dataLen = Math.min(size, buf.byteLength - body);
      break;
    }
    off = body + size + (size % 2);
  }
  if (!fmt || dataOff < 0) return null;
  if (fmt.format !== 1 && fmt.format !== 3) throw new AudioImportError('Only PCM or float WAV files are supported.');
  if (![8, 16, 24, 32].includes(fmt.bits)) throw new AudioImportError(`Unsupported WAV bit depth (${fmt.bits}).`);

  const bytes = fmt.bits / 8;
  const frames = Math.floor(dataLen / (bytes * fmt.channels));
  const channels = Array.from({ length: fmt.channels }, () => new Float32Array(frames));
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < fmt.channels; c++) {
      const p = dataOff + (i * fmt.channels + c) * bytes;
      let s: number;
      if (fmt.format === 3) s = fmt.bits === 32 ? v.getFloat32(p, true) : 0;
      else if (fmt.bits === 8) s = (v.getUint8(p) - 128) / 128;
      else if (fmt.bits === 16) s = v.getInt16(p, true) / 32768;
      else if (fmt.bits === 24) s = ((v.getUint8(p) | (v.getUint8(p + 1) << 8) | (v.getInt8(p + 2) << 16)) as number) / 8388608;
      else s = v.getInt32(p, true) / 2147483648;
      channels[c][i] = s;
    }
  }
  return { rate: fmt.rate, channels };
}

/** Mono mixdown + linear-interpolation resample + PCM16 encode. */
export function toPcm16Mono(d: Decoded, targetRate: number = VOICE_RATE): ArrayBuffer {
  const frames = d.channels[0].length;
  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (const ch of d.channels) sum += ch[i];
    mono[i] = sum / d.channels.length;
  }

  const ratio = d.rate / targetRate;
  const outLen = Math.max(1, Math.floor(frames / ratio));
  const out = new Int16Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(i0 + 1, frames - 1);
    const t = pos - i0;
    const s = mono[i0] * (1 - t) + mono[i1] * t;
    out[i] = Math.max(-32768, Math.min(32767, Math.round(s * 32767)));
  }
  return out.buffer;
}

/** WAV first (pure JS), otherwise the browser's decoder (mp3, ogg, m4a...). */
export async function importAudio(fileName: string, data: ArrayBuffer, id: string): Promise<VoiceClip> {
  let decoded = parseWav(data);

  if (!decoded) {
    const Ctx: typeof AudioContext | undefined =
      typeof AudioContext !== 'undefined'
        ? AudioContext
        : (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) throw new AudioImportError('This file type needs a browser. Use WAV, or open the studio in Chrome or Edge.');
    const ctx = new Ctx();
    try {
      const buf = await ctx.decodeAudioData(data.slice(0));
      decoded = {
        rate: buf.sampleRate,
        channels: Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c).slice()),
      };
    } catch {
      throw new AudioImportError(`Could not read “${fileName}” as audio.`);
    } finally {
      void ctx.close();
    }
  }

  if (decoded.channels[0].length === 0) throw new AudioImportError(`“${fileName}” is empty.`);
  if (decoded.channels[0].length / decoded.rate > MAX_CLIP_SECONDS) {
    throw new AudioImportError(`“${fileName}” is longer than ${MAX_CLIP_SECONDS} seconds. Voice clips should be single phrases.`);
  }

  const mp3 = fileName.toLowerCase().endsWith('.mp3') ? data.slice(0) : undefined;
  return { id, name: fileName, rate: VOICE_RATE, channels: 1, pcm: toPcm16Mono(decoded), mp3 };
}

export const clipSeconds = (c: VoiceClip): number => c.pcm.byteLength / 2 / c.rate;

export async function playClip(c: VoiceClip): Promise<void> {
  const Ctx = typeof AudioContext !== 'undefined' ? AudioContext : undefined;
  if (!Ctx) return;
  const ctx = new Ctx();
  const pcm = new Int16Array(c.pcm);
  const buf = ctx.createBuffer(1, pcm.length, c.rate);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 32768;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  await new Promise<void>((resolve) => {
    src.onended = () => resolve();
    src.start();
  });
  void ctx.close();
}

/** Plays several clips back to back (e.g. a composed reply). Missing clips are skipped. */
export async function playSequence(clips: VoiceClip[], speed = 1, signal?:AbortSignal): Promise<void> {
  const Ctx = typeof AudioContext !== 'undefined' ? AudioContext : undefined;
  if (!Ctx || clips.length === 0) return;
  if(!Number.isFinite(speed)||speed<.5||speed>2||clips.length>256)throw new AudioImportError('Playback limits exceeded.');
  signal?.throwIfAborted();
  const ctx = new Ctx();
  const sources:AudioBufferSourceNode[]=[];let abort=()=>{};
  try{
  let t = ctx.currentTime + 0.05;
  let last: AudioBufferSourceNode | null = null;
  for (const c of clips) {
    const pcm = new Int16Array(c.pcm);
    const buf = ctx.createBuffer(1, pcm.length, c.rate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 32768;
    const src = ctx.createBufferSource();
    sources.push(src);
    src.buffer = buf;
    src.playbackRate.value = speed;
    src.connect(ctx.destination);
    src.start(t);
    t += buf.duration / speed + 0.03;
    last = src;
  }
  await new Promise<void>((resolve,reject) => {
    if (!last) return resolve();
    last.onended = () => resolve();
    abort=()=>{for(const node of sources){try{node.stop();}catch{/* already ended */}}reject(new DOMException('Playback cancelled','AbortError'));};
    signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
  });
  }finally{signal?.removeEventListener('abort',abort);for(const node of sources){try{node.stop();}catch{/* already ended */}}await ctx.close();}
}
