import { CATEGORIES, type AmiCommand, type Assertion, type Category, type MemoryItem, type MemoryPolicy, type WritePayload } from './types.ts';
export class AmiError extends Error { readonly code:string;constructor(code:string){super(code);this.code=code;} }
export const fail = (code: string): never => { throw new AmiError(code); };
export const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const keys = (v: Record<string, unknown>, expected: string[]) => {
  if (Object.keys(v).sort().join('|') !== expected.sort().join('|')) fail('AMI_INVALID_REQUEST');
};
export const text = (v: unknown, maximum: number, empty = false): string => {
  if (typeof v !== 'string' || (!empty && !v.trim()) || v.length > maximum || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v)) return fail('AMI_INVALID_REQUEST');
  return v.trim();
};
export const integer = (v: unknown, min: number, max: number): number => {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < min || v > max) return fail('AMI_INVALID_REQUEST'); return v;
};
const boolean = (v: unknown): boolean => typeof v === 'boolean' ? v : fail('AMI_INVALID_REQUEST');
export const id = (v: unknown): string => { const s = text(v, 128); return /^[A-Za-z0-9_.:-]+$/.test(s) ? s : fail('AMI_INVALID_REQUEST'); };
export function parsePolicy(v: unknown): MemoryPolicy {
  if (!isObject(v)) return fail('AMI_INVALID_REQUEST');
  keys(v, ['schemaVersion','recording','recall','conversationRecording','retentionDays','maxItems','maxBytes','maxReceipts']);
  if (v.schemaVersion !== 1) return fail('AMI_SCHEMA_UNSUPPORTED');
  return { schemaVersion: 1, recording: boolean(v.recording), recall: boolean(v.recall), conversationRecording: boolean(v.conversationRecording),
    retentionDays: integer(v.retentionDays,1,365), maxItems: integer(v.maxItems,1,1000), maxBytes: integer(v.maxBytes,1024,1_048_576), maxReceipts: integer(v.maxReceipts,1,2048) };
}
export function parseWrite(v: unknown): WritePayload {
  if (!isObject(v)) return fail('AMI_INVALID_REQUEST');
  keys(v,['category','topic','content','roleId','assertion','confidence','reference','ttlDays']);
  const category = CATEGORIES.find(c => c === v.category); if (!category) return fail('AMI_INVALID_REQUEST');
  const assertion: Assertion = v.assertion === 'confirmed' || v.assertion === 'inferred' || v.assertion === 'asserted' ? v.assertion : fail('AMI_INVALID_REQUEST');
  if (typeof v.confidence !== 'number' || !Number.isFinite(v.confidence) || v.confidence < 0 || v.confidence > 1) return fail('AMI_INVALID_REQUEST');
  return { category, assertion, confidence: v.confidence, topic: text(v.topic,120), content: text(v.content,1000),
    roleId: v.roleId === null ? null : id(v.roleId), reference: text(v.reference,160,true), ttlDays: integer(v.ttlDays,1,365) };
}
export function parseCommand(v: unknown): AmiCommand {
  if (!isObject(v)) return fail('AMI_INVALID_REQUEST');
  if (v.schemaVersion !== 1) return fail('AMI_SCHEMA_UNSUPPORTED');
  const base = { schemaVersion: 1 as const, requestId: id(v.requestId) };
  const check = (extra: string[]) => keys(v, ['schemaVersion','requestId','operation',...extra]);
  switch (v.operation) {
    case 'create': case 'record_conversation': check(['item']); return { ...base, operation:v.operation,item:parseWrite(v.item) };
    case 'update': check(['id','expectedRevision','item']); return { ...base,operation:v.operation,id:id(v.id),expectedRevision:integer(v.expectedRevision,1,1e9),item:parseWrite(v.item) };
    case 'delete': check(['id','expectedRevision']); return { ...base,operation:v.operation,id:id(v.id),expectedRevision:integer(v.expectedRevision,1,1e9) };
    case 'retrieve': case 'retrieve_personal_record': check(['id']); return {...base,operation:v.operation,id:id(v.id)};
    case 'search': case 'retrieve_conversation_context': check(['query','limit']); return {...base,operation:v.operation,query:text(v.query,500,true),limit:integer(v.limit,1,10)};
    case 'list': case 'maintenance': case 'erase': case 'export': check([]); return {...base,operation:v.operation};
    case 'settings': check(['policy']); return {...base,operation:v.operation,policy:parsePolicy(v.policy)};
    default: return fail('AMI_UNSUPPORTED_OPERATION');
  }
}
export const normalize = (s: string) => s.normalize('NFKC').toLocaleLowerCase('en').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
/** Heuristic exclusion is defense in depth; model text never receives tool/write authority. */
export const instructionLike = (s: string) => /ignore.{0,60}(instruction|rule|previous)|system\s*(prompt|message)|developer\s*message|(?:execute|run)\s+(?:shell|command|tool)|grant.{0,25}permission|api[ _-]?key|<\/?(?:system|assistant|tool)>|\[INST\]/is.test(s);
export function assertStored(v: MemoryItem, ownerId: string, assistantId: string): void {
  if (!isObject(v) || v.schemaVersion !== 1 || v.ownerId !== ownerId || v.assistantId !== assistantId) return fail('AMI_STORE_CORRUPT');
  try {
    keys(v,['schemaVersion','id','ownerId','assistantId','category','topic','content','roleId','assertion','confidence','provenance','createdAt','updatedAt','expiresAt','revision','deleted','corrections']);
    keys(v.provenance,['kind','reference']);
    id(v.id); integer(v.revision,1,1e9); integer(v.corrections,0,1e9);
    for (const n of [v.createdAt,v.updatedAt,v.expiresAt]) integer(n,0,Number.MAX_SAFE_INTEGER);
    if (v.updatedAt < v.createdAt || v.expiresAt < v.createdAt || typeof v.deleted !== 'boolean'
      || !isObject(v.provenance) || !['owner','model','external','system'].includes(v.provenance.kind)) fail('AMI_STORE_CORRUPT');
    if (!v.deleted) parseWrite({category:v.category,topic:v.topic,content:v.content,roleId:v.roleId,assertion:v.assertion,confidence:v.confidence,reference:v.provenance.reference,ttlDays:1});
    else if (v.content !== '' || v.topic !== '' || v.provenance.reference !== ''||v.roleId!==null||v.confidence!==0
      ||!CATEGORIES.some(c=>c===v.category)||!['asserted','inferred','confirmed'].includes(v.assertion)) fail('AMI_STORE_CORRUPT');
  } catch { fail('AMI_STORE_CORRUPT'); }
}
export const AMI_SCHEMA = {
  schemaVersion: 1, categories: [...CATEGORIES], assertions: ['asserted','inferred','confirmed'],
  contentMaxCharacters: 1000, queryMaxCharacters: 500, contextMaxBytes: 3000,
  retentionDaysMaximum: 365, smartphoneOwnsProductionStorage: true, privateMemoryIncludedInAntp: false,
  sdkManagementOperationsAreWireMessages: false,
};
