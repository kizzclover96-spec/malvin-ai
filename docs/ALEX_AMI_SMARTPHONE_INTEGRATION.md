# AMI v1 smartphone integration contract

2026-12-06. Implemented: portable Studio-side AMI domain/service, isolated reference stores, AIC ports and synthetic evaluation. Contract-only: native phone initialization/encryption/background lifecycle. No smartphone, Android, firmware or transport implementation has been modified. Claude's phone application remains independent.

## Portable entry point and schema

`src/studio/aisdk/index.ts` is an additive AISDK contract barrel (version 0.3.0). It re-exports existing AIC plus AMI; no validated modules were moved. It imports no browser UI, Firebase, native database or desktop process code. `crypto.subtle`, `crypto.randomUUID`, AbortSignal, TextEncoder and structuredClone are required host primitives; native implementations may mirror the contract in their own language. This is not a published npm package or a production Android SDK build.

Sources: `ami/types.ts`, `validation.ts`, `schema.ts`, `memory.ts`, `aic.ts`, `working.ts`, `native.ts`. Machine-readable closed command schema: `docs/schemas/alex-ami-command-v1.schema.json`. Generate/check with `node scripts/generate-ami-contract.mjs [--check]`. Runtime validation also enforces authority, ownership, retention, role semantics and quotas that JSON Schema cannot establish. Schema version 1 only; unknown fields/versions/operations fail closed.

The host-facing `AleXMemoryIntelligence.execute(unknown, signal)` accepts commands such as:

```json
{
  "schemaVersion": 1,
  "requestId": "synthetic-request-001",
  "operation": "create",
  "item": {
    "category": "semantic",
    "topic": "preferred drink",
    "content": "My preferred drink is tea.",
    "roleId": null,
    "assertion": "confirmed",
    "confidence": 1,
    "reference": "explicit owner confirmation",
    "ttlDays": 30
  }
}
```

This JSON is data, not proof of confirmation or ownership. It contains no authoritative owner identifier. The injected host must independently authorize the operation and confirm the exact payload. Model/external origin cannot assign `confirmed` or `asserted` owner facts, or overwrite owner-supplied/confirmed records. A model's inferred suggestion stays inferred even at confidence 1. Confidence is a declared estimate, not proof of truth.

The SDK barrel version is distinct from AMI schema v1 and AIM's future native runtime minimum. A 0.3.0 source export does not assert that a released Android runtime satisfies AIM's 1.0.0 runtime requirement; negotiate and validate those contracts separately.

## Trusted host and four gates

Construct `AmiAuthority` in trusted native code. `current()` supplies the live verified owner/Ale-X namespace, authorization epoch, role, mode, permissions, source origin and named lifecycle gates. Do not copy these from an incoming request, AIM, localStorage, model output or a WebView checkbox. `authorize(operation, permission, signal)` resolves live operation-specific authority; `confirm(operation, payload, signal)` verifies request-bound explicit user approval when required. Re-evaluate authority before/after asynchronous checks and inside the store transaction.

The four gates are mandatory: confirmed physical configuration transfer; authenticated authorized phone pairing; validated personalized configuration; authorized local store initialization. Current development-unverified ANTP identity and SHA-256 alone do not prove any of these. Normal Studio preview still sets every gate false and registers no personal-memory store. Evaluation scripts deliberately use synthetic identities and true fixture flags; they establish no production attestations.

Initialization order on the phone:

1. Establish actual authenticated installation/owner/device/phone/configuration evidence using the future reviewed link/origin mechanism.
2. With the first three gates satisfied, call the native provider's authorized initialization. Open only the verified owner's namespace and verify schema, key, storage integrity and index readiness.
3. Set `localMemoryInitialized` only after successful native initialization. Do not use an already-true fourth flag as permission to initialize the database.
4. Create AIC with AMI ports and `contextGuard: () => memory.contextStamp()`. Guard stamps incorporate live namespace/epoch/role/mode/permissions, store revision and expired-record state.
5. On permission changes rotate the authorization epoch and update live permissions. On owner change/revocation suspend work, invalidate gates, clear temporary state and rebuild the AIC session. Close the store/key handle. Never expose the previous owner's records.

Cached and pending AIC responses are guarded: a revoked context is denied, changed context cannot replay an old private result under the same request ID, and a pending answer generated from superseded memory is discarded. Create a new request ID after a legitimate correction/revision change. Host authority remains essential; a dishonest `current()` callback is not secured by TypeScript types.

## Storage interface and categories

`AmiStore.transaction(scope, body)` must run a synchronous atomic transaction with a scoped `AmiTransaction`. Operations: bounded list, record write, receipt read/write/count, policy read/write, store revision, durable monotonic clock observation and optional index candidates. Roll back records, policy and mutation receipt together on any thrown error. Do not expose the raw store/database to untrusted callers or the generic JS/native bridge. The service validates record scope and structure at this boundary. Native code must protect the file/key too; namespace filtering is not disk encryption or database RLS.

The transaction clock watermark survives restart in the SQLite reference. A successful authorization records time observation separately, so a failed expired-record lookup cannot roll it back and revive records after a clock reversal. A host whose clock was already wrong before its first observation still needs trusted time/retention policy; this is not a secure time source.

| Category | Behavior |
|---|---|
| Working | `WorkingConversation` only: transient, bounded requests/tasks/interruptions/topic; five-minute inactivity expiry, scope/epoch change clearing. It cannot be written into persistent AMI. |
| Episodic | Permitted events; conversation recording additionally requires its explicit separate policy opt-in. |
| Semantic | Facts/preferences marked asserted, inferred or confirmed, with provenance and revision. |
| Procedural | Reviewed data/instructions for inspection, not executable routines or granted permissions. Excluded from automatic reasoning context. |
| External knowledge | Separate provenance; never automatically becomes a confirmed owner fact. Excluded from automatic owner-memory reasoning context. |

Persistent records contain schema version, owner/Ale-X scope, opaque ID, category/topic/content, optional role ID, assertion, confidence, origin/reference, created/updated/expiry timestamps, monotonic record revision, deletion status and correction count. Correction replaces content in place and increments revision; previous raw content is not retained by this prototype. Explicit native audit/history retention would need a separate privacy decision.

Topic normalization and deterministic lexical relevance operate within the owner/Ale-X scope. Expired/deleted/other-role records are excluded before result construction. A current-role preference overrides the same global topic in search/reasoning while the global record remains available for explicit inspection. Conflicting active records with the same category/topic/role and different content are returned as conflicts, not silently chosen as truth. Exact normalized duplicates with the same assertion do not create a second active record. Maintenance expires/scrubs stale content and consolidates equal-assertion/provenance-kind duplicates; it does not invent summaries or promote confidence/assertions.

The in-memory reference is isolated and nonpersistent. `scripts/lib/ami-sqlite.mjs` is a developer-only plaintext SQLite/FTS5 reference, restricted to explicitly opted-in `fixture-*.sqlite` files directly inside ignored `.local/ami-eval/`. It verifies schema/quick-check, uses parameterized scope filters, bounded FTS candidates and atomic receipts, and refuses unrelated/unsupported databases. It is not imported by the website and must not be used for real phone/private data. There is no native adapter implementation in this repository.

## Permissions, consent, retention and management

Existing operation names are reused: create/update, retrieve/search/list, delete, record_conversation, retrieve_conversation_context, retrieve_personal_record. Reminder/routine execution remains unavailable; storing a procedural item does not schedule anything.

SDK-local `settings`, `maintenance`, `erase` and `export` are not new BLE/USB/ANTP operations. They require a separately reviewed native management mapping before exposure. Settings, deletion, erase and export are owner-only and require confirmation. Confirmed writes require owner-origin confirmation. Maintenance is limited to owner/system origin with write authority. Every replay rechecks current authority/confirmation before returning its receipt.

Defaults: recording off; recall on after gates/authority; raw conversation recording off. Turning off recording preserves existing records and recall. Turning off recall denies reads; disabling both is supported through owner-confirmed settings. No old creation-time “what may the AI say” toggles are restored.

Maximums: 1,000 record slots, 1 MiB serialized record budget, 2,048 durable mutation receipts, 1,000 characters per content, 500 per retrieval query, ten search/list hits, 3,000 UTF-8 bytes of reasoning context and up to 365 retention days (default 30). Records may request a shorter TTL; policy caps it. The bounded owner-confirmed export returns all active roles in the current owner/Ale-X namespace. There is no unbounded list API or full management UI yet.

Receipts store payload SHA-256 and minimal mutation metadata, not transcript copies. Same request/payload replays its result; same request/different payload fails. Receipt capacity fails closed rather than evicting identities and duplicating mutations. Native archival/compaction of the finite journal needs an approved anti-replay policy. Deleted/expired content is scrubbed from records and FTS; minimal tombstone IDs/revisions remain and consume slots. Erase scrubs the current namespace, not another owner's data. Secure erasure from physical flash, backups and platform snapshots is not guaranteed by SQL DELETE or secure_delete.

Settings/retention lowering does not immediately rewrite every existing expiry; native maintenance/management should explicitly apply and confirm any shortened retention to existing data. The prototype enforces the configured cap on new/corrected writes. Storage/full/corrupt conditions must remain unavailable, never switch to cloud or another namespace.

## Local reasoning and prompt-injection boundaries

`createAmiMemoryPort` provides deterministic confirmed recall. `withAmiReasoning(memory, localPort, working?)` supplies confirmed nonconflicting facts to a local-only port, with bounded topical follow-up expansion. When an ambiguous referential question uses the previous topic, that resolved subject is also stated explicitly in the local query. It returns deterministic uncertainty for missing facts and requests clarification for conflicts; neither goes to a model for invented personal answers. This wrapper is for memory-assisted queries, not a replacement for the ordinary general-reasoning port.

The desktop adapter sends local data as an explicitly labelled untrusted user-data message, never a system instruction. Original user text and history remain separate. Known instruction-like strings are excluded from model context; all stored data remains inspectable through authorized memory operations. Heuristic detection cannot identify every malicious phrase in every language. Security therefore does not depend on a model obeying the delimiter: no output can change gates, permissions, mode, namespace or execute a tool/write memory. Native tool authorization and owner confirmation remain mandatory. Model answers are never automatically written back into AMI.

AMI context exists only on `LocalReasoningQuery.localMemory`; the cloud port has no such field and AIC constructs cloud requests independently. A missing/failed local memory-assisted answer never silently escalates. Because recalled data can already appear in conversation history, an AIC session with the private context guard rejects every cloud route (explicit and fallback), including in Spindle 0.3, with PRIVATE_CONTEXT_CLOUD_RESTRICTED. Ordinary unguarded 0.3 sessions retain existing cloud behavior. Private-memory data must not be copied into an unguarded session's history, web queries or cloud prompts by a host adapter. Spindle 0.02 rejects cloud independently; Spindle 0.3 selection is not private-memory-sharing consent. Do not register AMI as an unrestricted general provider.

## Future ABE compatibility

`WorkingConversation` captures observed repetition counts, active/completed task IDs, interruptions and previous topic with bounded temporary state. It does not infer emotions or perform tasks. `prepareAbeContext` selects confirmed, nonconflicting, non-instruction-like preferences from the topics communication.formality, communication.humor, communication.sarcasm, routine.time_preference, role.communication and feedback.correction. Source record/revision metadata remains inspectable; temporary signals and persistent preferences are distinct. It grants no permissions and explicitly claims no emotional experience.

No full Behavioral Engine, adaptive personality, emotional simulation, scheduled routine or expressive voice system is implemented. Full adaptation remains Milestone 7 and expressive voice integration Milestone 6.

## Native provider requirements, not implemented here

`ami/native.ts` defines NativeAmiInitialization, NativeAmiReadiness and NativeAmiProvider.initialize/suspend/close/maintenance. The phone team must supply authenticated owner authorization, schema migration, encrypted app-private storage, a protected key lifecycle, namespace isolation, bounded background budgets and cancellation, and truthfully report readiness. No flag in that interface independently proves encryption or ownership.

Select and review actual Android storage/encryption libraries in the phone repository. Cover Keystore/locked device/key loss, WAL/temp/FTS/index plaintext, backup policy, authenticated encryption/tamper detection, restore to wrong owner/device, crash-safe migration, low space, resource eviction and background work suspension. Reuse the native foreground link service; do not starve BLE/audio/IR/calls/SMS/notifications. Schema v1 is the first reference schema; no upgrade from a prior deployed AMI schema was tested. Never drop a real store to fix incompatibility.

No evolving memory or credentials enter AIM/ANTP. Existing AIM v1 only declares phone-private memory requirements and references the four-gate contract. No package, firmware or transport schema change is necessary for this Studio milestone. A new native communication mapping must be reviewed separately rather than inferred from SDK-local method names.

## Error and acceptance requirements

Implemented errors include AMI_INVALID_REQUEST, AMI_SCHEMA_UNSUPPORTED, AMI_UNSUPPORTED_OPERATION, AMI_GATES_PENDING, AMI_MODE_DENIED, AMI_PERMISSION_DENIED, AMI_CONFIRMATION_REQUIRED, AMI_UNTRUSTED_ORIGIN, AMI_OWNER_SCOPE_MISMATCH, AMI_ROLE_SCOPE_MISMATCH, AMI_RECORDING_DISABLED, AMI_RECALL_DISABLED, AMI_CONVERSATION_RECORDING_DISABLED, AMI_NOT_FOUND, AMI_REVISION_CONFLICT, AMI_REQUEST_ID_CONFLICT, AMI_STORAGE_FULL, AMI_JOURNAL_FULL, AMI_STORE_CORRUPT, AMI_CLOCK_INVALID and AMI_LOCAL_REASONING_UNAVAILABLE. AIC also returns CONTEXT_NOT_AUTHORIZED / CONTEXT_CHANGED / REQUEST_ID_CONFLICT for guarded response invalidation. Generic unexpected store/engine exceptions remain failures; native adapters must sanitize/map platform errors without logging private payloads. Encryption/key-unavailable errors remain native integration work.

Run the Studio test suite plus `npm run test:ami` and `node scripts/evaluate-ami-local.mjs` with existing verified local artifacts. Native acceptance must additionally test genuine physical transfer/pairing/origin sources, secure initialization, disk encryption/index leakage, multi-process permission revocation, actual background crash/restart/concurrency/key loss, owner change and Android permission/service preservation. Synthetic true gates, logical two-connection revision tests and desktop inference are not evidence of those physical/native properties.
