# AAI / ABE smartphone handoff

2026-12-06. **Specification and portable Studio reference only. No smartphone or firmware code was changed.** SDK 0.7.0 exports the engines; this does not establish Android inference, hardware timing or deployed compatibility.

## Host responsibilities and installation

Construct the existing AIC with trusted live platform authority. Install AMI using the already approved owner/assistant namespace, encrypted native storage, configuration integrity and local initialization process. Memory recording must remain disabled until transfer confirmation, authorized phone pairing, configuration validation and local memory initialization are all true and the owner has consented. Website preview access, simulated pairing, saved preferences and MSS demonstrations do not satisfy these gates.

AAI receives that same AMI instance and a live `AdaptiveAuthority` (current AMI session plus owner adaptive settings). Supply a reviewed catalog of at most 32 command/activity/routine identifiers, each with existing-role relevance. Observe only platform-known outcomes of actual operations or owner-approved activity reporting. Do not equate proposed tools, ASR guesses, model narration, external documents or failed device acknowledgements with successful activity. Never accept a client-provided owner UID as runtime authority.

AAI writes only AMI records and uses the existing authorization/confirmation/revision path. The optional `execute(..., signal, hostGuard)` guard is synchronous, side-effect-free and must not read the store; native transactions must preserve its inside-transaction check and rollback semantics. Rotate the AMI authorization epoch on permissions/owner changes. AAI verifies its scope against AMI; mismatches fail closed. Learning disablement during an outstanding write is rejected before commit.

Existing AMI storage limits (up to 1,000 items, 1 MiB record JSON, 2,048 receipts under default maximums) remain authoritative. AAI does not create an unbounded analytics corpus or bypass receipt exhaustion. AMI observations expire logically after at most 14 days; preferences/plans after at most 30, or sooner under owner retention. Schedule existing AMI maintenance for physical scrubbing of expired content and follow its quota/receipt maintenance policy. Expiration excludes recall immediately; it is not proof that bytes were already erased from native storage/backups. Native encryption, backup deletion, crash recovery and lifecycle tests remain dependencies.

## Per-interaction sequence

1. Establish current owner, assistant, role, mode, authorization epoch and granted capabilities. AIC performs its normal routing; behavior is not a competing router.
2. Obtain a fresh AAI snapshot if the advanced-mode AMI gates and recall permission permit it. Do not reuse stale private snapshots. Each result includes binding, AMI stamp and short expiry; memory changes during retrieval reject the read.
3. Use AMI WorkingConversation for real active/completed task IDs, current conversational repetition and interruptions. Failed recognition/execution must remain distinguishable from acknowledged repeated requests. Rotate/clear working state on namespace/epoch changes, cancel and logout.
4. Evaluate ABE with trusted context events and an independent host safety signal. Stable personality is copied; temporary state cannot change identity, mode, provider, tools or computation budgets. Pass the live `memoryStamp()` callback when supplying adaptive snapshots so deletion/correction immediately revokes prepared preferences.
5. Render text/facts through the existing engine result. For approved social-only wording, optionally install `withBehaviorReasoning()` in AIC's local ALR port, or use `selectBehaviorWording()` for a trusted event. The model sees only bounded social alternatives and produces a choice, not arbitrary tools or substituted facts. For hurry, both live task context and authorization stamp must still match after generation.
6. Pass the decision's **resolved** SpeechStyle to the Milestone 6 controller/selected voice. No unsupported emotional acoustic behavior is implied. Continue to enforce the speech controller's ownership, consent, model/recording pins, cancellation, audio focus and selected-identity checks.

If memory is unavailable, do not fabricate a snapshot or set AMI gates true. Basic uses only deterministic style, bounded commands and existing selected recordings. Advanced modes can retain neutral/stable style without private adaptation; host UX should explain the missing resource. No cloud fallback is needed for routine behavior. Existing cloud user requests remain subject to AIC/backend consent and Cloud Vins.

## Controls and proposals

Expose owner controls for simulation enablement, optional time cycles, cycle shift, humor/sarcasm/banter, adaptive recording/recall, suggestions and quiet hours. Distinguish temporary preview/reset from AMI memory deletion. Provide inspect/correct/delete for confirmed preferences and their revisions. Keep inferred patterns visibly labelled with count, date window, confidence, expiration and evidence. These are heuristics, not sensitive personal/emotional diagnoses.

`snapshot()` inspects; `suggest()` applies a six-hour session delivery cooldown. A notification service must additionally persist delivery state, observe native quiet modes and authorization, and deduplicate across OS restarts. AAI does not implement a background scheduler. `confirmRoutine()` asks through AMI and stores an inactive procedural plan. Activation requires an independently authorized, confirmed scheduler/tool operation through AIC. No permissions follow from the plan.

Use the host's real local minute for observations and validated UTC offset for behavior. Handle DST, travel and clock changes explicitly. AAI distinct dates currently use UTC; do not describe them as exact local-calendar history. Confidence is capped 0.85 and decays; the ten-record visible window favors bounded initial implementation over broad statistical learning. Broader recognition, model-driven preference inference and autonomous actions are not installed capabilities.

## Speech, transport and MVE

No speech engine was selected by M7. Retain all open M6 gates: unified selected recording/dynamic identity, licensed redistribution, physical microphone/speaker, Bluetooth/earbuds, Android memory/thermal/background inference and expressive quality. The portable decision does not add model files to AIM/ANTP or expand the experimental audio transport into a deployed BLE protocol.

Visual output is v1 MVE/MAP/FBR data with `rendered:false` and `authorizesActuation:false`. There is no renderer, avatar, standard Bluetooth audio assumption or hardware actuator. Future MVE consumes only separately validated metadata; physical movement would still need its own compatible tool/capability authorization and cancellation. See `ALEX_ABE_MVE_EXPRESSION_INTERFACE.md`.

## Required native acceptance tests

Test real owner changes during AMI reads/writes, local-model wording and speech; revocation/confirmation races; expired/deleted preference invalidation; crash-safe transactions; encrypted storage/quotas/maintenance; lifecycle reset/OS kill; DST/clock rollback; durable suggestion cooldown; failed recognitions and uncertain tool acknowledgements; safety preemption; quiet-time audio; physical nonverbal/voice fallback and BLE disconnect cleanup. Benchmark actual Android devices under joint ALR/STT/TTS load. Desktop fixtures and Qwen JSON selections do not establish native quality or safety recognition.

No production MSS information, attestations or credentials may leave Studio in an Ale-X package. No migration, package format, USB/BLE wire operation or new phone endpoint is required to review the current portable reference. Those integrations remain separately authorized Milestone 8 or later work.
