# Milestone 6 validation and remaining limitations

2026-12-06. Studio portable architecture and desktop evaluation. **Implementation/tests delivered; production voice identity and native speech acceptance remain unvalidated.** Do not interpret passing contract tests as a validated custom wake word, emotional voice, physical microphone, Android/Spine streaming or completed cross-device voice pair. Milestone 7 is unstarted.

## Executed regressions

| Check | Actual result |
|---|---|
| Full Studio suite | **210/210 Node groups**, zero failed/cancelled/skipped/todo: prior 176 + 32 speech + one speech-resource exclusion group + one additional AWI scheduler regression. |
| Existing engine/self-checks | **35/35**, including real ANTP framing, selected voices, transfer simulation and WAV conversion; active auth module graph **87 files**, Firebase/backend static checks passed. |
| Contract drift | AIM/resource/example, AMI, AWI, AKE/ALE catalog/contracts and new speech host contract match source. |
| MSS | **66** source-contract assertions, admin migration source checks and **24/24** executable unit/auth/handler/recognition tests passed. |
| PostgreSQL runtime | **18/18** admin, **83/83** hardening and **64/64** account-isolation assertions passed against existing local `malvin-db-final`, exact TAP plans and ROLLBACK verified. No migrations/fixtures/permissions were changed or applied. |
| Cloud boundary SQL | **86/86**, comprising the same 83 MSS plus three unique additional checks; no double counting. Saved 0.02 still cannot reserve cloud inference. |
| Edge Functions | **10/10** Deno 2.9.8 checks with `--no-lock --node-modules-dir=none`, exit 0 each. |
| Strict focused TypeScript | Existing tsconfig, TypeScript 5.9.3, portable SDK, Studio adapter, voice/profile registry and Test/Voice panels: **zero diagnostics**. No assertion about unrelated legacy files. |
| Actual isolated Chromium | **Eight scenario checks**: previous seven Preview AKE/ALE/ALR/deterministic/failure/Basic/unmount checks plus actual UI refusing a network-only recognizer fixture before construction. |
| Production build | Exit 0, **2,545 modules transformed**, five role packs validated; zero complete developer voice packs remains explicitly visible. |
| Whitespace | `git diff --check` passed with pre-existing LF/CRLF informational warnings. |

SQL uses actual database roles with synthetic JWT claim contexts, not signed Firebase authentication. No real Firebase login or remote Supabase integration was tested here. Existing local containers were reused, not deleted/recreated. No deployment, billing or signing-key change occurred. Model/schema/resource tests do not alter phone or firmware data.

## Speech contract/security fixtures

The 32 speech groups cover closed versioned profiles/rights and cloning prohibition; supported vs unsupported emotion/pitch/energy/nonverbals; future cue data; actual byte/rate/duration/silence validation; exact resource SHA/size; half-duplex states and one capture release; audio wiping/no transcript field; consent/routes/missing authority; no remote recognizer fallback; Basic bounded command/recording-only restrictions; low confidence/partial/ambiguous/language/engine/non-speech rejection; selected voice/model/version/locale mismatch; evaluation-vs-approved profiles; unvalidated identity pairing; replay IDs and capacity; shared-session exclusion; late capture/cancellation; owner changes during generation and cleanup; playback cancellation; deadline/uncooperative port; unacknowledged actions; text limits; exact bounded commands; fragment sequence/hash/connection ownership; actual AIC voice source and 0.02 cloud rejection; independent recording pins; cleanup uncertainty retaining the lease; disposal and invalid-buffer scrubbing; and failed capture release remaining visible during cleanup.

These are fixtures, not real microphones, neural STT/TTS or BLE. The browser test injects a deliberately network-only constructor fixture to prove it is **not constructed**; it does not simulate successful physical speech recognition. Its original ALR responses remain labelled synthetic. No network-only browser fallback or arbitrary OS voice is used to make a demonstration appear successful.

## Actual offline neural execution

`node scripts/evaluate-speech-local.mjs` executed:

- Piper 1.9.0, Hi-Fi reader-92 pinned model: **8 actual syntheses** of six original phrases plus repeat/rate variants.
- Vosk 0.3.45 / small English: **10 actual recognition cases**, clean aggregate WER **10.0%**.
- Whisper.cpp b5907 / tiny.en Q5_1: **10 actual recognition cases**, clean aggregate WER **23.33%**.
- Actual Piper worker termination after model-ready/inference start: **4.8684 ms** kill-to-exit.

Metrics and every transcript/error remain in `docs/benchmarks/milestone-6-speech-local.json`. Time to first audio, total time, RTF, model load, peak working set and actual storage are summarized in the engine/license reports. No human-MOS or naturalness rating is invented. WER includes number-format differences; only six clean phrases/30 words from one synthetic speaker were used. This does not compare language/accent populations.

Actual failures were retained: noisy Vosk `my mouth`; truncated Whisper `turn on the line`; silence Whisper `you`; imperfect Ale-X pronunciation. The controller's energy floor blocks the digital-silence fixture before recognition, but does not prove robust real-world VAD. An incomplete/ambiguous ASR result can still look fluent; AIC permissions, action acknowledgement and suitable native clarification/confirmation remain essential.

`node scripts/evaluate-speech-aic.mjs` additionally executed **actual generated PCM → fresh Vosk → AIC/ALE → fresh Piper PCM**, calculating **12**, with **zero cloud calls**. The latest successful run recorded **7,403.7464 ms** including new process/model startup. The playback port was an explicit measured PCM sink: **not physical speaker/earbud playback**. Captured buffers were released/zeroed through the real controller. The evaluation profile is explicitly evaluation-only and has no prerecorded Spine identity claim.

Python socket connection methods were disabled during inference, and models/inputs were local. No remote speech provider was configured. This is not OS-wide packet-capture proof. Optional downloads occurred only in the explicit preparation step. Synthetic corpus files are opt-in evaluation artifacts, not retained owner microphone recordings.

The final resource ledger records 142,345,049 downloaded bytes, 238,720,022 bytes in the isolated Python environment, 70,898,967 extracted Vosk bytes, 13,998,592 extracted Whisper bytes and 1,224,181 corpus bytes. These are measurements, not Android capacity assumptions. Model resource hashes/bytes are checked before Python execution; raw audio and universal resources remain outside personalized packages.

## Investigated issues

Vosk's `srt` dependency has no suitable binary-only distribution; the isolated setup initially failed, then explicitly allowed just that small source package. Nineteen resolved evaluation dependencies/source hashes are recorded; a requirements lock was generated. This does not add application dependencies or establish native redistribution compliance.

Strict typing exposed missing optional recognizer/TTS narrowing and the existing registry's inferred gender literal. Explicit fail-closed narrowing/type annotation corrected them. An early fixture merge accidentally replaced complete ports with a partial override, causing expected-failure/cleanup assertions to fail and one wait to stall; the fixture was corrected rather than weakening checks. A CDP test returned Window through JSON serialization; it now returns void. These were test/type defects, not successful recognition claims.

Source review found that a failed capture release could be forgotten on a second cleanup call; a cached release promise now preserves the failure, keeps the audio lease locked and has a dedicated regression. Owner changes during cleanup cannot expose the previous private result. Malformed dynamic output is scrubbed; a late cancellation cannot be reported completed. No security assertion was removed.

A controller denied the shared audio lease must also not stop or erase another controller's active session. Cleanup/disposal now acts on adapters only while this controller owns audio; the shared-session regression verifies this. Pin comparison checks validated field values, not JSON property order.

A full run then exposed an actual AWI spacing defect under event-loop load: pre-reserved timer slots could wake together and produce a burst. The original spacing assertion was retained. `src/studio/awi/engine.ts` now queues per-provider turns and checks actual start spacing, Retry-After and live authority before dispatch; cancelled waiters cannot let later work bypass the predecessor. `scripts/awi.test.mjs` adds a deliberate 120 ms event-loop stall to reproduce the case. All **45 AWI groups** pass, plus an actual two-query public-provider check measured **1,015.4463 ms** between starts under the default one-second policy. Evidence: `milestone-6-awi-rate-regression.json`. No accepted earlier benchmark was overwritten and no provider/security policy was relaxed.

## Acceptance scope / remaining blockers

Working Studio deliverables: modular lifecycle/authorization, offline adapters/contracts, voice/style/resource validation, command matching, cancellation/erasure, exact AIC dispatch, profile discovery, safe browser eligibility and actual desktop STT/TTS evaluation. Existing architecture, modes, memory separation, package format and backend security are preserved.

Not validated/implemented: custom NeuralSpine wake detection; actual native mic/codec/audio focus/earbuds; BLE audio protocol/throughput/reconnection; Android model memory/thermal/background/Qwen coexistence; real noisy microphones, multilingual/accent accuracy and robust VAD; subjective naturalness/pronunciation/identity comparison; complete selected prerecorded pack with matching dynamic voice; genuine emotional synthesis/nonverbal assets; production speaker/model redistribution approval; live browser Vosk/Piper service; Kokoro/OpenVoice/F5 runtime evaluation. Those candidates' reviews and exact reasons for no execution are in the engine report; absence of execution is not presented as incompatibility.

There is **no claim of full production speech acceptance**. The delivered tests and real desktop evaluations support review of Studio-side Milestone 6; cross-device identity/native gates remain open. No mass-generated voice pack, unauthorized cloning or full ABE was created. Stop here; Milestone 7 is plan-only.

## Reproduction

From `C:\Users\kizzc\malvin-ai` in PowerShell:

```powershell
# Optional isolated preparation, only if not already prepared.
python -m venv .local/speech-eval/venv
& .local/speech-eval/venv/Scripts/python.exe -m pip install --require-hashes --no-deps --only-binary=:all: --no-binary=srt -r scripts/speech-evaluation-requirements.txt
node scripts/prepare-speech-evaluation.mjs

# Actual offline measurements (may take several minutes).
node scripts/evaluate-speech-local.mjs
node scripts/evaluate-speech-aic.mjs

npm run test:speech
npm run test:studio
npm run test:mss
node scripts/test-intelligence-preview.mjs
node scripts/generate-speech-contract.mjs --check
node scripts/test-local-spindle-cloud.mjs
npm run build
git diff --check
```

The initial successful install used the same top-level versions with transitive resolutions now captured by the lock. The generated `--require-hashes` setup form is provided for future reproduction; a fresh independent environment using that generated lock was not rebuilt here. `srt` build-tool dependencies need their own review; source-artifact hashes are not a reproducible-wheel claim. No speech setup runs during ordinary `npm install`, development or production builds.

Deno: use the installed `C:/Users/kizzc/AppData/Local/Microsoft/WinGet/Packages/DenoLand.Deno_Microsoft.Winget.Source_8wekyb3d8bbwe/deno.exe` to check each of the ten `supabase/functions/*/index.ts` entries with `check --no-lock --node-modules-dir=none`. For all three SQL suites reuse the checked local runner documented in the Milestone 4 closure report, with expected counts 18/83/64, ON_ERROR_STOP and final rollback. Do not rerun migrations over an existing validation database.
