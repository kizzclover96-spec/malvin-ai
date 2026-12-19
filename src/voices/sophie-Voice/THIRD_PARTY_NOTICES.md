# Sophie third-party notices

Sophie is Malvin's product-facing name for synthetic recordings generated locally using Kokoro-82M v1.0, the af_heart preset and kokoro-onnx 0.6.1. The underlying third-party technology and voice assets retain their respective rights. No exclusive ownership or upstream endorsement is claimed.

## Kokoro

Model publisher https://huggingface.co/hexgrad/Kokoro-82M. Inference source https://github.com/hexgrad/kokoro. Apache License 2.0 is declared for the model and repository. The unmodified upstream licence is supplied in LICENSE-KOKORO.txt.

When redistributing covered software or model derivatives, supply Apache 2.0, retain applicable copyright, patent, trademark and attribution notices, identify modified files where required, and reproduce applicable upstream NOTICE content if supplied. No standalone NOTICE file was found in the inspected model file inventory or fetched licence materials. The pinned upstream model card and voice catalogue are identified in PROVENANCE.md. Their training-data acknowledgements are context, not a substitute for an af_heart rights grant.

## kokoro-onnx

Copyright (c) 2025 github.com/thewh1teagle.

Source https://github.com/thewh1teagle/kokoro-onnx. MIT licence text is supplied in LICENSE-KOKORO-ONNX.txt and matches the licence installed with version 0.6.1. Retain the copyright and permission notice when distributing copies or substantial portions of the wrapper. It was used as a development tool and is not included in the embedded AVPK.

## Actual distribution boundary

The current Sophie AVPK contains generated compressed audio and its resource manifest. It contains no ONNX model, voice-bank embedding, Python interpreter, kokoro-onnx or other generation tool. The native firmware decoder and application runtime have their existing notices; this review does not replace those product-wide notices.

The current mobile integration registers a separately installable Heart-Dynamic candidate, without a working native Kokoro provider. That candidate contains model and voice-bank files, Python source and recordings. It is not approved for commercial shipment.

The local generation environment includes ONNX Runtime 1.32.0 (MIT), phonemizer 3.6.0 (GPL-3.0 text), espeakng-loader 0.2.4 and its eSpeak NG runtime, NumPy 2.5.5 (BSD-3-Clause and bundled notices), SoundFile 0.14.0 (BSD-3-Clause and its libsndfile dependency), librosa 1.0.1 (ISC), and FFmpeg for conversion. Python and PowerShell orchestrate local production. Their licences do not automatically become the licence of generated audio. If tools, libraries or runtime binaries are shipped later, retain their actual installed licence/third-party notices and assess applicable copyleft and native-binary obligations. No claim is made that an MIT wrapper clears its phonemizer or eSpeak dependencies.

## Voice and output rights pending

The model's Apache declaration and wrapper's MIT licence do not by themselves document a separate af_heart asset grant. The exact bank and embedding hashes appear in license.json. Confirm commercial redistribution of prerecorded outputs, the bank/embedding licence and any voice-specific source-data, consent, attribution or output conditions with the appropriate upstream maintainer or rights holder. https://github.com/thewh1teagle/kokoro-onnx/issues/214 currently supplies questions rather than an authoritative resolution.

Internal testing is enabled. Commercial redistribution remains disabled. No additional Japanese or French voice or dataset attribution requirement is assumed to apply to af_heart merely because other voices appear in the model catalogue.
