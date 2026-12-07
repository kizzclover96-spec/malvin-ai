# Milestone 7 — Ale-X Behavioral Engine

2026-12-06. Portable Studio-side ABE implementation delivered. Behavior is simulated communication style, never a claim of emotions, biological fatigue, consciousness or relationship entitlement.

## Implemented behavior

`AleXBehavioralEngine` is a deterministic engine with live owner/assistant/epoch/mode/role/time-zone context. Stable personality is copied and never mutated. Eight [0,1] dimensions are supported: warmth, humor, formality, directness, enthusiasm, playfulness, sarcasm tolerance and proactivity. Existing calm/friendly/professional/playful/direct presets map additively to this contract. Sarcasm remains off by default. Some dimensions are configuration inputs for present/future style policy, not validated continuous perceptual controls; no claim is made that every numeric change produces a detectable voice difference.

Temporary state contains energy, patience, focus, seriousness, excitement, concern, surprise, confusion and engagement. Ordinary per-turn changes are limited to 0.25, bounded [0,1], and reset on context change, owner/role/epoch change, idle expiry (five minutes) or clock rollback. Reset/disable controls are explicit. Safety immediately sets serious/urgent communication, full focus and patience, without waiting for gradual transitions. It also removes nonverbal vocalizations and stylistic timing changes. None of these state values controls computation budget, permissions, inference accuracy or physical responsiveness.

Optional configurable cycles cover all 1,440 local minutes without gaps/overlaps. Defaults: midnight–05:00 low-energy/tired metadata; 05:00–08:00 soft/calm; 08:00–12:00 active/happy; 12:00–17:00 focused; 17:00–21:00 relaxed/calm; 21:00–midnight calm. Cycle behavior is off by default. Owner-selected shift and confirmed early/late routine preference can adjust the simulated schedule. Current periods are bounded stylistic phases, not a biological sleep model or learned physiological rhythm.

Context events distinguish greetings, repeats, interruptions, hurry requests, unusual questions, acknowledged success, failed execution, failed recognition, corrections, long conversations and context changes. Failures never blame the owner. Repetition alone does not produce impatience; optional gentle banter requires acknowledged reception plus repeated requests and explicit humor/sarcasm/banter eligibility. The implementation uses respectful variations instead of making the illustrative “Dude, chill” wording mandatory. A hurry acknowledgement of ongoing work requires a real active WorkingConversation task. If that task completes while local generation is pending, the stale acknowledgement is discarded.

Role priorities cover all five existing roles: companion conversational defaults, coach supportive engagement, academic/business focus and daily-life practicality. They do not change voice, identity, stable personality or general capabilities. Memory preferences are applied only from closed confirmed AMI data, with live owner/revision checks. Behavior never grants tools, changes intelligence mode, consumes cloud allowances or writes owner facts by itself.

## AIC, ALR, speech and Studio

`withBehaviorReasoning()` decorates the existing **local** reasoning port, not the AIC router. Narrow supported social requests (greeting/hurry) receive deterministic decisions and optional local ALR variation selection. `selectBehaviorWording()` also serves trusted host event workflows. Models can choose one of an allowlisted set of social phrases using a closed JSON choice; malformed output falls back deterministically. The direct wording helper reports whether a valid model choice was used; the Studio wrapper presents the resulting local answer without claiming neural authorship. Raw memories, task IDs and external content are not sent for wording selection. Ordinary factual/knowledge/math requests remain on their existing engines and are not rewritten. No generated action proposals are executed through ABE.

This is actual model generation of bounded selection metadata, **not unrestricted free-form personality generation**. The first implementation deliberately protects facts, citations, uncertainty and task acknowledgement. Expanding social variety needs a separately reviewed phrase set and subjective evaluation; naturalness is not established by selecting valid JSON.

ABE emits the existing Milestone 6 SpeechStyle: one of eleven expressions, bounded intensity/rate/pause, optional capability-gated nonverbal, and nullable pitch/energy. The selected validated voice profile controls availability. Unsupported emotion becomes neutral with an explicit warning; unsupported nonverbal is omitted. No engine-specific emotional synthesis, new voice substitution, cloning or complete prerecorded library was added. ABE can retain an intended visual expression while speech truthfully reports a neutral acoustic fallback.

The Studio Test panel now provides temporary expression, time-cycle, gentle-humor and mild-banter controls, event preview, explainable metadata and reset. Actual conversation results update temporary behavior without changing factual replies. Local reasoning remains optional and existing AIC priority is preserved. The preview does **not** create initialized native personal memory or persist learning. Outdated browser-voice explanatory text was corrected to describe the actual selected-recording/offline-engine restrictions.

Future MVE/MAP/FBR output is declarative v1 metadata only. No renderer, avatar, animation, actuation adapter or body permission was implemented. See the dedicated expression interface.

## Files changed for Milestone 7

New source:

- `src/studio/adaptive/types.ts`, `src/studio/adaptive/engine.ts`.
- `src/studio/behavior/types.ts`, `engine.ts`, `aic.ts`, `schema.ts`.

Modified source:

- `src/studio/ami/memory.ts`: optional synchronous transactional host-context guard.
- `src/studio/aisdk/index.ts`: additive 0.7.0 exports.
- `src/studio/aic/studio.ts`: optional local behavioral decorator, no router/authorization replacement.
- `src/pages/assistant/panels/TestPanel.tsx`: temporary controls, event feedback/reset and accurate speech availability wording.

Validation/tooling:

- New `scripts/adaptive-behavior.test.mjs`, `evaluate-behavior-local.mjs`, `generate-behavior-contract.mjs`, `check-behavior-types.mjs`, `check-milestone-7-backend.mjs`.
- Modified `scripts/intelligence-provisioning.test.mjs` (actual builder privacy exclusion) and `scripts/test-intelligence-preview.mjs` (real Chromium controls and failure diagnostics).
- `package.json`: behavior tests/full-suite contract check; no new dependencies. `.gitignore`: private local evaluation output.
- `docs/schemas/alex-adaptive-behavior-v1.json`, two benchmark JSON files and the seven requested reports/plans.

The repository already contained unrelated uncommitted changes from earlier work. They were preserved. No production SQL, SQL fixture, Edge handler, smartphone, firmware, USB/BLE wire format, AIM or ANTP definition was edited.

## Results and limitations

38 new deterministic groups pass within 249 Studio tests. Real Chromium passes 11 checks including preview/reset/disablement. Actual pinned Qwen generates eight valid local choice outputs across 27 passing evaluation scenarios, with zero cloud/network attempts. Median adaptive retrieval, storage, model timings and all broader checks are documented in the validation report.

Remaining: subjective conversational quality/humor appropriateness, genuine dynamic emotional synthesis, selected unified voice identity, physical mic/speaker/BLE/earbud behavior, native OS lifecycle, actual owner consent/memory initialization, calibrated long-term inference and safety signal generation by the host. ABE does not infer a trusted emergency from model sentiment; the existing AIC/core/host safety mechanisms remain authoritative. No production behavioral acceptance or future hardware functionality is claimed.
