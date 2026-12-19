# Sophie provenance

Reviewed 17 December 2026. Sophie is Malvin's product-facing name for locally generated synthetic speech using Kokoro-82M v1.0 and af_heart. Malvin does not claim exclusive ownership of the upstream model, preset, voice identity or embeddings.

## Local production evidence

The original workspace is C:/Users/kizzc/Malvin-Voice. The installed kokoro-onnx distribution is 0.6.1. Python production scripts call MVoice(optimized=False), selecting the full-precision kokoro-v1.0.onnx model. The same engine supports the INT8 model, and the mobile candidate packages that INT8 file. The user's INT8 description is therefore supported for the packaged runtime, while the saved production scripts support full-precision generation. A historic execution receipt was not found. The installed package declares Python >=3.10,<3.14, so these scripts should run in the existing virtual environment, rather than relying on the machine's Python 3.14 default.

PowerShell history contains the three public model-files-v1.0 release download commands recorded in license.json. No complete history, credentials or unrelated commands have been retained. Release names and sizes match the local files, but upstream release digests are absent. Local SHA-256 values are identifiers and integrity evidence, not proof of an upstream cryptographic match.

## Pinned upstream evidence

Model repository https://huggingface.co/hexgrad/Kokoro-82M at revision f3ff3571791e39611d31c381e3a41a3af07b4987.

The model declares Apache-2.0. The Python inference library is https://github.com/hexgrad/kokoro and the ONNX wrapper is https://github.com/thewh1teagle/kokoro-onnx. Exact licence revisions and licence file hashes are recorded in license.json. The installed wrapper's MIT licence matches the saved upstream text byte-for-byte.

Voice catalogue https://huggingface.co/hexgrad/Kokoro-82M/blob/f3ff3571791e39611d31c381e3a41a3af07b4987/VOICES.md identifies af_heart. It does not provide a separate voice-specific rights grant. Its short hash identifies a PyTorch asset, not the differently serialized ONNX-bank NumPy member.

## File inventory

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| models/kokoro-v1.0.onnx | 325532387 | 7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5 |
| models/kokoro-v1.0.int8.onnx | 92361271 | 6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb |
| voices/voices-v1.0.bin | 28214398 | bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d |
| mvoice/engine.py | 3189 | 00cc2d09e5cb9685aa394b8c19fb2b3487fe6e12a9bb1f5186b6017e53d7bf8c |
| mvoice/config/expressions.json | 1165 | 6d6034c37bc8e7c15085f90720cdce0dea53af9f090de6e12f13bae475f7209a |
| mvoice/config/pronunciation.json | 408 | 59dcc34204182ea1064cdcfe44e85b13db2f99097236446cb7a500fda01276dd |
| scripts/generate_production.py | 13300 | e21b7dbecbac33f401372eff197221f050a0eea9fbc060f1a6a14d7bef919b69 |
| scripts/generate_numerical.py | 6328 | 37a2bec042849b779b1835925b2e19231d39560ce45e7c303075a57c5549fe58 |
| scripts/package_heart.py | 10209 | c84fab410d2987f1ff43bd28ed78d02a83c40f16f2de85011a43b0d77f5ad003 |
| voices/voices-v1.0.bin!af_heart.npy | 522368 | 0212418aafafb1e9878f3300787937aa401ac937cff8c0310ffa32963d96c77b |

license.json records every one of the 200 standard and 59 numerical source recordings, including compressed and source hashes. All compressed files matched their existing production manifests. scripts/package_heart.py performs the packaging conversion, and the later Sophie archive preserves those compressed bytes with four-byte alignment. The shared AVPK references existing resource IDs. Legal documents are sidecars and do not enter or rewrite the immutable AVPK or personalized ANTP.

## Release status

Controlled internal testing remains permitted by project policy under the upstream declared terms. Commercial release remains blocked pending authoritative clarification covering af_heart, voices-v1.0.bin and generated recording redistribution. Issue https://github.com/thewh1teagle/kokoro-onnx/issues/214 remains open with no maintainer or rights-holder answer in the retrieved discussion as of review. Community questions do not constitute permission.

## Additional source verification

All 259 source master files matched the source_sha256 values in their packaged recording records. The upstream af_heart.pt file at the pinned model revision has SHA-256 0ab5709b8ffab19bfd849cd11d98f75b60af7733253ad0d67b12382a102cb4ff. Its tensor storage matches the raw af_heart.npy payload exactly, with SHA-256 d583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b. Verification inspected ZIP/NPY bytes without executing pickle or inference. These results establish tensor identity without inferring additional rights.

The full pinned Git trees for hexgrad/kokoro and thewh1teagle/kokoro-onnx contain no standalone NOTICE, NOTICE.txt or NOTICE.md files. The model file inventory likewise lists no NOTICE. The official v1.0 release credits optimized ONNX conversion to https://github.com/taylorchu/kokoro-onnx; that converter is not part of the current embedded distribution.
