import { DEFAULT_MEMORY_POLICY, type AmiStore, type AmiTransaction, type MemoryItem, type MemoryPolicy, type Namespace, type Receipt } from './types.ts';
import { fail } from './validation.ts';
type State = { records: Map<string,MemoryItem>; receipts: Map<string,Receipt>; policy: MemoryPolicy; version: number; clock:number };
/** Isolated reference adapter. No browser persistence and no production ownership assertion. */
export class InMemoryAmiStore implements AmiStore {
  private readonly namespaces = new Map<string,State>();
  private busy = false;
  transaction<T>(scope: Namespace, body: (tx: AmiTransaction) => T): T {
    if (this.busy) return fail('AMI_STORE_BUSY');
    const key = JSON.stringify([scope.ownerId,scope.assistantId]);
    const state = structuredClone(this.namespaces.get(key) ?? {records:new Map(),receipts:new Map(),policy:DEFAULT_MEMORY_POLICY,version:0,clock:0});
    this.busy = true;
    try {
      const tx: AmiTransaction = {
        list:()=>structuredClone([...state.records.values()]),
        put:item=>{if(item.ownerId!==scope.ownerId||item.assistantId!==scope.assistantId) fail('AMI_OWNER_SCOPE_MISMATCH');state.records.set(item.id,structuredClone(item));state.version++;},
        receipt:requestId=>structuredClone(state.receipts.get(requestId)),
        saveReceipt:(requestId,receipt)=>{state.receipts.set(requestId,structuredClone(receipt));},receiptCount:()=>state.receipts.size,
        policy:()=>structuredClone(state.policy),setPolicy:policy=>{state.policy=structuredClone(policy);state.version++;},version:()=>state.version,
        observeTime:now=>{state.clock=Math.max(state.clock,now);return state.clock;},
      };
      const result = body(tx);
      if (result instanceof Promise) fail('AMI_ASYNC_TRANSACTION_UNSUPPORTED');
      this.namespaces.set(key,state);return structuredClone(result);
    } finally {this.busy=false;}
  }
}
