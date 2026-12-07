# Milestone 6 speech engine evaluation

2026-12-06. Actual offline desktop CPU execution is distinguished from source review, fixtures and untested native behavior. No production engine/voice was selected. Evidence: `docs/benchmarks/milestone-6-speech-local.json`, `milestone-6-speech-resources.json` and `milestone-6-speech-aic.json`.

## Actual execution

Whisper.cpp b5907 (official Windows x86 CPU release, commit `5eaee0cc9024eb9e9a99469199920c8b7f5cb9ec`) used tiny.en Q5_1. Vosk 0.3.45 used small-en-us-0.15. Piper 1.9.0 used the pinned, from-scratch Hi-Fi TTS reader-92 base. Python 3.14 and an isolated evaluation virtual environment were used; no application dependency or global package installation was added.

Piper generated six short original English test phrases, plus one repeat and one rate variant. STT received those six clean phrases and four explicit stress probes: deterministic 10 dB synthetic noise, a truncated phrase, a repeated command and silence. This is a **single synthetic catalog speaker**, not human-accent coverage, physical microphone testing or a representative accuracy benchmark. The voice card describes a British reader trained with US-English phonemes; that does not validate all British/American accents.

| Actual engine | Clean aggregate WER | Latency / resources |
|---|---:|---|
| Vosk small English | 10.0% (3 errors / 30 reference words) | Clean clips 985–1,230 ms, warm model; model load 1,888 ms; peak working set 187,985,920 bytes. Clean RTF about 0.43–0.98. |
| Whisper tiny.en Q5_1 | 23.33% (7 / 30) | Clean clips 4,530–7,891 ms, fresh CLI/model process per clip; observed peak 135,618,560 bytes. Clean RTF about 2.20–5.23. This x86 build/sample is not evidence that all Whisper variants are slow. |
| Piper Hi-Fi 92 | Not an STT metric | Eight real syntheses; time to first audio 666–1,793 ms; total 666–1,793 ms; model load separately 990 ms; output mono 22,050 Hz; peak 221,655,040 bytes. RTF about 0.46–1.06. |

Time to first audio is first returned synthesis chunk, not first physical speaker sound. On this short corpus first/last chunk times are close; streaming responsiveness on long text is not established. RTF is processing seconds / output or input duration. Vosk timing excludes initial model load; Whisper includes per-process startup/load. Do not rank production candidates from these nonidentical loading strategies.

WER uses lowercasing/punctuation splitting without semantic number normalization. Whisper's `5`, `7`, `42%` count differently from reference `five`, `seven`, `forty two percent`; some measured errors are formatting, not wrong quantities. Ale-X pronunciation was imperfect: Vosk produced `a lax`; Whisper produced `Alex`. No custom wake-word claim follows.

Stress failures are retained: Vosk heard `my mouth` in the noisy light command; Whisper heard `turn on the lights`. On truncation Vosk returned `turn on the`, Whisper `turn on the line`. Both reproduced the repeated command. Vosk returned empty text for silence; Whisper hallucinated `you`. These results support a silence-energy gate, bounded exact command matching and AIC authorization/confirmation, not automatic trust in an ASR transcript. Energy is not general VAD or liveness/identity proof. No acoustic threshold can guarantee semantic completeness.

## Synthesis quality and identity

All outputs used one catalog model/speaker; repeat and rate-variant durations differed. This demonstrates configuration consistency, not perceptual identity, naturalness, emotion or a monotonic speed guarantee. No listening panel/MOS, phoneme-error study or blinded comparison was performed. RMS/peak, duration, bytes and timings are recorded; they are not substitutes for subjective review. The declared rate variant uses length scaling; no emotional conditioning was demonstrated. No laughter/sigh/yawn was generated or claimed supported.

No complete selected Spine voice pack exists. There is therefore **no validated prerecorded/dynamic cross-device identity pair**. No mass-generated voice library or unauthorized reference-voice cloning was performed; the eight generated test utterances remain evaluation artifacts outside `src/voices/`.

Actual cancellation: after Piper signaled model-ready and began a long synthesis, the supervisor terminated its worker; kill-to-exit measured **4.8684 ms**. This measures desktop process termination, not native audio-buffer drain or physical speaker interruption.

The final actual pipeline used generated captured PCM, fresh Vosk recognition, narrow deterministic English calculation normalization, AIC/ALE and fresh Piper synthesis. It returned value **12**, with **zero cloud calls**, and a nonempty PCM output through a measured sink. Final wall time is recorded in `milestone-6-speech-aic.json` (**7,403.7464 ms** in the latest run). No physical microphone, speaker or earbuds participated. Python network connection methods were blocked during inference; inputs/models were local. This is not OS-wide packet-capture proof.

## Other candidates reviewed, not executed

| Candidate | Findings and remaining work |
|---|---|
| Kokoro-82M | [Official model card](https://huggingface.co/hexgrad/Kokoro-82M) declares Apache-2.0 weights and identifies additional training attribution. [Kokoro ONNX](https://github.com/thewh1teagle/kokoro-onnx) offers a possible portable runtime path. No Kokoro model/voice/phonemizer adapter was provisioned or benchmarked here. Exact artifact conversion, dependencies, language/voice rights, native budgets and selected-identity comparison remain work, not claimed incompatibility. |
| Piper | [Current project licensing](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/LICENSING.md) separates GPL engine code from voice-model rights; its common Lessac lineage has restrictions. The evaluated from-scratch Hi-Fi base has a retained CC BY dataset card. Local evaluation is not approval for proprietary application redistribution or every Piper voice. |
| OpenVoice | [Official project](https://github.com/myshell-ai/OpenVoice) states MIT licensing for V1/V2 and describes voice conversion/cloning. No reference voice was collected; no cloning or execution performed. Consent/identity abuse controls and a complete model/dependency/voice-data audit are prerequisites. |
| F5-TTS | [Official licensing](https://github.com/SWivid/F5-TTS#license) distinguishes MIT code from noncommercial pretrained weights. Those weights are not a suitable default for this commercial product. Not downloaded/executed. |

Vosk is a useful next bounded-command candidate based on this small run, not a production winner. Whisper needs a suitable optimized build/model and broader tests. Piper provides an executed reference with licensing/voice-rights gates. Kokoro remains an unexecuted alternative. Actual Android accuracy, model coexistence with Qwen, thermal/audio-focus/background behavior, noisy real microphones and perceptual identity need separate integration and review.
