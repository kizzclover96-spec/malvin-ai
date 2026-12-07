# AKE resources, licensing and actual size report

2026-12-06. No third-party dictionary, encyclopedia, knowledge dump, embedding model or package dependency was downloaded or bundled for AKE. The initial text consists of original first-party educational definitions/examples. This is an evaluation seed, not a comprehensive factual authority.

## Redistribution and provenance

All six original seed packs carry **MIT** metadata and the full notice at `src/studio/ake/packs/LICENSE.txt`. MIT permits commercial use, modification and distribution subject to retention of its copyright/permission notice; it provides no warranty. [Official MIT license](https://opensource.org/license/mit). This notice applies to original seed text/examples, not the entire repository or linked external publications.

Original records cite `urn:malvin:ake:original:milestone-5`, a resolvable local resource provenance identifier, not an invented public website. Keep the corresponding pack/revision/record and notice available in the source UI. Most entries are labelled `illustrative`. A mathematical/educational example is not an authoritative medical, legal, investment or safety assessment.

The light-speed record is `reference_checked` against the [BIPM metre definition](https://www.bipm.org/en/si-base-units/metre), inspected on 2026-12-06. The value in vacuum is exactly 299792458 m/s. The seed contains original wording of a factual relation; it does not redistribute the BIPM document or claim that document is MIT-licensed. Other linked sources similarly retain their own rights. No MDN/OpenStax/Wikipedia prose/database was copied into the packs.

## Actual UTF-8 content sizes

| Pinned pack, version 1.0.0 | Records | JSON body bytes |
|---|---:|---:|
| malvin-core-seed | 20 | 13,204 |
| malvin-personal-companion | 1 | 864 |
| malvin-academic-assistant | 1 | 830 |
| malvin-business-assistant | 1 | 857 |
| malvin-daily-life-assistant | 1 | 868 |
| malvin-body-coach | 1 | 868 |
| **Total** | **25** | **17,491** |

Compact trusted-catalog JSON is **3,419 bytes**; the full MIT notice is **1,231 bytes**. Together with bodies this is **22,141 bytes**, excluding filesystem overhead and runtime indexes. The generated developer TypeScript bundle is **23,996 bytes** and contains serialized catalog/bodies; do not add it again when budgeting native standalone JSON artifacts. SHA-256 and exact sizes for every pack are in the generated catalog and benchmark file. `node scripts/generate-ake-resources.mjs --check` reproduces the pins.

The measured derived index had **216 tokens** and **3,821 serialized UTF-8 bytes**. JavaScript Map/Set/string memory is larger than serialized index bytes. In the final desktop evaluation the observed heap delta across initialization/indexing was **434,072 bytes**, without forced GC; this is a noisy observation, not an exact allocator budget or Android memory bound. Initialization/indexing took **10.5394 ms**. Across 1,000 deterministic lookups: median **0.0483 ms**, p95 **0.1289 ms**, maximum **1.8886 ms**. These measurements apply only to this 25-record desktop seed.

Reference limits: 262,144 bytes/pack, 512 records/pack, 16 installed packs, 1,048,576 serialized index bytes, default resource capacity 2,097,152 bytes. These maxima cannot all be filled simultaneously under the default capacity. An install reserves incoming-body staging/index allowance of three times its body bytes in addition to installed body bytes; it preserves the old version until activation. This is a reference quota model, not proof of actual filesystem/RAM availability. Native reservation must count old/new files, decoded objects, indexes, temporary files, filesystem overhead and coexistence with models/speech/AMI/essential services.

## Existing optional evaluation model/runtime

AKE/ALE themselves use platform primitives, no new library or paid API. The optional existing desktop adapter used the pinned **Qwen2.5 1.5B Q4_K_M** artifact: **1,117,320,736 bytes**, SHA-256 `6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e`. The observed model-process peak working set was **1,777,139,712 bytes**. Model storage/RAM is independent of the tiny knowledge seed. No Android admission/thermal/speech-concurrency claim follows.

Existing local license files were read and their SHA-256 digests rechecked against the Milestone 2 provenance pins: Qwen LICENSE (Apache-2.0), llama.cpp LICENSE (MIT), bundled LLVM OpenMP notice (Apache-2.0 with LLVM exceptions). Evidence: `docs/benchmarks/milestone-5-license-provenance.json`. Exact upstream sources remain pinned in `docs/benchmarks/milestone-2-license-provenance.json` and the Milestone 2 closure report. No model or runtime was added to AIM/ANTP or approved for phone distribution by this test. Any later redistributed runtime archive must retain all applicable notices and receive its own native dependency review.

No paid plan, provider key, subscription, mandatory hosting, model download or repository dependency installation occurred. Future datasets need independent commercial redistribution/index/derivative/attribution review before catalog approval; a public website is not a blanket redistribution license.
