import type { Transport } from './transport';

// Espressif native USB, Silicon Labs CP210x and WCH CH340 bridges.
const FILTERS = [{ usbVendorId: 0x303a }, { usbVendorId: 0x10c4 }, { usbVendorId: 0x1a86 }];

export const serialSupported = (): boolean => typeof navigator !== 'undefined' && !!navigator.serial;

export class SerialTransport implements Transport {
  readonly kind = 'serial' as const;
  readonly label = 'USB cable';
  readonly chunkSize = 480;
  readonly windowBytes = 4096;

  private port: SerialPortLike | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private receiver: (b: Uint8Array) => void = () => {};
  private closing = false;

  constructor(private baudRate = 921600) {}

  setReceiver(cb: (b: Uint8Array) => void) {
    this.receiver = cb;
  }

  async open() {
    if (!navigator.serial) throw new Error('Web Serial is not available. Use Chrome or Edge on a computer.');
    this.port = await navigator.serial.requestPort({ filters: FILTERS });
    // Opening the port can reset an ESP32 (DTR/RTS); the session retries HELLO to cover that.
    await this.port.open({ baudRate: this.baudRate, bufferSize: 16384 });
    if (!this.port.readable || !this.port.writable) throw new Error('The serial port is not readable/writable.');
    this.writer = this.port.writable.getWriter();
    this.reader = this.port.readable.getReader();
    this.closing = false;
    void this.pump();
  }

  private async pump() {
    const reader = this.reader;
    if (!reader) return;
    try {
      while (!this.closing) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value && value.length) this.receiver(value);
      }
    } catch {
      // port closed or unplugged
    }
  }

  async write(bytes: Uint8Array) {
    if (!this.writer) throw new Error('Serial port is not open.');
    await this.writer.write(bytes);
  }

  async close() {
    this.closing = true;
    try { await this.reader?.cancel(); } catch { /* already closed */ }
    try { this.reader?.releaseLock(); } catch { /* already released */ }
    try { this.writer?.releaseLock(); } catch { /* already released */ }
    try { await this.port?.close(); } catch { /* already closed */ }
    this.reader = null;
    this.writer = null;
    this.port = null;
  }
}
