# Speech resource licensing and measured size

2026-12-06. Resources are optional developer evaluation artifacts in ignored `.local/speech-eval/`, not production assets, frontend voice options, AIM resources or ANTP contents. No paid API/account/infrastructure was introduced. No user microphone audio or reference-voice enrollment was collected.

## Actual artifacts

| Artifact | Exact downloaded bytes | License / provenance |
|---|---:|---|
| whisper-bin-Win32.zip b5907 | 5,742,070 | MIT project; official GitHub release SHA-256 verified. Extracted runtime 13,998,592 bytes. Retain archive dependency notices before any distribution. |
| ggml-tiny.en-q5_1.bin | 32,166,155 | Pinned official converted Whisper model; LFS SHA-256 verified; upstream Whisper MIT licensing. English-only evaluation variant. |
| Hi-Fi 92 Piper ONNX | 63,221,984 | Pinned voice repository LFS SHA-256 verified; retained model card identifies from-scratch Hi-Fi TTS/NVIDIA CC BY 4.0 dataset and reader 92, Cori Samuel. This is provenance, not a blanket grant from Piper over all voice weights/outputs. |
| Voice configuration | 6,409 | Exact pinned revision; hash recorded after retrieval. |
| Voice MODEL_CARD | 1,422 | Full provenance/attribution retained; hash recorded. |
| Vosk small English ZIP | 41,205,931 | [Official model page](https://alphacephei.com/vosk/models) lists Apache-2.0. No independently published archive SHA was established: official HTTPS first retrieval was hashed, then pinned for reruns. Extracted model 70,898,967 bytes. |
| Whisper license text | 1,078 | Pinned project revision, retained locally. |
| **Total downloaded resources above** | **142,345,049** | Excludes Python packages/runtime and generated corpus. |

Exact URLs/revisions/hash trust levels are in `docs/benchmarks/milestone-6-speech-resources.json`. Do not describe a first-fetch hash as independent publisher signature verification. Python jobs recheck all recorded resource sizes/hashes before execution. Archive extraction bounds paths/decoded size/count and verifies any existing archive entries before reuse; it is a developer reference, not a hardened native installer.

The isolated Python environment occupies **238,720,022 bytes**; the generated corpus/output artifacts occupy **1,224,181 bytes** in the measured run. Filesystem allocation, caches/build tools and later evaluation output can add overhead. Runtime/model peak working sets are in the engine report; universal speech storage must coexist with Qwen, AMI, AKE, essential services and audio buffers. These desktop measurements do not establish phone capacity.

## Dependency and voice-rights boundaries

[Piper 1.9.0](https://pypi.org/project/piper-tts/1.9.0/) is GPL-3.0-or-later, with embedded phonemization/dependency obligations. It was executed as an isolated developer worker; no code was linked into the frontend or shipped to the app. Redistribution/integration requires compliance review, not merely an assertion that commercial use is possible. [Piper's licensing guidance](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/LICENSING.md) says voice rights depend on their full provenance; its common Lessac-derived models must not be assumed commercially cleared.

The selected evaluation voice card explicitly identifies a from-scratch base rather than Lessac lineage, source dataset and CC BY attribution. Retain the actual card and credit Hi-Fi TTS/NVIDIA and the reader. No independent production voice-model/likeness/redistribution approval or consistent Spine identity was established. Its profile stays **evaluation-only**, never offered as an approved website voice. No cloning, fine-tuning, speaker extraction, reference-audio conversion or endorsement claim occurred.

Vosk code/model use Apache-2.0 metadata. ONNX Runtime, NumPy, CFFI and other Python dependencies retain their own licenses. The complete installed name/version/source/hash/license metadata is retained under the benchmark's `dependencies` field and the isolated `pip-report.json`; it is not legal approval of a native bundle. Piper/Vosk were installed with pinned top-level versions; transitive resolutions are recorded. Vosk required the small `srt` source package; only that package was allowed a source build. No global installation or production `package.json` dependency change occurred.

Kokoro's Apache model declaration, its training-data attributions and any selected ONNX/runtime/phonemizer licenses need independent review; none was bundled here. OpenVoice's MIT declaration does not authorize cloning another person's voice. F5's official pretrained noncommercial weights were excluded. No new speech resource is approved for phone distribution by this report.

## Packaging and capacity

ANTP/AIM formats remain unchanged. Actual builder regression tests exclude universal speech models, companion profiles, raw capture and evolving transcripts. Existing selected prerecorded MP3 resources/manifest remain the only voice-package content; their actual sizes, format/firmware capability and staging space are checked by the existing transfer architecture. A nominal 16 MB flash is not an available-resource budget. The 32–63 MB evaluated models cannot be treated as Spine flash resources.

Keep the developer `*-Voice` discovery and complete-pack validation. Optional `speech-profile.json` is independently reviewed universal metadata, not an instruction to insert models or credentials into the personalized package. No complete pack or production profile was created. Mandatory paid speech APIs and remote recognition/synthesis fallback remain absent.
