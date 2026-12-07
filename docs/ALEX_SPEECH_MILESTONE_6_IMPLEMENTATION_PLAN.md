# Milestone 6 — Speech Intelligence proposal

2026-12-06. **Plan only. Milestone 6 is not started and requires separate approval.** The current task ends at Milestone 5. No speech engine, model download, package/protocol revision, smartphone edit or firmware edit is authorized here.

## Objective and existing boundaries

Prepare portable speech input/output orchestration around AIC, preserving AMI ownership, AKE provenance, ALE numerical accuracy, AWI query approval, ALR local-only operation in 0.02 and separately authorized cloud in 0.3. Audit the existing Studio browser speech, developer-managed `src/voices/*-Voice` discovery, shared response manifest, selected pack transfer, offline intents/wake phrase and native handoff before coding. Reuse working features; do not introduce a competing assistant/router or user-uploaded voice library.

Separate speech recognition (audio to untrusted user text), intent/authorization, language generation and speech playback. Hearing audio never grants permissions. A recognized tool request must still pass existing live capability/permission/confirmation/acknowledgement gates. Spoken prompts, recordings or synthesized output must not bypass owner binding, MSS, privacy or account policy. Never speak a model's invented measurement or claim that a device action occurred without acknowledgement.

## Proposed approval and evaluation gates

1. Inventory actually available browser/native ASR/TTS and developer voice packs. Distinguish OS voices, prerecorded phrase playback, locally generated speech and cloud synthesis; offline support requires actual disconnected tests. No complete pack currently exists in Studio; keep that visible rather than inventing audio resources.
2. Select a narrow, licensed evaluation candidate only after examining commercial redistribution, exact model/runtime pins, languages/accents, voices, actual disk/RAM/CPU and coexistence with the already measured Qwen model. No paid dependency, voice cloning, biometric enrollment or huge download is assumed approved.
3. Define versioned portable audio/capture/recognition/synthesis/playback/cancellation contracts. Include sample rate/channels/format, bounded buffers, state machine, errors, unavailable states, voice/locale metadata and source/runtime identity. API credentials and evolving audio/transcripts do not enter AIM/ANTP.
4. Implement a Studio-only reference harness after approval: permission → capture → ASR result → AIC → authorized response → output selection → playback → resource release. Model initialization/timeout/cancellation and real microphone denial must be visible. No simulated inference may be presented as physical microphone or Android validation.
5. Integrate existing prerecorded response identifiers and the selected voice pack without mixing speakers or letting ordinary users assign recordings. Keep generated speech distinct from a prerecorded pack and respect verified firmware format/capacity requirements without changing firmware/protocols in Studio.
6. Validate and document independent native integration. A voice-triggered action remains subject to device authorization and suitable confirmation UX; a wake phrase is not proof of identity. New activation/transport requirements need explicit architectural review.

## Privacy and lifecycle

Microphone recording requires explicit user permission and clear active status. Default no persistent raw audio or conversation recording. AMI recording remains separately opt-in and gated after transfer/pairing/local initialization. Never send private audio/transcripts/history to web providers or cloud because internet happens to be available. Any optional remote speech service needs explicit mode/privacy/licensing approval and cannot become mandatory for 0.02.

Bound capture duration, buffers, concurrent sessions and synthesis output. Support push-to-talk, cancellation, interruption/barge-in, echo/self-trigger suppression, language mismatch, device changes and audio focus through interfaces; actual native behavior needs native tests. Release tracks, model/audio nodes, workers and queued playback on completion, failure, unmount and owner/mode change. No competing native foreground service should disrupt BLE, calls, IR, haptics, sensors or the existing speaker path.

Speech output must faithfully render deterministic quantities/units, uncertainty, citations/source availability and safety limitations. Don't read long provenance blindly; a future approved UX may provide a concise spoken response plus visible full citations, preserving access to the exact evidence. No automatic conversion of AKE/AWI content into confirmed AMI memory or device actions.

## Required tests and stop gate

Keep prerecorded/browser/local-model/mock distinctions explicit. Test real capture permission/denial and cleanup, malformed/oversized audio, ASR accuracy/error rates on a licensed small corpus, accent/language differences, numerical/unit recognition, wake/self-echo handling, one-session ownership, interruption/deadline, selected voice integrity/manifest, disconnected recognition/playback, 0.02 zero cloud, private-data egress denial, and authenticated action confirmation.

Rerun Studio/MSS/AIC/AMI/AWI/AKE/ALE/AIM and relevant SQL/Edge/build/strict typing checks. Measure local runtime resources and interaction latency under concurrent Qwen use rather than extrapolating isolated speech speed. Hardware/native microphone/speaker, Bluetooth earbuds, Android audio focus/OS-kill/thermal and standalone ESP playback remain separately authorized integration, not Studio proof.

Deliver a later implementation/validation report with actual measured offline speech evidence, license/SBOM, native interfaces and unresolved dependencies. Do not implement this plan until approval. Do not deploy, modify smartphone/firmware, change package/protocols or begin later milestones implicitly.
