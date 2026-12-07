# Behavioral state and personality v1

2026-12-06. Portable SDK 0.7.0. Source: `src/studio/behavior/{types,engine}.ts`; machine-readable descriptor: `docs/schemas/alex-adaptive-behavior-v1.json`. This host contract is not a new provisioning/BLE message.

## Stable configuration versus temporary state

| Component | Ownership and bounds | Persistence |
|---|---|---|
| Personality | Owner configuration: warmth, humor, formality, directness, enthusiasm, playfulness, sarcasmTolerance, proactivity; finite [0,1] | Existing identity/configuration; copied into engine; never learned over implicitly |
| Behavior settings | enabled, cyclesEnabled, cycleShiftMinutes ±720, banter, 1–12 contiguous day phases | Trusted host configuration; Studio controls are session preview only |
| Temporary state | energy, patience, focus, seriousness, excitement, concern, surprise, confusion, engagement; [0,1] | RAM only, maximum five-minute inactivity lifetime; reset on namespace/role/mode/epoch changes |
| Confirmed preferences | Closed owner-confirmed role-scoped AMI semantic values, revisioned | AMI retention, maximum 30 days for writes from AAI |
| Observations | Catalog code/outcome/local minute, host-observed provenance, inferred | AMI episodic, maximum 14 days; existing storage/receipt quotas apply |
| Derived patterns | Evidence IDs, confidence ≤0.85, three-day decay, no authorization | Fresh computation; short-lived, owner-bound snapshot; never a competing memory store |

The optional AMI host guard is checked inside the atomic transaction, so adaptation disablement/consent changes during authorization cannot leave a hidden committed record. AMI recording defaults remain off. Memory begins only after the established transfer, authorized phone, configuration validation and initialization gates. Studio preview cannot manufacture these gates.

## Transition rules

Ordinary numeric changes are clipped to ±0.25 per turn, then [0,1]. Context reset restores the baseline. Safety is an explicit exception: serious/urgent output, full focus/patience and no distracting nonverbal/slow style. Disabled simulation restores neutral communication (safety remains available). Mood never alters inference precision, task priority guarantees, network authority or hardware deadlines.

Default phase boundaries use trusted host local time: 00:00/05:00/08:00/12:00/17:00/21:00/24:00. Time styles are disabled by default; the host supplies a validated UTC offset. Native DST/travel changes should rotate/rebuild the context. Confirmed early/late routine preference adjusts the phase shift by −/+120 minutes. Phase changes are simulated style, not evidence that Ale-X sleeps or is tired.

Failures and recognition failures produce supportive concern, corrections serious focus, interruptions patient turn yielding, greetings friendly style, long conversations calm recap cues and unusual questions bounded surprise without judgment. Success expression requires acknowledged completion. Hurry can acknowledge ongoing work only while a trusted active task still exists. Repetition needs acknowledged reception, at least three repeats and owner-enabled banter/humor/sarcasm to select playful wording; failed commands never justify blame.

## Adaptive policy

The observation window is ten relevant AMI records, not all history. Success count and distinct UTC dates produce a capped heuristic confidence, multiplied by a three-day age half-life. Pattern time uses a circular local-minute mean. At least three dates, confidence ≥0.6 and proximity within an hour are required for suggestions. Quiet hours, owner feedback, suggestion enablement and six-hour per-session emission cooldown further restrict suggestions. Correlation is temporal, not causation. There is no sensitive trait, health diagnosis or emotional profiling classifier.

Confirmed preference values are closed: casual/balanced/formal; off/gentle humor; off/mild sarcasm; early/regular/late timing; concise/balanced/detailed role communication; suggest_less/suggest_normally feedback. Arbitrary JSON, instructions, conflicting or inferred preference content does not become authority. Some values are handoff hints for future richer host wording; broad free-text semantic preference interpretation is not implemented.

AAI snapshots carry owner, assistant, epoch, role, mode, AMI context stamp and ≤60-second expiry. ABE requires the same live stamp. Correction/deletion/expiry/permission changes invalidate existing prepared data. No snapshot is a durable authorization credential. Persistent routine promotion requires owner-origin AMI confirmation and creates only an inactive procedural plan, not a scheduled action.

## Decisions and expression

Every decision is `schemaVersion:1`, `simulated:true`, `emotionalExperienceClaimed:false`, `grantsPermissions:false`. It includes bounded state, expression, conversational tone, reason codes, SpeechStyle, warnings, optional future MVE metadata and live continuation task IDs (none in Basic).

Eleven categories: neutral, happy, excited, tired, playful, surprised, confused, concerned, impatient, serious and calm. Availability in metadata does not prove a synthesizer can render them. The selected voice profile bounds rate; pitch/energy remain null unless a future validated policy requests them. Laughter/sigh/yawn require an explicit request and selected-profile support, and are removed for disabled/safety contexts. No substitute voice is selected. Unsupported emotion falls back to neutral speech with warnings. Visual expression can remain conceptual while acoustic expression falls back.

## Immutable boundaries

Basic is deterministic with supported recorded expression selection only; no AAI persistence or ALR use. Advanced modes may use local adaptation and authorized AMI. 0.02 never calls remote AI. 0.3 retains the existing separate cloud eligibility/consent/Vin checks; no automatic cloud path is introduced for state updates. AMI remains owner data, AKE general knowledge, ALE computation, AWI authorized external evidence, ALR local wording, AIC the router and ToolRegistry the operation authority.

Facts, citations, quantities, uncertainty, core directives, identity and permissions cannot be rewritten by style. Current ALR behavior integration selects bounded social alternatives rather than rewriting factual results. No guilt, dependency, hostility, coercion or fabricated subjective emotional experience is an approved behavior. Resetting temporary behavior does not erase AMI; explicit AMI correction/deletion/erase is the separate owner-controlled operation.
