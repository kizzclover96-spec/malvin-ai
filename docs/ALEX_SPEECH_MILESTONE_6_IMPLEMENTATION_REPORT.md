# Milestone 6 implementation report

2026-12-06. Studio portable speech architecture and developer evaluation are implemented. This is **not production voice approval or complete native speech integration**. AIC remains the authoritative router; prior milestones, MSS, role/mode/Vin boundaries and personalized package formats are preserved. No smartphone/firmware files or backend migrations were changed; nothing was deployed. Milestone 7 has not started.

## Working implementation

The portable SpeechController manages authorization, capture, offline recognition, AIC dispatch, exact reply construction, selected recordings/dynamic synthesis, playback, cancellation and cleanup. One shared coordinator provides half-duplex ownership. Live owner/mode/voice/permission changes invalidate work; cleanup uncertainty keeps audio locked and prevents false completion. Capture/output buffers are bounded and zeroed; raw transcripts are not retained in the controller. Wake/native audio/background/model lifecycle are interfaces, not asserted hardware features.

Basic uses a bounded command port plus selected recordings and cannot call generic STT/TTS. Extended modes require offline speech adapters; remote fallback is absent. Spindle 0.3 retains separate AIC/backend cloud intelligence requirements. Recognition never chooses a privileged task/tool; unacknowledged device actions are spoken as proposals. Silence/partial/uncertain/ambiguous recognition is rejected, with the limitations of a simple energy gate documented.

VoiceProfile v1 binds selected identity, languages, dynamic engine/model/speaker, independently pinned recordings, rights, pronunciation/style and consistency evidence. Eleven requested expressions and laughter/sigh/yawn are represented; unsupported emotion visibly falls back to neutral, unsupported controls/nonverbals fail. Future body cues remain data. No full ABE or cloning capability exists. Actual Piper emotion/Spine identity continuity remains unvalidated.

Developer `src/voices/*-Voice` discovery is preserved. Optional approved `speech-profile.json` companions are discovered only for complete matching recording packs. No complete pack or approved companion was manufactured. Universal models/profiles/raw audio are excluded by real ANTP builder tests. Voice selection and recorded-resource transfer continue unchanged.

Studio Preview now refuses unverified browser network recognition. It requires the explicit installed-local browser capability and never auto-downloads a language or falls back to a server recognizer. Basic's browser dictation is unavailable without its bounded adapter. Recorded playback is cancellable and shares audio ownership. Arbitrary OS voice fallback was removed because it contradicted AIM's existing no-substitution requirement. Without an installed matching dynamic adapter, text stays available and the UI explains speech is unavailable. The evaluated Python workers are **not automatically running application services**.

## Actual measured evaluation

Two STT engines and one TTS engine actually executed locally: Whisper.cpp tiny.en Q5_1, Vosk small English, and Piper 1.9.0 with a pinned from-scratch Hi-Fi voice. Eight short original synthetic utterances were synthesized; six clean and four stress STT cases were measured. An additional actual Vosk → AIC/ALE → Piper pipeline produced 12 with zero cloud calls. The output was a measured PCM sink, not a physical speaker. Detailed errors, latency/RTF/memory/storage/licensing are in the evaluation and validation reports.

The measurements do not choose a production winner. Noise/truncation errors, Ale-X pronunciation, silence hallucination, subjective naturalness, emotion, complete voice pairing, physical wake behavior, Android and BLE/audio-resource coexistence remain limitations. Kokoro/OpenVoice/F5 received primary-source review but no execution; their remaining stack/voice/licensing requirements are explicitly distinguished from external impossibility.

## Changed files

This repository already contained extensive earlier uncommitted changes. This milestone added/changed:

- `src/studio/speech/types.ts`, `validation.ts`, `controller.ts`, `aic.ts`, `transport.ts`, `browser.ts`, `schema.ts`: versioned portable interfaces, safety/lifecycle/state machine, closed profiles/styles/resources, exact command/math normalization, offline browser eligibility and experimental fragment reference.
- `src/studio/aisdk/index.ts`: additive 0.6.0 speech exports; AIM/native runtime format unchanged.
- `src/voice-scripts/speechProfiles.ts`: developer companion discovery and invalid/unapproved notices; `registry.ts`: explicit gender type, preserving behavior when brought into the strict graph.
- `src/studio/audio.ts`: optional sequence cancellation and bounded playback; `src/pages/assistant/panels/TestPanel.tsx`, `VoicePanel.tsx`: no silent voice/network substitution, coordinated cleanup and profile status.
- `src/voices/README.md`: developer companion/approval documentation.
- `scripts/speech.test.mjs`, `intelligence-provisioning.test.mjs`, `test-intelligence-preview.mjs`: lifecycle/security/mode/browser and real package-exclusion regressions.
- `src/studio/awi/engine.ts`, `scripts/awi.test.mjs`: fix an independently reproduced rate-spacing burst after delayed timer wakeups, retaining the original assertion and adding a stalled-event-loop regression.
- `scripts/prepare-speech-evaluation.mjs`, `speech-evaluation.py`, `evaluate-speech-local.mjs`, `evaluate-speech-aic.mjs`: explicit isolated, pinned, bounded desktop preparation/measurement, no application model downloads.
- `scripts/speech-evaluation-requirements.txt`: optional evaluation-only dependency/source hash lock generated from the successful installation report.
- `scripts/generate-speech-contract.mjs`, `docs/schemas/alex-speech-contract-v1.json`: generated host contract/drift check.
- `package.json`, `.gitignore`: test commands and ignored evaluation artifacts; **no production dependency added**.
- Three `docs/benchmarks/milestone-6-speech-*.json` evidence files, `milestone-6-awi-rate-regression.json` and the seven requested reports/next-milestone plan.

Optional evaluation dependencies live only in `.local/speech-eval/venv`. Initial strict checks exposed narrowing and the existing registry's literal-type inference; those were corrected without weakening checks. A test-fixture merge bug and a CDP fixture returning Window rather than serializable data were fixed; no authorization assertion was removed. Source review additionally guarded cleanup-time owner switching, pin replacement, silence and unacknowledged actions.

## Remaining implementation/acceptance gaps

No installed Vosk/Piper browser service, production voice pack/pair, custom wake detector, physical microphone/speaker/earbud validation, native ASR/TTS/model installer, active BLE audio protocol or measured Android/Qwen coexistence is delivered. Perceptual quality/identity and actual emotion need human/native evidence. Piper's GPL code and voice provenance need a separate distribution decision. Kokoro remains a candidate requiring execution/audit, not a validated fallback. These are explicit remaining dependencies; this report does not represent every requested production capability as complete.

Stop at Milestone 6. The Milestone 7 document is a proposal only.
