import {
  compareSemver,
  verifyAbpPackage,
  type AbpBinding,
  type AbpPackage,
  type AbpTrustKey,
} from './abp-contract.ts';

export type AbpInstallState =
  | 'not_installed' | 'downloading' | 'validating' | 'staged' | 'installed'
  | 'update_available' | 'updating' | 'failed' | 'suspended' | 'revoked';

export interface AbpInstallStore {
  current(): Promise<{ bytes: Uint8Array; package: AbpPackage } | null>;
  stage(bytes: Uint8Array, pkg: AbpPackage): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
}

export class MemoryAbpInstallStore implements AbpInstallStore {
  private active: { bytes: Uint8Array; package: AbpPackage } | null = null;
  private staged: { bytes: Uint8Array; package: AbpPackage } | null = null;

  async current() {
    return this.active ? { bytes: this.active.bytes.slice(), package: structuredClone(this.active.package) } : null;
  }
  async stage(bytes: Uint8Array, pkg: AbpPackage) {
    this.staged = { bytes: bytes.slice(), package: structuredClone(pkg) };
  }
  async commit() {
    if (!this.staged) throw new Error('No staged ABP package is available.');
    this.active = this.staged;
    this.staged = null;
  }
  async rollback() {
    this.staged = null;
  }
}

export class AbpInstaller {
  private currentState: AbpInstallState = 'not_installed';
  private readonly store: AbpInstallStore;

  constructor(store: AbpInstallStore) {
    this.store = store;
  }

  state(): AbpInstallState {
    return this.currentState;
  }

  suspend() {
    if (this.currentState === 'revoked') return;
    this.currentState = 'suspended';
  }

  revoke() {
    this.currentState = 'revoked';
  }

  async install(
    bytes: Uint8Array,
    trustedKeys: readonly AbpTrustKey[],
    binding: AbpBinding,
    signal?: AbortSignal,
  ): Promise<AbpPackage> {
    if (this.currentState === 'revoked') throw new Error('Connection has been revoked.');
    if (this.currentState === 'suspended') throw new Error('Installation is suspended.');
    const previous = await this.store.current();
    if (previous) {
      this.currentState = 'update_available';
      this.currentState = 'updating';
    } else {
      this.currentState = 'downloading';
    }

    try {
      signal?.throwIfAborted();
      this.currentState = 'validating';
      const pkg = await verifyAbpPackage(bytes, trustedKeys, binding);
      signal?.throwIfAborted();
      if (previous && compareSemver(pkg.packageVersion, previous.package.packageVersion) < 0) {
        throw new Error('ABP package downgrade is not allowed.');
      }
      this.currentState = 'staged';
      await this.store.stage(bytes, pkg);
      signal?.throwIfAborted();
      await this.store.commit();
      this.currentState = 'installed';
      return pkg;
    } catch (error) {
      await this.store.rollback();
      this.currentState = previous ? 'installed' : 'failed';
      throw error;
    }
  }
}
