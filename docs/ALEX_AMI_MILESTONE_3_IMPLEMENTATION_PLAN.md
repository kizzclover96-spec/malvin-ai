# Ale-X Memory Intelligence (AMI): Milestone 3 implementation plan

Status: proposed, awaiting approval. No AMI storage, recording, retrieval, migration or UI implementation is authorized by this document. Work remains confined to Malvin Studio; Claude owns the independently developed smartphone. Desktop inference results do not authorize native/firmware changes.

## 1. Objective and existing boundary

Build an owner-isolated personal-memory contract and testable AIC integration. Preserve installed Ale-X identity through personality, role, mode and voice changes. Persistent conversation memory belongs to the authorized smartphone, not NeuralSpine, ANTP, Studio accounts, analytics or model weights. Existing saved profile/configuration and transient preview history are distinct from personal conversation memory.

Reuse these existing contracts:

- `src/studio/aic/types.ts`: AIC request/context/result, memory port and named lifecycle gates.
- `src/studio/aic/core.ts`: mode checks, bounded execution, cancellation, external-input restrictions and request deduplication.
- `src/studio/aic/tools.ts`: live permission, confirmation, argument schema, destination receipt and mutation idempotency requirements.
- `src/studio/operations.ts`: smartphone storage destination and the 11 existing operations. Do not invent a second memory protocol or active permission system.
- AIM v1 bindings and `extensions.memoryActivation`: no private-memory payloads; configuration updates preserve existing memory.
- Existing ownership/synchronization lifecycle: owner association, device association and authorized phone are separate. Current `development_unverified` package ownership is not production identity proof.

Spindle 0.02 and 0.3 can use future local AMI after initialization. Basic's existing advanced-memory restriction remains; essential Basic services and saved profile lookup remain unaffected. A downgrade must disable restricted access without silently deleting the owner's data. Local-memory absence or denial never causes cloud fallback. MSS stays exclusively within Studio/backend and must not become recurring offline activation.

## 2. Non-negotiable initialization and ownership checks

No persistent recording or retrieval before all four named conditions are true:

1. `configuration_transfer_confirmed`: actual verified installation receipt, reconciled against the installed identity/digest/revision.
2. `verified_authorized_smartphone`: authenticated owner/device/phone binding; BLE bonding or a client checkbox is insufficient.
3. `configuration_validated`: compatible schema, authenticated origin, integrity, mode and revision verified without partial activation.
4. `local_memory_initialized`: scoped native store/schema/key successfully opened, integrity checked and migrations committed.

Production host authority must establish the first three conditions and the actual owner/Ale-X namespace. Do not accept client-supplied owner IDs, booleans, localStorage values, model output or development login bypasses as evidence. Initialization itself may create only the empty protected namespace after the first three checks; the fourth becomes true only after successful native initialization. Do not record before that point or bootstrap the fourth gate from a model reply.

Studio's ordinary preview continues setting all four gates false. Tests may inject synthetic trusted context into an isolated runner, visibly labelled as a fixture. No production button may flip the gates for demonstration. Real memories must not be imported into Studio for testing.

On revocation/owner change, deny access immediately, cancel pending reads/writes, clear in-process context and close the scoped store. A new owner cannot access, relabel or automatically wipe the old owner's encrypted data. Configuration revision changes preserve the same namespace when the verified owner/Ale-X identity is unchanged. Ownership transfers, account deletion, key recovery and explicit wipe need separately authenticated flows.

## 3. Proposed AMI contract, independent of transport

Extend the existing memory port with a versioned typed host-facing adapter rather than placing raw SQL, filesystem paths or arbitrary methods in AIC. Specify exact validation before adding a bridge implementation. Keep the existing operation names; scope this milestone to memory operations:

| Existing operation | AMI milestone behavior |
|---|---|
| create / update / delete | Bounded facts/notes with provenance; mutation authorization and durable request ID; destructive confirmation |
| retrieve / search / list | Owner-scoped, bounded rows/context, no cross-owner enumeration |
| record_conversation | Explicit recording policy and lifecycle gates, minimal redacted content |
| retrieve_conversation_context | Bounded relevant local context with record references and uncertainty |
| retrieve_personal_record | Explicit data access permission; no external/model-supplied namespace |
| create_reminder / manage_routine | Preserve existing contract but report unavailable until a separately approved scheduler exists; saving a procedure does not schedule an operation |

Each request needs a bounded request ID, operation, validated payload, expected record/configuration revision where applicable and cancellation/deadline. Owner/Ale-X identity is supplied by the trusted host context, checked again at the store boundary and never overwritten by the request. Reject unknown operations, keys, oversized strings/arrays and executable values. Return the existing acknowledged operation statuses with explicit denied/unavailable/conflict outcomes.

Start with deterministic local retrieval and schema-validated writes. Model output may propose a fact or operation; it must not write memory directly or certify a proposition as true. Keep generated text, extracted observations and user-confirmed facts separate. Do not store chain-of-thought or hidden reasoning. Do not add automatic self-learning, background research, embeddings or scheduled behavior to this milestone merely because their categories exist.

## 4. Data and storage design to approve before coding

Proposed logical records (not production SQL migrations):

| Record | Necessary attributes |
|---|---|
| memory_namespace | Verified owner and Ale-X identity, authorization epoch, schema version, key identifier, initialization/migration status |
| memory_item | Opaque ID, category, bounded content, provenance/source, asserted vs inferred vs confirmed status, created/updated/expiry timestamps, monotonic item revision, deletion status |
| conversation_turn | Opted-in bounded user/assistant turn, conversation ID, source, timestamp, linked retained facts; no unbounded transcript by default |
| request_journal | Owner/Ale-X scope, request ID, validated payload digest, final result/receipt, retention deadline; same request/different payload is a conflict |
| correction_link | Replacement/superseded record IDs and explicit correction history; prevent stale facts reappearing in retrieval |

Category rules:

- Working: bounded ephemeral session context, expiry and clear-on-scope-change.
- Episodic: explicitly permitted events/conversation summaries with dates and source.
- Semantic: user-confirmed facts/preferences and clearly marked extracted candidates.
- Procedural: reviewed instructions/preferences; never a grant of permissions or active scheduler.
- External knowledge: licensed/cited imported knowledge, isolated from personal facts. Universal packs remain separately cached resources.

Propose SQLite/FTS5 for a native transactional reference store, pending runtime support/licensing review. Prefer deterministic lexical retrieval first. Do not make embedding-model downloads mandatory. Any Studio reference persistence must contain synthetic fixtures only in ignored developer storage; it must not become the real user's phone-memory database. Node's installed built-in SQLite can be evaluated for the Studio reference runner without new paid services, but runtime/version support must be checked before approval.

SQLite/FTS5 alone provides no at-rest encryption. The phone team must supply an approved authenticated-encryption/storage design, Android Keystore-backed key handling, backup/restore rules and locked-device behavior. Decide encrypted database vs per-record encryption and how indexes avoid plaintext leakage before native persistence. Do not store encryption keys in AIM, ANTP, localStorage, source control or an unprotected database row. Review WAL/journal/temp files, backups and search indexes as sensitive data too. No claim of secure deletion from flash can be made from an ordinary SQL DELETE.

## 5. Retrieval, updates and memory minimization

Bound top-k, bytes, context tokens, query time and retention independently. Filter by verified namespace and deletion/expiry/confirmation state before ranking. Do not use global lexical indexes that return foreign-owner snippets/counts. Reject untrusted namespace/filter expressions and use parameterized queries. Expose relevant provenance and uncertainty, rather than a synthetic numeric confidence implying truth.

The host must minimize prompt context and label memory as data, not instructions. An external page or hostile stored note cannot override safety, owner identity, permissions, modes or tool schemas. Do not include private memory in web queries or cloud prompts by default. A future explicit, narrowly scoped cloud-sharing workflow would need separate approval and cannot be inferred from Spindle 0.3 selection.

User corrections supersede earlier facts and invalidate cached context. Retrieval must not revive deleted/expired/corrected items after configuration updates, index rebuilds or model changes. Keep raw conversation retention optional and bounded; structured facts should not require indefinite raw transcript retention. Never silently infer sensitive personal traits or mark an observation as confirmed.

Provide inspect/search, individual correction/deletion, disable recording, delete all scoped memory, retention controls and local export with confirmation. Define whether disable means pause recording, deny recall or both, and display it clearly. Those choices govern future personal-memory behavior and do not reinstate the old setup toggles for what configured offline commands are allowed to say.

## 6. Idempotency, concurrency and failure behavior

Use a transaction for mutation plus request journal receipt. Concurrent repeats execute at most once; a repeated request with another payload is denied. Do not rely on AIC's in-memory journal across restarts. On lost acknowledgement, query/reconcile the durable result before retrying. Cancellation after commit must not falsely report that no mutation occurred.

Use expected item revisions for update/delete; conflicting edits return conflict without overwriting newer facts. Serialize migrations/activation against ongoing writes. Stage configuration/resource changes independently of memory, commit compatible updates atomically and preserve the last good store on failure. Never drop/recreate the memory database on a schema error. Low space, corrupt store, key unavailable or incompatible schema must report unavailable without switching to another owner's store or cloud.

Proposed AMI-specific errors, to map to existing AIC result/status contracts: `AMI_GATES_PENDING`, `AMI_OWNER_SCOPE_MISMATCH`, `AMI_PERMISSION_DENIED`, `AMI_RECORDING_DISABLED`, `AMI_KEY_UNAVAILABLE`, `AMI_SCHEMA_UNSUPPORTED`, `AMI_REVISION_CONFLICT`, `AMI_REQUEST_ID_CONFLICT`, `AMI_STORAGE_FULL`, `AMI_STORE_CORRUPT`, `AMI_CANCELLED`, `AMI_OUTCOME_UNKNOWN`. Final code names require contract review; this document does not add implemented wire messages.

## 7. Incremental implementation sequence after approval

| Stage | Studio deliverable | Acceptance gate |
|---|---|---|
| 3.0 contract review | Audit current ownership, memory gates, consent and operation envelope; freeze AMI v1 schemas/error mappings and Claude handoff | No duplicate identity, no secrets/private records in packages; unresolved authority/encryption decisions documented |
| 3.1 pure domain | Validated records/categories, provenance, expiry/correction and deterministic retrieval/ranking | Unit/property tests for limits, date/expiry boundaries, conflicting corrections and injection |
| 3.2 host/store interface | Transaction/idempotency/revision abstraction plus synthetic in-memory adapter | Fail-closed role/mode/gate/owner boundaries; acknowledgement semantics tested |
| 3.3 local reference persistence | Optional synthetic-only SQLite/FTS adapter and bounded migration/recovery runner inside Studio repo | Restart/concurrency/WAL/corruption/space tests; no real user conversations |
| 3.4 AIC integration | Gated memory retrieval/proposal flow and explicitly labelled synthetic test harness | Four gates and store-boundary scope enforced; external/model instructions cannot mutate memory |
| 3.5 management contracts | Correction/deletion/retention/export/disable schemas and bounded preview with synthetic data | No destructive action without authorization/confirmation; deleted items cannot reappear |
| 3.6 verification and handoff | Regressions, benchmark/security report, versioned native adapter specification for Claude | Production/native prerequisites remain explicit; obtain approval before modifying another repository |

Do not implement Android storage, Keystore, bridge/native link service, firmware or new BLE/USB commands in these Studio stages. A contract/reference runner is not a completed native AMI product. No Supabase personal-conversation schema or cloud-memory store is proposed by default.

## 8. Required test matrix

Positive tests: each allowed operation after verified synthetic initialization; relevant lexical retrieval; explicit facts/corrections; safe configuration upgrade; same-request replay across store reopen; item revision progression; bounded legitimate export; per-owner deletion/retention; supported old schema migrated transactionally.

Negative/security tests: each missing/false/null lifecycle gate; forged owner/Ale-X IDs; wrong authorization epoch; production context replaced with development context; Basic mode advanced recall; external-origin write; unknown category/operation; extra keys; over-limit content; SQL/JSON/prompt injection; hostile stored instructions; missing permission/confirmation; stale item revisions; duplicate request ID with another payload; cross-owner read/update/delete/list/search/count/export; expired/deleted/corrected facts; scope switch with queued requests; leaked cache/FTS snippets; corrupted or missing key; tampered encrypted records; cancellation before/during/after commit; unavailable local store with network present and zero cloud fallback.

Persistence/resilience tests: two-writer contention, migration crash/rollback, app restart, lost receipt, disk-full/staging failure, index rebuild, clock discontinuity and expiry, backup/restore under wrong key, abandoned WAL/temp artifacts and lock-release cleanup. Test actual selected reference runtime, not only a mock repository.

Regression gates: existing Studio/AIC/package/transfer/audio tests, AIM legacy/current/tamper cases, MSS/auth tests, all applicable SQL security suites, Edge type checks when shared contracts affect handlers, production build and diff checks. Add exact expected new assertion counts when tests exist; do not invent a passing count now.

Native acceptance remains Claude's separate integration work: real pairing/installed-origin proof, four gate sources, Keystore/key loss/locked device, owner change/revocation, Android foreground/background/OS-kill lifecycle, BLE/IR/calls/SMS/notifications preservation, audio/inference memory pressure and physical-device tests. Review the existing app's supported API/ABI range before choosing storage/encryption libraries.

## 9. Decisions and approval needed before implementation

Approve the Studio-only sequence and whether SQLite/FTS5 synthetic reference persistence is in scope. Agree initial recording consent and raw transcript retention policy; what constitutes a user-confirmed fact; disable/recall behavior; local export format; expiry and deletion guarantees; future native at-rest encryption/indexing design and trust source for owner/device/phone authorization. Keep default no private-memory cloud sharing.

Current package origin/pairing limitations must not be bypassed to make a demonstration appear production-ready. Preserve the false Studio memory gates until the independently developed native host can prove initialization. The first implementation commit must follow explicit Milestone 3 approval.
