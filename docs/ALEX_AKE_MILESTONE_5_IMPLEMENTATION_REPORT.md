# Milestone 5 — AKE and ALE implementation report

2026-12-06. Studio-side implementation, portable reference lifecycle and offline desktop evaluation. Milestone 4 remains accepted. No smartphone, firmware, backend migration, security policy, ANTP/AIM format, role-pack definition or Vin allowance was changed. Nothing was deployed. Milestone 6 has not started.

## Delivered behavior

AKE is a versioned offline knowledge module behind AIC's existing knowledge port. It installs independently pinned JSON resource packs, builds a bounded Unicode-aware lexical index and returns ranked, attributed records. Definitions, statements, constants and procedures have source/revision, review level, validity dates, limitations and licensing. Queries do not carry AMI, conversation history or credentials. Records are general knowledge, never owner memories.

The initial resource library is deliberately small: **six independently installable packs, 25 original records, 17,491 UTF-8 bytes**. The core covers dictionary/vocabulary, mathematics, physics, chemistry, biology, geography, history, technology/programming, business/economics, daily/practical activities, education, fitness and general wellness. Five separate role packs add one representative planning procedure each. This is coverage of the architecture/domains, not a comprehensive encyclopedia, dictionary or professional reference library. All source bodies and catalog pins are generated reproducibly from `scripts/generate-ake-resources.mjs`.

ALE provides 15 closed deterministic operations: arithmetic expressions, percentages/change, exact rational arithmetic, ratios, dimensional conversions, UTC date differences/addition, duration decomposition, linear equations, statistics, numeric comparisons, Boolean logic, dependency-aware task proposals and routine-duration calculations. A separate live-host sensor interface reports only authorized, current, valid measurements. It does not diagnose, estimate fitness/stamina, prescribe or invent missing readings.

The arithmetic parser uses bounded recursive descent, never `eval`, `Function`, generated code, shell execution or an imported formula program. The existing offline calculator delegates to the same parser while retaining its original normalization, 40-token/spoken-result bounds and legacy numeric range. Regression cases cover the prior large-intermediate cancellation and 19-parenthesis behavior. New ALE calculations use their stricter documented bounds.

## Integration and routing

The additive AISDK contract is **0.5.0**; AKE/ALE resource contracts are v1, runtime 1.0.0. Existing AIM and ANTP validators/versions are unchanged. `Task: logic`, optional structured `request.logic`, computation receipts and attributed `result.knowledge` are additive portable interfaces.

AIC retains supported device/legacy arithmetic priority. In the new installed knowledge path, owner questions use AMI only after all four existing lifecycle gates; missing initialization does not turn a personal question into a model guess. Recognized calculations route to ALE. Static factual/definition intents route to AKE. Current questions bypass static AKE and use AWI only through its existing authorization/cache/connectivity controls. ALR still serves explicit local reasoning and ordinary open-ended conversation. Unknown explicit offline knowledge remains unavailable rather than falling through to a hallucinated model answer. Ambiguous definitions and conflicting records require clarification/review.

Basic receives no new advanced knowledge/logic entitlement; its existing essential deterministic calculator still works. Spindle 0.02 retrieves offline knowledge and computes locally without Gemini, internet or paid inference. Spindle 0.3 cloud mode/consent/connectivity and backend reservation requirements remain intact; a failed local operation does not silently escalate. Local knowledge or calculations do not grant device-control permission or consume Cloud Vins. Existing accounting callbacks/weights were preserved.

The Studio Preview now registers the first-party seed AKE port and pure ALE port. It respects the configured language; English seeds do not masquerade as an installed German dictionary. Default English examples: `define fraction`, `what is speed of light`, `what is planning`, `convert 1 ft to m`, `what is 25% of 80?`, `solve 2*x+3=11`, and `days between 2024-02-28 and 2024-03-01`. Complex tasks use the typed API. This is a conservative recognizer, not unlimited natural-language mathematical understanding.

Optional Qwen selection receives only eligible knowledge IDs/text and emits `{"ids":["K1"]}`. It cannot author accepted factual prose, numbers, links, citations, policy or actions. Exact text/citations are compiled deterministically. Role selection boosts relevance/recommendations; active-role evidence limits the model's eligible choices when appropriate. Other role records remain inspectable and general capabilities remain accessible. The ordinary Studio seed path answers deterministically; the measured developer adapter demonstrates actual optional local synthesis separately.

## Resource lifecycle and safety

The trusted catalog is supplied independently by the host. A manifest cannot authorize its own download/install or prove its publisher. Install requires approval, a known pinned ID/version, compatible runtime/dependencies, bounded capacity, exact bytes/SHA-256 and closed record validation before atomic in-memory activation. Existing resources survive failed/truncated/corrupt/cancelled updates. Downgrades, broken dependencies, duplicate IDs and concurrent installs fail closed. Idempotent installed versions are reused. Indexes rebuild on resource generation changes; completed AKE results are not indefinitely retained in AIC's generic cache.

The reference implementation accepts only plain UTF-8 JSON, no archives, filesystem paths, remote URLs, executable scripts or model formulas. Size/chunk/record/index/hit limits and cancellation/deadlines are explicit. Known instruction-like content is rejected; this is defense in depth, not a complete semantic or multilingual safety classifier. A poisoned but independently approved publisher can still supply incorrect data. Catalog/content review and truthful source presentation remain necessary.

Conflicts are checked before the top-five cutoff, so ranking cannot hide a contradictory record. Expired/future records are excluded; an in-memory high-water clock prevents backwards-clock revival in the same instance. Null expiry is intentional for evergreen definitions, not proof that all factual topics remain current forever. Dictionary senses remain ambiguous rather than having the model silently choose a meaning.

Universal resources are separate from AMI, public AWI snapshots and the personalized package. Actual builder tests demonstrate that resource bodies, calculation history and private memory do not enter AIM/ANTP. Replacing/removing a knowledge pack does not reset identity or delete AMI. Native durable file activation, secure catalog delivery, disk-full/OS-kill recovery and Android performance are interfaces/dependencies, not implemented phone behavior.

## Measured validation

See `ALEX_MILESTONE_5_VALIDATION_REPORT.md` for final command results and actual-vs-fixture distinctions. The offline Qwen evidence file records **11/11 scenarios**, three accepted grounded selections plus one actual creative ALR generation, zero cloud/provider/external-network attempts. Calculations, missing knowledge and owner-memory retrieval did not require a model. Core/index install took approximately 10.54 ms; 1,000 deterministic lookups had median 0.0483 ms and p95 0.1289 ms on this desktop. These are small-sample desktop measurements, not Android claims.

## Files changed in this milestone

Earlier extensive uncommitted repository changes were preserved. This milestone's scope:

| Files | Purpose |
|---|---|
| `src/studio/ake/types.ts`, `validation.ts` | Versioned pack/record/result/authority/native contracts and closed validation. |
| `src/studio/ake/store.ts` | Trusted pinned resources, bounded streaming, atomic reference install/update and dependency/capacity management. |
| `src/studio/ake/engine.ts` | Indexing, ranking, role/language/date filtering, conflicts/ambiguity, citations and optional constrained selection. |
| `src/studio/ake/aic.ts`, `studio.ts` | Portable AIC adapters, text calculation recognizer and Studio seed registration. |
| `src/studio/ake/schema.ts`, `bundled.ts` | Host-contract source and generated pinned original seed/catalog. |
| `src/studio/ake/packs/*.json`, `LICENSE.txt` | Six independent original MIT seed resources and required notice. |
| `src/studio/ale/expression.ts`, `engine.ts` | Shared safe parser, deterministic operations, receipts and sensor interface. |
| `src/studio/aic/types.ts`, `core.ts`, `studio.ts` | Additive logic/knowledge receipts/ports, routing and ephemeral resource reads. |
| `src/studio/engine.ts` | Reuse shared arithmetic parser while preserving the legacy accepted surface. |
| `src/studio/aisdk/index.ts` | Portable exports and additive 0.5.0 contract version. |
| `scripts/generate-ake-resources.mjs`, `generate-ake-contract.mjs` | Reproducible resource pins and contract drift checks. |
| `scripts/ake-ale.test.mjs`, `evaluate-ake-local.mjs` | Deterministic/security/lifecycle tests and actual offline Qwen measurement. |
| `scripts/intelligence-provisioning.test.mjs` | Added resource exclusion and shared-parser legacy regressions; existing assertions retained. |
| `scripts/test-intelligence-preview.mjs` | Added actual browser AKE/ALE checks; retained ALR lifecycle checks using creative prompts. |
| `package.json`, `.gitignore` | Test commands/checks and ignored local evaluation logs; no dependencies added. |
| `docs/schemas/alex-ake-contract-v1.json`, `alex-ale-contract-v1.json` | Generated machine-readable host contracts. |
| `docs/benchmarks/milestone-5-ake-local-inference.json`, `milestone-5-license-provenance.json` | Actual inference/performance and verified existing license-artifact evidence. |
| Five requested Milestone 5/6 report/plan files | Implementation, native handoff, validation, licensing/sizes and plan-only next milestone. |

## Remaining boundaries

Content is English, small and mostly illustrative; only explicitly reference-checked records have that review label. No general medical/legal/financial advice corpus, multilingual translation, exhaustive symbolic algebra, general prose contradiction adjudication, browser-based universal pack manager, native downloader or physical sensor validation is claimed. Native code must supply live owner authorization, independently trusted catalogs, app-private persistent storage and current resource/permission epochs. No MSS information follows Ale-X outside Studio. Milestone 6 remains unstarted.
