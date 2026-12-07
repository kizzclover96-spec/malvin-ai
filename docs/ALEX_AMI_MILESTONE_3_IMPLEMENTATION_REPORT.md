# AMI Milestone 3 implementation report

2026-12-06. Implemented the authorized Studio-side portable AMI milestone. No production deployment, smartphone/Android/firmware change, package/transport change or Milestone 4 implementation occurred. The original implementation plan is the baseline; this report records its approved execution and current limits.

## Functional implementation

An additive AISDK barrel exports the existing AIC plus AMI contracts without moving validated code. AMI has versioned closed requests, bounded memory records, native-provider interface requirements, deterministic retrieval/ranking/context construction, confidence/provenance/assertions, duplicate detection/consolidation, corrections, expiry, deletion, management and working conversation signals.

Working memory is transient only. Episodic, semantic, procedural and external-knowledge records use the portable service/store interface. Semantic confirmed owner facts can contribute to local reasoning; inferred or asserted records remain inspectable but are not silently promoted into confirmed context. Procedural/external records are data, excluded from automatic owner-memory reasoning. No embeddings, LLM consolidation, autonomous scheduler or evolving model weights were introduced.

The host resolves live owner/Ale-X identity, origin, role, mode, permissions, authorization epoch and four initialization gates. Incoming JSON cannot supply authoritative ownership. Every operation requires live authority; confirmed writes, deletion/export/erase/settings require relevant owner confirmation. Model-origin information cannot become an asserted/confirmed owner fact or overwrite owner-supplied records. External-origin access is denied. Basic remains excluded from advanced AMI; Spindle 0.02 never escalates to remote inference. Guarded AMI conversations also block explicit/fallback cloud calls in Spindle 0.3, because their history may contain recalled information; ordinary unguarded 0.3 sessions preserve existing cloud behavior.

Records are isolated by owner and Ale-X identity, separately scoped by role for retrieval. Current-role preferences override their global topic in reasoning without erasing the global record. Conflicts are explicit; no automatic truth choice or confidence promotion. Corrections use expected revision and replace old content; deletions scrub content/topic/reference and remove FTS text while retaining minimal tombstones. Receipts commit with mutations for restart-safe idempotency; storage/journal bounds fail closed. Expiration uses a namespace time watermark, including across restart/clock reversal after an authorized time observation.

Normal Studio preview still sets all memory gates false and registers no personal-memory store. A separate developer evaluation runner uses only synthetic fixtures. The in-memory adapter is portable; the SQLite/FTS5 adapter is strictly an opted-in plaintext fixture implementation under ignored `.local/ami-eval/`. Studio is not a production private-conversation repository.

## AIC and local inference integration

`createAmiMemoryPort` exposes deterministic recall. `withAmiReasoning` adds bounded confirmed context only to a local reasoning query; private memory is not attached to cloud queries or generic history. Bounded temporary previous-topic state supports referential follow-ups. This wrapper handles memory-assisted requests; the ordinary general reasoning path remains unchanged.

A new optional trusted-host AIC context guard protects cached/pending private answers. It binds live scope/epoch/role/mode/permissions, memory version and expired-record state. Revocation denies even a repeated cached request; correction/deletion/expiry invalidates its old fingerprint; pending output from changed memory is discarded. Existing ordinary AIC sessions without the guard retain prior behavior.

The actual Qwen 1.5B evaluation exposed poor model handling of missing/conflicting owner facts. Consequently those cases now return deterministic uncertainty/clarification before model dispatch. A failed ambiguous follow-up also led to explicit previous-topic resolution in the local query. Six final cases used actual generation (including three repetitions of the same ambiguous follow-up), five used deterministic memory guards. Eleven final scenarios passed; this distinction is explicit in the validation report and raw evidence. The model still cannot be trusted to preserve every fact or resist every semantic injection, and its output never writes AMI or grants tool authority.

Stored instruction-like text is excluded from automatic context as defense in depth. Its heuristic is not a complete multilingual prompt-injection detector. Security depends on structural authority boundaries, not on model obedience: no retrieved text can change owner, gates, mode, permissions or execute a tool. Private-memory automatic cloud sharing remains absent even in Spindle 0.3.

## ABE preparation only

Temporary signals cover observed repetitions, task states, interruptions and previous topic. Confirmed preference topics cover formality, humor, sarcasm, time preferences/routines, role communication and correction feedback, with source record/revision metadata. These are compatibility payloads for a future Behavioral Engine; they perform no adaptation or emotional inference. Emotional experience is explicitly not claimed. Full ABE remains Milestone 7; expressive voice remains Milestone 6.

## Architectural and privacy choices

- No evolving memory enters AIM/ANTP; an additional real-builder regression verifies unknown private-memory/working-state fields are excluded. Existing AIM v1 declarations, binary format, selected voice packaging and legacy compatibility remain unchanged.
- Recording defaults off, raw conversation recording separately off, recall enabled only after gates and authority. Disabling recording preserves data; disabling recall denies access. These govern future personal memory, not configured offline command permissions.
- Deterministic lexical ranking and bounded FTS candidates avoid embedding/model dependencies. The reference SQLite query binds namespace and token expression; no raw SQL or FTS syntax is accepted from a request.
- Native phone encryption/key lifecycle is prepared as an interface/requirement only. The plaintext synthetic adapter cannot be presented as encrypted Android storage.
- The first reference schema is v1. Unknown existing databases/versions are refused, not dropped. A deployed-version migration, real key recovery, secure flash erasure and multi-process native revocation have not been implemented or tested here.
- Tombstones and durable receipts intentionally remain. Limits are 1,000 record slots, 1 MiB record bytes and 2,048 receipts; journal archival/tombstone compaction without replay/resurrection is a future native design requirement. Quotas are not claims about total on-disk database size.

## Files changed in this milestone

The repository already contained extensive uncommitted changes. This list is the Milestone 3 scope, not the entire Git diff.

| File | Purpose |
|---|---|
| src/studio/ami/types.ts | Versioned record/policy/authority/store/context/command interfaces and safe defaults. |
| src/studio/ami/validation.ts | Closed bounded runtime parsing, stored-data validation, errors, normalization and instruction-like context exclusion. |
| src/studio/ami/schema.ts | Machine-readable command schema source. |
| src/studio/ami/store.ts | Atomic isolated in-memory reference store. |
| src/studio/ami/memory.ts | Authority/gates, persistence operations, ranking, conflicts, revision/receipt/retention/quota enforcement and context. |
| src/studio/ami/working.ts | Temporary conversation state and future ABE preference payload. |
| src/studio/ami/aic.ts | Deterministic memory port and guarded local memory-assisted reasoning wrapper. |
| src/studio/ami/native.ts | Future native initialization/encryption/readiness/background lifecycle interfaces only. |
| src/studio/aisdk/index.ts | Additive portable export surface; no published SDK packaging or native implementation. |
| src/studio/aic/types.ts | Separate local-only memory context query typing. |
| src/studio/aic/core.ts | Optional private-context cache/pending-result invalidation. |
| src/studio/intelligence/desktop.ts | Label bounded local memory as untrusted data separately from system instructions. |
| scripts/lib/ami-sqlite.mjs | Synthetic-only SQLite/FTS5 transactional reference with namespace filters, atomic receipts and durable time watermark. |
| scripts/ami.test.mjs | 53 focused AMI/domain/store/security/AIC tests, including both reference adapters. |
| scripts/intelligence-provisioning.test.mjs | Additional exclusion test for private AMI/working data in actual ANTP generation. |
| scripts/generate-ami-contract.mjs | Generate/check the command schema artifact. |
| scripts/evaluate-ami-local.mjs | Actual offline local-model evaluation against synthetic persisted memory; runtime and fixture cleanup. |
| docs/schemas/alex-ami-command-v1.schema.json | Generated v1 SDK-local command schema. |
| docs/benchmarks/milestone-3-ami-local-inference.json | Measured synthetic-data evaluation evidence, distinguishing actual generations from deterministic guards. |
| package.json | Add test:ami; include AMI tests and schema drift check in Studio regressions. |
| .gitignore | Exclude local synthetic AMI databases/logs. |
| docs/ALEX_AMI_MILESTONE_3_IMPLEMENTATION_REPORT.md | This implementation report. |
| docs/ALEX_AMI_SMARTPHONE_INTEGRATION.md | Standalone native/AISDK handoff, schemas, authority/lifecycle/storage/memory/ABE contracts. |
| docs/ALEX_MILESTONE_3_VALIDATION_REPORT.md | Actual tests, measured results, commands and unverified properties. |
| docs/ALEX_AWI_MILESTONE_4_IMPLEMENTATION_PLAN.md | Proposed AWI plan only, awaiting approval. |

## Licensing and remaining dependencies

No new package dependency was installed. The reference uses the already installed Node 24.19.0 node:sqlite runtime (SQLite 3.53.3/FTS5 observed locally). [SQLite's public-domain terms](https://www.sqlite.org/copyright.html) apply to the SQLite deliverable; [Node's SQLite API](https://nodejs.org/docs/latest-v24.x/api/sqlite.html) and Node/dependency notices must be reviewed for the exact distributed runtime. This does not select or license an Android encryption/database library. No independent public license for AISDK distribution was invented; new code remains under the repository's existing project terms.

Actual inference reused the previously verified Qwen 1.5B GGUF and llama.cpp runtime. Their Apache-2.0/MIT and bundled OpenMP license evidence is in the Milestone 2 closure/provenance files; no model was added to ANTP or a production app. Android performance, licensing/SBOM, secure native storage/key/index lifecycle and distribution approval remain separate.

Native blockers remain: genuine physical installation/owner/device/phone proof; authenticated origin and durable configuration synchronization; production encrypted owner-scoped database; trusted permission/revocation lifecycle; secure initialization/background scheduling, retention/backup/erase and real Android service preservation. The matching official AIM export handler is still undeployed. MSS remains exclusively in Studio/backend and is not a recurring activation requirement for installed offline Ale-X.

Milestone 3 ends here. Milestone 4 is documented, not implemented. No deployment, remote database operation or smartphone/firmware work was performed.
