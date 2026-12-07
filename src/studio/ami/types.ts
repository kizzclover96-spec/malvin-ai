export const AMI_VERSION = 1 as const;
export const CATEGORIES = ['working', 'episodic', 'semantic', 'procedural', 'external_knowledge'] as const;
export type Category = typeof CATEGORIES[number];
export type Assertion = 'asserted' | 'inferred' | 'confirmed';
export interface Namespace { ownerId: string; assistantId: string }
/** Trusted native host context, never a request/body or stored configuration assertion. */
export interface AmiSession extends Namespace {
  authorizationEpoch: string; roleId: string; modeId: 'basic' | 'spindle_0_2' | 'spindle_0_3';
  permissions: readonly string[];
  origin: 'owner' | 'model' | 'external' | 'system';
  gates: { transferConfirmed: boolean; authorizedPhone: boolean; configurationValidated: boolean; localMemoryInitialized: boolean };
}
export interface MemoryItem extends Namespace {
  schemaVersion: 1; id: string; category: Category; topic: string; content: string;
  roleId: string | null; assertion: Assertion; confidence: number;
  provenance: { kind: AmiSession['origin']; reference: string };
  createdAt: number; updatedAt: number; expiresAt: number; revision: number;
  deleted: boolean; corrections: number;
}
export interface MemoryPolicy {
  schemaVersion: 1; recording: boolean; recall: boolean; conversationRecording: boolean;
  retentionDays: number; maxItems: number; maxBytes: number; maxReceipts: number;
}
export const DEFAULT_MEMORY_POLICY: MemoryPolicy = {
  schemaVersion: 1, recording: false, recall: true, conversationRecording: false,
  retentionDays: 30, maxItems: 1000, maxBytes: 1_048_576, maxReceipts: 2048,
};
export interface Receipt { fingerprint: string; result: MutationResult }
export interface MutationResult { id?: string; revision?: number; duplicate?: boolean; removed?: number; updated?: boolean }
export interface AmiTransaction {
  list(): MemoryItem[];
  put(item: MemoryItem): void;
  receipt(id: string): Receipt | undefined;
  saveReceipt(id: string, receipt: Receipt): void;
  receiptCount(): number;
  policy(): MemoryPolicy;
  setPolicy(policy: MemoryPolicy): void;
  version(): number;
  observeTime(now: number): number;
  indexCandidates?(query: string): string[];
}
/** Implementations must atomically roll back both records and receipt on any thrown error. */
export interface AmiStore {
  transaction<T>(scope: Namespace, body: (transaction: AmiTransaction) => T): T;
}
export interface AmiAuthority {
  current(): AmiSession;
  authorize(operation: string, permission: string, signal: AbortSignal): Promise<boolean>;
  confirm(operation: string, payload: unknown, signal: AbortSignal): Promise<boolean>;
}
export interface WritePayload {
  category: Category; topic: string; content: string; roleId: string | null;
  assertion: Assertion; confidence: number; reference: string; ttlDays: number;
}
type Base = { schemaVersion: 1; requestId: string };
export type AmiCommand = Base & (
  | { operation: 'create' | 'record_conversation'; item: WritePayload }
  | { operation: 'update'; id: string; expectedRevision: number; item: WritePayload }
  | { operation: 'delete'; id: string; expectedRevision: number }
  | { operation: 'retrieve' | 'retrieve_personal_record'; id: string }
  | { operation: 'search' | 'retrieve_conversation_context'; query: string; limit: number }
  | { operation: 'list' }
  // SDK-local management; these do not add ANTP/BLE operations.
  | { operation: 'settings'; policy: MemoryPolicy }
  | { operation: 'maintenance' | 'erase' | 'export' }
);
export interface MemoryHit { item: MemoryItem; relevance: number; conflict: boolean; instructionLike: boolean }
export interface LocalMemoryContext {
  schemaVersion: 1; trust: 'untrusted_local_data'; facts: { id: string; topic: string; content: string; confidence: number }[];
  conflictingTopics: string[]; excludedInstructionCount: number;
}
