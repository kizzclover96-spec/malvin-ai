# Spindle 0.02 Milestone 1 implementation

The architecture audit was completed first in SPINDLE_002_ARCHITECTURE_AUDIT.md. Its gaps supported a reversible integration around the existing engine. This implementation stops at Milestone 1.

## Functional changes

AleXIntelligenceCore provides typed input channels, task-aware routing, mode checks, bounded execution, cancellation, uncertainty and request deduplication. Studio's real Preview & test form now uses it for text and browser voice transcripts. Existing phrase matching, profile/role replies, follow-ups, arithmetic, speech parts and action proposals remain in engine.ts. Returning a hardware proposal does not execute hardware.

Basic rejects advanced intelligence tasks. Spindle 0.02 cannot invoke the cloud port, including explicit escalation attempts. Spindle 0.3 uses the same deterministic/local path and invokes the existing secured cloud function only when requested/allowed, online and consented. The old chatConnected entry point also rejects Basic/0.02. Server-side MSS, mode and Vin checks still make the authoritative cloud decision. No Gemini request was made during this implementation.

ToolRegistry validates registered IDs, modes, capabilities and argument schemas, then asks a host authority for live permission and request-bound confirmation. It requires a matching success receipt and validated result. Timeouts/uncertain acknowledgements do not claim success or automatically reissue a mutation. External input cannot invoke personal/cloud/tool tasks. Provider text remains data; it cannot execute a proposed instruction.

There are no active hardware tools in the Studio adapter. A real native tool adapter must independently verify permissions and acknowledgements at the device/service boundary. Browser code does not become an authorization authority. The in-memory request journal is scoped to one core instance. Real mutating tools need durable destination-side idempotency/reconciliation across restarts before production use.

Completed read-only query cache entries may be evicted to keep local assistance usable. Pending work and mutation records are retained, with a bound on unresolved session work. Local Vin recording uses the existing owner namespace and a stable assistant/request event ID, avoiding duplicate accounting on replay. No Local Vin balance gates functionality and existing weights, benchmarks, cloud reservation and settlement are preserved.

Memory, knowledge, web and local-reasoning ports are interfaces. No corresponding engine/model/dataset is installed by this milestone. Missing resources report unavailable. The four named transfer/pairing/configuration/initialization gates protect memory dispatch, and Studio sets all of them false. Existing profile lookup is not activated personal conversation memory. Unknown Spindle 0.02 questions therefore still lack general reasoning until Milestone 2 and later resources exist.

## Files created

| File | Purpose |
|---|---|
| src/studio/aic/types.ts | Input sources/tasks, layer results, engine ports and tool/authority/acknowledgement contracts. |
| src/studio/aic/core.ts | Shared routing, mode/memory gates, cancellation/timeout and deduplication. |
| src/studio/aic/tools.ts | Validated structured operation dispatch and confirmation/receipt checks. |
| src/studio/aic/studio.ts | Reuses the actual deterministic engine, existing cloud handler and existing local usage recorder. |
| src/studio/cloudReply.ts | Runtime validation of existing cloud reply and usage metadata. |
| scripts/aic-core.test.mjs | Core/security/adapter unit tests with explicitly synthetic ports and tool authorities. |
| docs/SPINDLE_002_ARCHITECTURE_AUDIT.md | Baseline capability inventory, gaps, licensing, resource/storage estimates and milestone plan. |
| docs/SPINDLE_002_MILESTONE_1_REPORT.md | Implementation, results and remaining work. |

## Files modified

| File | Reason |
|---|---|
| src/pages/assistant/panels/TestPanel.tsx | Route the normal preview form and voice transcripts through AIC; retain speech and cloud usage display; cancel pending work on lifecycle changes. |
| src/studio/api.ts | Reject unsupported modes at the existing cloud API entry before network work. |
| src/studio/supabase.ts | Consume a validated cloud reply instead of the previous unchecked response assertion. No request/policy/credential changes. |
| src/studio/usage.ts | Type event IDs as strings so stable assistant/request IDs work alongside existing UUIDs. No Vin weight/allocation changes. |
| src/studio/selftest.ts | Add an actual engine/core offline arithmetic integration test, preserving the original 34 tests. |
| package.json | Include AIC tests in test:studio. No new dependencies. |

## Validation results

| Check | Actual result and boundary |
|---|---|
| Studio tests | Authentication and backend source contracts passed. 35 self-tests passed, including all 34 original engine/ANTP/provisioning simulations and the real offline AIC calculation. |
| AIC tests | 19 passed. Include zero cloud calls for 0.02, Basic restrictions, local preference in 0.3, explicit cloud gates, exact memory gates, external instruction isolation, argument/permission/confirmation checks, acknowledgement verification, cancellation, retry deduplication, bounded cache and cloud-response validation. Model, memory, web and hardware ports in these tests are fixtures. |
| Actual browser preview | Chromium submitted a calculation through the real TestPanel form and displayed 36. An unknown Spindle 0.02 question reported LOCAL_REASONING_NOT_INSTALLED through the same form. This did not test a real local LLM. |
| Focused strict TypeScript | Zero diagnostics across the changed AIC/preview/API modules and their type dependency graph using the locally available TypeScript compiler. This is not a full legacy-repository typecheck. |
| MSS regression | 66 source contracts, administrative migration checks and all 24 runtime unit tests passed. |
| Local PostgreSQL | 18 administrative, 83 MSS, 64 account-isolation and 13 CAPTCHA integration assertions passed, 178 total, with rollback. No remote database was accessed. |
| Production build | Passed with the existing role/voice validation. Five role packs validated. Zero complete developer voice packs exist, as before. |
| Whitespace | git diff --check passed. |

Final executed tests have zero failures. During implementation, focused typing exposed a stable-event-ID type mismatch and a pre-existing unchecked cloud-response assertion. Both were corrected and the focused check rerun cleanly.

No Android emulator, physical phone, BLE audio, local-model inference, model download, physical NeuralSpine execution, power/thermal benchmark or live Gemini integration was tested. Existing hardware/provisioning simulations are labelled as simulations.

## Preservation and remaining requirements

No ANTP schema/bytes, USB/BLE wire protocol, firmware, sibling phone source, native service, role/voice pack, MSS policy, migration, backend credentials or Vin allocation was changed. No deployment, hardware flash, paid service or model download was performed. Evolving private memories and security records are not added to packages or prompts.

The phone candidate used for the audit was Ale-X_app; Anthony contains a different UI over matching inspected storage/link-service sources. Select the canonical release repository before native integration. AIC currently runs in Studio's preview. Importing it into a phone/native background service and implementing real authority, lifecycle and resource adapters remain integration work.

Next is Milestone 2, subject to approval. Pin an eligible model and llama.cpp version, settle native hosting and ABI/API support, implement app-private verified/resumable pack installation, then benchmark latency, JSON rejection, language coverage, memory, battery and thermal behavior on the minimum supported device. Memory, research providers/cache, knowledge datasets, offline speech and adaptation remain their separate later milestones. No simulated adapter result establishes those capabilities.

Reproduce the existing checks from the repository root with npm run test:studio, npm run test:mss and npm run build. The local SQL suites remain runnable against malvin-db-final using the existing Docker/psql procedure.
