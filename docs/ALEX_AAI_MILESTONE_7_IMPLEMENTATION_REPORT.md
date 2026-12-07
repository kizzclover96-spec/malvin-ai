# Milestone 7 — Ale-X Adaptive Intelligence

2026-12-06. Studio-side implementation and local reference validation delivered for review. No deployment, smartphone/firmware changes or Milestone 8 implementation.

## Architecture implemented

`src/studio/adaptive/engine.ts` implements `AleXAdaptiveIntelligence`. It receives an existing AMI instance, live host authority, owner settings, a bounded activity catalog and a clock. It has **no independent persistent database, model, network adapter, scheduler or tool executor**. SDK exports are additive, version 0.7.0. AMI/AIC and existing package/wire versions remain unchanged.

The host reports a catalog activity code, succeeded/failed/recognition_failed outcome and local minute. No transcript, camera/audio data, arbitrary instruction, sensitive characteristic or model-generated identity is accepted in this observation contract. Up to 32 host-reviewed activity definitions can distinguish commands, activities and routines and prioritize any of the five existing roles. This is recognition of structured observed activity, not a general sensor classifier or surveillance system.

Observations are AMI episodic, inferred records, recall-eligible for at most 14 days subject to the owner's shorter AMI retention and existing quotas. Physical scrubbing of expired content uses existing AMI maintenance; expiry alone is not proof of disk erasure. Each snapshot uses at most ten recent relevant observation records and ten hits per preference topic. The result explicitly identifies this window; counts are not lifetime usage statistics. Failed execution/recognition does not increase successful patterns. A pattern retains its AMI evidence IDs, successful count, distinct UTC dates, circular mean local minute, role relevance, expiration, heuristic confidence and `authorizesAutomation:false`.

Confidence is capped at 0.85 and decays with a three-day half-life from the latest supporting event. This is a conservative heuristic, not calibrated behavioral probability. Distinct UTC dates and host-provided local minutes have different purposes; travel/time-zone/DST interpretation remains a native host responsibility. Circular averaging handles activities around midnight. Temporal correlations require consecutive different activities within 30 minutes and explicitly assert `causal:false`.

## Preferences, routines and suggestions

Confirmed preferences use existing AMI semantic records and owner confirmation/revision rules. Closed values cover formality, humor, sarcasm, routine timing, role communication and suggestion feedback. Free-text instructions, inferred preferences, external knowledge, model-origin confirmations, conflicts and malformed records do not become behavior configuration. Preferences are role-scoped and expire under AMI retention, at most 30 days. Corrections use revision checks; deletion and erasure use AMI directly.

Suggestions require at least three observed dates, confidence 0.6, appropriate time proximity, enabled suggestions and quiet-hour/negative-feedback eligibility. A maximum of one candidate is returned. `suggest()` applies a six-hour session cooldown; `snapshot()` is inspection, not delivery. All suggestions explain their evidence and require owner confirmation. The cooldown is ephemeral and resets with owner/authorization scope; a future native notification scheduler needs its own durable delivery journal, authorization and quiet-time integration.

`confirmRoutine()` rereads the evidence and uses AMI's owner confirmation to save a procedural plan with **`scheduleActive:false`**. This does not create an automation, grant a capability or run a command. No action dispatcher is present. Task continuation reuses AMI WorkingConversation active task IDs through ABE; no duplicate task database was introduced.

## Ownership and revocation

AMI remains authoritative for transfer confirmation, authorized phone pairing, validated configuration, local memory initialization, recording consent, permissions, quotas, confirmation and owner/assistant/role boundaries. Studio preview sets none of those physical gates true. Basic cannot learn or access persistent adaptive memory. Spindle 0.02/0.3 use the same local adaptation; ordinary updates have no cloud inference path or Cloud Vin side effect.

AAI checks its live authority against AMI's owner/assistant/epoch/role/mode/origin binding. A snapshot carries that binding, an AMI revision stamp and a maximum 60-second handoff expiry. Memory mutation during multi-topic retrieval rejects the snapshot. ABE must compare the stamp against live AMI before applying it, so correction, deletion, recall revocation and expiry invalidate prepared context immediately.

An additive optional synchronous host guard was added to `AleXMemoryIntelligence.execute`. It is rechecked after asynchronous authorization/confirmation and **inside the existing atomic transaction**, including before return. It must not access the store. AAI uses it to reject a consent/settings change before an observation, preference or routine commits; a post-write UI check alone would be insufficient. Existing AMI commands, storage semantics, gates, confirmations and callers remain intact.

## Validation and measurements

The combined adaptive/behavior suite contains **38 passing groups**, included in **249/249 Studio tests**. Existing SQL assertions remain **165/165** with rollback, ten Edge entry points type-check, strict TypeScript passes and the production build passes. Details and actual run evidence are in `ALEX_MILESTONE_7_VALIDATION_REPORT.md` and `benchmarks/milestone-7-backend-checks.json`.

Actual desktop Qwen evaluation produced 27 passing scenarios, including routine recognition, preference correction, deletion, decay, role switching, owner isolation, safety and mode routing. Eight actual model generations selected valid bounded social alternatives; adaptation itself is deterministic and does not ask a model to infer personal facts. No cloud calls or external network attempts occurred in the evaluation process.

For five synthetic AMI observations: 100 snapshot samples had median **7.0082 ms**, p95 **15.1991 ms**, maximum **32.0980 ms**. Serialized AMI records measured **2,786 bytes**, snapshot **1,305 bytes**. These measurements use the in-memory reference store under concurrent validation load, not a native encrypted database, full quota corpus, Android benchmark or storage-overhead estimate.

## Changed implementation and remaining dependencies

New: `src/studio/adaptive/{types,engine}.ts`; shared behavior integration/contracts; `scripts/adaptive-behavior.test.mjs`, `evaluate-behavior-local.mjs`, contract generator, backend/type-check runners and benchmark evidence. Modified: AMI's optional host guard, SDK exports, Studio local reasoning/preview, package-exclusion regression, browser regression, npm test integration and ignored local evaluation directory. The companion ABE report lists the full file inventory.

No new dataset, dependency, paid API, migration, production secret, account or enabled MAV method was introduced. Synthetic records are isolated and transactional/ephemeral. No adaptive corpus, private preference records or temporary state enters AIM/ANTP; the real package builder exclusion test passes.

Native dependencies remain: genuine owner-bound AMI initialization/consent UI, reviewed catalog events from actual acknowledged tools, encrypted durable storage, local time changes, resource quotas/maintenance and notification scheduling. Current ten-event retrieval intentionally favors a small auditable reference; broad activity coverage or statistically calibrated long-term inference is not claimed. No acceptance of subjective behavioral quality or autonomous operations is inferred from deterministic test success.
