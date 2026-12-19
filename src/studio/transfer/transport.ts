export type TransportKind = 'serial' | 'ble' | 'simulated';

export interface Transport {
  readonly kind: TransportKind;
  readonly label: string;
  /** Bytes of package data per DATA frame. */
  readonly chunkSize: number;
  /** Max unacknowledged bytes in flight. */
  readonly windowBytes: number;
  /** Must be called from a user gesture for serial / BLE (shows the device picker). */
  open(): Promise<void>;
  /** Optional native package-specific approval in addition to the ordinary device checks. */
  requireTarget?(bodySha256:string,bytes:number):void;
  write(bytes: Uint8Array): Promise<void>;
  setReceiver(cb: (bytes: Uint8Array) => void): void;
  close(): Promise<void>;
}
