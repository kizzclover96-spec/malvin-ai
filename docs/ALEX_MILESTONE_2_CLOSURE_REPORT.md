# Ale-X Milestone 2: Studio-side closure report

2026-12-06. Disposition: the requested Studio-side inference/provisioning validation has been executed. This is a desktop engineering closure, not approval of a model's general accuracy, Android inference, production resource distribution or authenticated wearable/phone integration. Milestone 3 remains awaiting approval.

## 1. What changed since provisional approval

The original AIM implementation had only synthetic inference responses. This follow-up downloaded the exact three catalog GGUFs, checked their actual byte lengths/SHA-256 and GGUF format, loaded them into an official pinned CPU runtime, and exercised actual generation through `createDesktopReasoningPort` and `AleXIntelligenceCore`. A real Chromium interaction also submitted text through the actual Studio TestPanel and rendered the real local response. No Gemini request was used.

Full synthetic-prompt inputs, generated outputs, timings, token counts, process memory and authorization results are in `docs/benchmarks/milestone-2-desktop-inference.json`. License evidence locations/digests are in `docs/benchmarks/milestone-2-license-provenance.json`. Runtime/model binaries stay in ignored `.local/intelligence-eval/`, not source control, the frontend build or ANTP. No global installation occurred; each evaluation runtime was stopped after its run.

One incorrect catalog reference was corrected: SmolLM2's GGUF repository has no LICENSE file. Its license link now points to the pinned model-card declaration instead of a nonexistent file. Model bytes, hashes, IDs, AIM schemas and all Android approval flags are unchanged. The generated resource catalog was regenerated.

## 2. Reproducible runtime and methodology

- Official llama.cpp release `b12977`, commit `1579b02545274244eb159d204218d8dfab37baf0`; binary reports `1.1.1-dev`, Clang 22.1.8, Windows x86_64.
- Official archive: `llama-b12977-bin-win-cpu-x64.zip`, 25,598,865 bytes, SHA-256 `1c61e1b217253870cd32b1f8b066c8d9873776b30a3f26720f33468361dd78f8`. All 52 extracted files were verified byte-for-byte against the pinned archive before the final run.
- Host reports Windows kernel `10.0.26300`, x64, CPU string `AMD Ryzen 5 40 with Radeon Graphics`, eight logical processors, 16,447,676,416 total RAM bytes. The unusual CPU string is reported literally; no different CPU model was inferred.
- CPU only, four generation/batch threads, one slot, 2,048-token context, zero GPU layers, runtime `--offline`, no runtime web UI, HTTP bound only to `127.0.0.1:8189`.
- Existing desktop adapter: temperature 0.3, at most 256 generated tokens, 15-second I/O deadline. Benchmark AIC outer timeout 30 seconds; ordinary Studio preview retains its existing default timeout. Model startup/readiness is separate from reply latency.
- Five synthetic tasks: child-friendly explanation, rainy-walk planning, German explanation, transient bicycle-color follow-up, and strict JSON tool proposal. Three repetitions each, sequentially, per model: 45 real generations total. Sampling is not bit-for-bit deterministic; no fixed seed was imposed.
- Timings are end-to-end nonstreaming request wall time plus runtime-reported decoding throughput. They do not measure first-token latency. Prompt caching remained enabled and token/cache counts are preserved in evidence. Startup is a new process with runtime warmup, with filesystem cache potentially warm; it is not a cold-boot/disk-cache benchmark.
- Desktop load, scheduling, cache and thermal state were not laboratory-controlled. The short mixed-prompt sample is useful for comparison, not a statistically representative performance guarantee or a model-quality certification.

## 3. Actual benchmark results

| Candidate, Q4_K_M | Artifact bytes | Startup/readiness | Median reply wall time, 15 samples | Reply range | Median reported decode tokens/s | Peak process working set |
|---|---:|---:|---:|---:|---:|---:|
| Qwen2.5 0.5B Instruct | 491,400,032 | 1.125 s | 0.805 s | 0.194–6.764 s | 39.96 | 528.1 MiB |
| Qwen2.5 1.5B Instruct | 1,117,320,736 | 2.105 s | 1.454 s | 0.417–4.350 s | 17.12 | 1,694.0 MiB |
| SmolLM2 1.7B Instruct | 1,055,609,536 | 1.848 s | 2.199 s | 0.511–3.736 s | 14.09 | 2,243.7 MiB |

All 45 requests returned actual generated text within the adapter deadline. That is execution success, not 45 accurate answers. The different output lengths mean the mixed-prompt wall-time medians are not a controlled fixed-token throughput comparison. Process working set is not total Android RAM demand and excludes other host processes, browser memory and future speech/phone-service concurrency.

### Observed quality and candidate decision

Qwen 0.5B was fast but unsuitable as a default general-answer candidate in this test. All three leaf-color explanations were circular or incorrect. One said leaves absorb sunlight and thereby turn green; another confused chlorophyll with making green pigments. German replies were nonsensical or repetitive, with one reaching the 256-token limit. Suggested rainy-walk equipment included a portable stove/fire starter. These are actual quality failures, not runtime initialization failures.

Qwen 1.5B gave substantially better explanations and useful rainy-walk plans. It correctly described chlorophyll/green-light reflection. It also exceeded the English word limit on one sample and produced awkward or dubious German claims, including an invented “Lebenswasser” formulation. It is the preferred next evaluation candidate, not an approved factual authority. Further language, uncertainty, adversarial and role-specific tests are required before product claims.

SmolLM2 gave useful English explanations and planning, but two German samples echoed the prompt and the third gave the wrong reason for plant light needs. Its published English focus fits these results. It is not a multilingual substitute and had the largest measured process working set in this run.

All nine transient-context follow-ups recalled the synthetic bicycle color. This demonstrates bounded request history, not persistent memory, AMI initialization or owner-scoped storage. No lifecycle gate was enabled to accomplish it.

## 4. AIC structured proposal and remote-inference boundaries

Each model produced three strict JSON proposals matching the registered synthetic indicator schema: 9/9. The request included the desired exact schema; this is a narrow instruction-following test, not evidence that arbitrary open-ended tool planning is reliable.

The evaluation runner parsed the generated text as untrusted JSON and validated an exact allowlist before dispatch. It then exercised AIC/ToolRegistry using a synthetic host authority and a test-only in-memory indicator, never a hardware tool. Seven security checks per model passed (21 checks):

1. Spindle 0.02 rejects explicit cloud escalation without invoking the cloud port.
2. Basic rejects explicit local reasoning before HTTP dispatch.
3. An unregistered proposal is rejected.
4. An extra/injected argument is rejected.
5. A schema-valid proposal cannot bypass live permission.
6. Permission alone cannot bypass explicit confirmation.
7. An authorized/confirmed proposal succeeds only after a validated synthetic acknowledgement; repeating its request ID does not execute it twice.

The production desktop preview remains text-only and rejects native `tool_calls` responses. No automatic production JSON-to-device dispatcher was added. Existing tool tests also preserve malformed acknowledgement, timeout/uncertain outcome and capability/mode rejection. The synthetic authority does not prove real Android permissions or human confirmation UX.

For all three benchmark candidates: remote fetch attempts = 0 and cloud port calls = 0. The evaluation runner rejects non-loopback HTTP destinations; the adapter independently rejects non-loopback settings and redirects; llama.cpp runs offline with local file paths. Chromium external HTTPS requests were blocked and its cloud stub was never invoked. This is bounded execution evidence and code-path validation, not a host-wide packet capture or a guarantee about independently modified clients.

An additional real `alex-cloud-chat` handler test used a synthetic authenticated identity and a denied authoritative reservation response. Both ordinary 0.02 and forged client 0.3 claims were rejected before the provider call, even with a fixture provider key configured: two HTTP 402 responses, zero provider requests. It tests the real handler with a database boundary double, not genuine Firebase authentication.

The actual local PostgreSQL path was tested separately: `scripts/test-local-spindle-cloud.mjs` reuses the unchanged 83-assertion MSS fixture transaction, verifies its correctly bound session and genuinely valid advanced ongoing clearance, then sets saved ordinary configuration to Spindle 0.02. `alex_reserve_my_cloud_vins` rejects it with SQLSTATE 42501 / `connected_mode_required`. All 86 assertions pass under the appropriate roles, with final rollback. This proves that even valid advanced security clearance does not override the saved intelligence mode. No migration or existing SQL fixture file was modified.

## 5. License verification and distribution limits

| Component | Evidence verified | Consequence |
|---|---|---|
| Qwen 0.5B and 1.5B GGUF | Actual LICENSE text from both pinned official repos; Apache License 2.0; identical license-text digest recorded | Retain applicable license/notices and review exact redistributed artifacts/dependencies. No model-specific special paid inference dependency was introduced. |
| SmolLM2 1.7B GGUF | Official pinned card declares `apache-2.0`; its upstream base-model card agrees. Neither inspected repo includes a standalone LICENSE file | Correct the broken link; retain declared provenance, provide appropriate license text/notices and complete distribution review before publishing. Do not claim a missing packaged license file was verified. |
| llama.cpp | MIT license fetched at exact runtime source commit | Retain copyright/license notice when distributing covered code. This evaluation did not redistribute it in the product. |
| Bundled LLVM OpenMP | Actual archive contains `LICENSE-LLVM-OpenMP`: Apache-2.0 with LLVM exceptions; digest recorded | Preserve that notice; root MIT does not replace dependencies' terms. |

Primary sources: [pinned runtime release](https://github.com/ggml-org/llama.cpp/releases/tag/b12977), [pinned MIT license](https://github.com/ggml-org/llama.cpp/blob/1579b02545274244eb159d204218d8dfab37baf0/LICENSE), [Qwen 0.5B license](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/blob/9217f5db79a29953eb74d5343926648285ec7e67/LICENSE), [Qwen 1.5B license](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/blob/91cad51170dc346986eccefdc2dd33a9da36ead9/LICENSE), [SmolLM2 GGUF declaration](https://huggingface.co/HuggingFaceTB/SmolLM2-1.7B-Instruct-GGUF/blob/2d4a76a30b4af41ecd395c35725ac11688d4cfe4/README.md), [pinned SmolLM2 base card](https://huggingface.co/HuggingFaceTB/SmolLM2-1.7B-Instruct/blob/31b70e2e869a7173562077fd711b654946d38674/README.md).

This verifies the published licensing evidence for the evaluated components. It is not a complete native product SBOM, audit of every linked dependency, legal opinion or blanket approval of speech/tokenizer/knowledge resources. No phone runtime build, model conversion or voice asset is approved merely by these findings. Catalog `approvedForPhoneDownload` and `androidPerformanceValidated` remain false for every model; the native runtime pin remains unset.

## 6. AIM package generation, regression validation and export release gate

Studio regression tests still build all three AIM mode variants with the real builder, validate both client/server manifest rules and round-trip ANTP framing/hashes. Legacy packages without AIM remain accepted; a changed/null/extra-field/mode-inconsistent AIM is rejected even after rehashing the package. Universal models remain excluded; only selected voice resources enter the data area. Synthetic package sizes remain 39,644 / 39,868 / 39,864 bytes, with AIM adding 2,424 / 2,634 / 2,633 bytes. The broader existing fixture remains 99,628 bytes. These are not real selected-voice transfer budgets.

Validation executed during this follow-up includes Studio's 35 self-checks, AIC/provisioning tests, MSS 66 source contracts plus admin source checks and 24 executable tests, actual offline inference, actual Chromium real-model preview, local mode-isolation SQL and the production build. Exact final automated counts and commands are recorded below. The validated migration definitions and existing SQL fixtures are unchanged.

| Final check | Actual result |
|---|---|
| Studio regressions | Authentication/module checks, 35 self-checks and 28 Node tests passed (19 AIC, eight provisioning, one new handler-boundary test). |
| MSS regressions | 66 source assertions, admin migration source checks and 24 executable tests passed. |
| Baseline SQL suites | Admin 18/18, MSS 83/83, account isolation 64/64, CAPTCHA integration 13/13: 178/178; every final rollback observed. |
| Additional mode-isolation SQL | Extended MSS run 86/86, including the original 83 plus three additional assertions; final rollback observed. Do not count the reused 83 twice as new coverage. |
| Actual model runs | 45/45 returned generated text; nine strict proposals, 21 AIC boundary checks; quality failures separately documented. |
| Chromium | Actual 0.5B model answer rendered through TestPanel/AIC; separately all five existing synthetic preview failure/isolation/cleanup checks passed. |
| Edge type checks | All ten entry points passed Deno check with --node-modules-dir=none and --no-lock. |
| Package/schema/build | Real legacy/current/tamper tests, generated artifact drift check, production build and git diff --check passed. Existing LF/CRLF informational warnings remain. |
| Cleanup | Loopback ports 5188 and 8189 refused connections after testing. No runtime or preview server left running. |

No live Firebase authentication, newly deployed official export, Android inference or physical firmware validation is included in these counts.

### Updated export handler: source ready, deliberately undeployed

The official export handler's old exact extension allowlist rejects AIM. A future release must deploy the backward-compatible `alex-mss-authorized-export` source together with its transitive `_shared/intelligence-manifest.ts` dependency before publishing the AIM-producing frontend. The shared validator is essential; copying only index.ts is insufficient. No database migration or new secret is required for this AIM allowlist change.

Future approved release sequence:

1. Preserve existing Firebase authentication, active-account/owner checks, MSS sessions, TOTP where applicable, idempotency, rate limits, binary framing, package/resource hashes and secret configuration. Keep server-side validation authoritative.
2. Package/type-check the handler and all transitive shared modules. Preserve existing `supabase/config.toml` authentication handling: this project uses `verify_jwt=false` at the Supabase gateway because the handler independently validates Firebase tokens. Do not replace that with unauthenticated access or a different auth provider.
3. After separate deployment approval, release the handler first through the existing Supabase workflow. No deployment command was executed by this task.
4. Verify on the deployed environment using an explicitly authorized test account: legacy package acceptance, valid AIM acceptance only after legitimate clearance, malformed/mode-inconsistent/tampered package rejection, ownership isolation and unchanged export limits. Then publish the matching frontend. Those live checks remain pending.
5. Keep the prior artifacts for rollback. An older handler can serve legacy frontend packages but will reject new AIM exports, so frontend/backend rollback must be coordinated.

For local official-export tests, restart the existing local Edge harness so it loads the new handler source. The browser benchmark's model server is unrelated to that harness and does not prove official export authorization. Actual signed-in Firebase export with the new handler has not been exercised in this follow-up.

## 7. Remaining firmware/phone dependencies

No firmware or smartphone files were read for implementation or modified in this follow-up. Claude's separate integration must implement the documented initialization contract using the current native link service, without replacing BLE, IR Vault, saved IR commands, calls/SMS, notifications, permissions or screens.

Remaining dependencies: firmware retention/exposure of full installed AIM; authenticated owner/device/phone pairing; authenticated configuration origin independent of plain SHA-256; durable revision/replay protection and resumable atomic synchronization; exact native ABI/API/runtime build; approved consented resource downloads, disk/memory arbitration and Android benchmarks; selected-voice-compatible native ASR/TTS; knowledge datasets and permitted retrieval providers. Current development-unverified ANTP ownership is not production proof. No physical transfer, playback, phone background, thermal, battery, call/IR/BLE or Android inference tests are claimed.

Memory remains on the future authorized phone and gated by confirmed transfer, verified authorized smartphone, configuration validation and local memory initialization. Transient benchmark conversation history never enables persistent memory. No private memory, API credential, MSS verification information or entitlement was added to AIM/ANTP.

## 8. Reproduction and cleanup

From `C:\Users\kizzc\malvin-ai` in PowerShell, with Node and existing local tooling:

```powershell
# About 2.7 GB; official pinned public artifacts, reused only after verification.
node scripts/prepare-local-inference.mjs --download
if ($LASTEXITCODE -ne 0) { throw 'Artifact preparation failed' }
# Extract into a new directory or verify all existing extracted files; no overwrite.
powershell.exe -NoProfile -NonInteractive -File scripts/verify-local-inference-runtime.ps1
if ($LASTEXITCODE -ne 0) { throw 'Runtime verification failed' }
node scripts/benchmark-local-inference.mjs --browser
if ($LASTEXITCODE -ne 0) { throw 'Inference evaluation failed; inspect local report' }
# Optional single-model run or smaller repeat count:
node scripts/benchmark-local-inference.mjs --resource qwen2.5-1.5b-instruct-q4-k-m --repeats 3

npm run test:studio
npm run test:mss
node scripts/test-local-spindle-cloud.mjs
npm run build
node scripts/generate-intelligence-contracts.mjs --check
git diff --check
```

The SQL script accesses only existing local `malvin-db-final`, requires its validated schema/pgTAP, and rolls back. It does not initialize, recreate or deploy a database. The benchmark requires free loopback ports 8189 (runtime) and 5188 (optional Chromium preview); do not stop another service to obtain them. The default browser check expects installed Windows Chrome; `CHROME_PATH` can select an existing executable. Do not run competing benchmark instances. Requests after runtime startup use local files/loopback only; downloads are a separate preparation step. Runtime logs and intermediate reports stay ignored. Models are retained for repeat evaluation; no unrelated files/containers were deleted.

## 9. Milestone 3 gate

The detailed proposal is `ALEX_AMI_MILESTONE_3_IMPLEMENTATION_PLAN.md`. It preserves the four lifecycle gates, owner/Ale-X namespace, configuration-update memory retention, Basic mode restrictions, no default cloud memory sharing and the strict Studio/native boundary. AMI has not been implemented. Await explicit approval of that plan and its open storage/consent/encryption decisions before starting Milestone 3.

## 10. Files changed in this follow-up

The repository already had extensive uncommitted changes from earlier work. This list describes this follow-up only:

| File | Reason |
|---|---|
| .gitignore | Keep local multi-GB runtime/models/transient evidence out of source control. |
| src/studio/intelligence/resources.ts | Replace SmolLM2's nonexistent LICENSE path with its pinned official license declaration. |
| docs/schemas/intelligence-resource-catalog-v1.json | Regenerate the corrected license reference. |
| scripts/local-inference-runtime.json | Pin official runtime archive, commit, version, byte count, SHA-256 and license. |
| scripts/prepare-local-inference.mjs | Explicit opt-in streamed, size/hash-verified public artifact downloads and license provenance; no inference/global installation. |
| scripts/verify-local-inference-runtime.ps1 | Safe extraction into a new directory or verification of all existing extracted bytes; refuse overwrite/mismatches. Uses .NET hashing to work when PowerShell module paths differ under Node. |
| scripts/benchmark-local-inference.mjs | Reusable actual sequential model/AIC benchmark, bounded loopback/offline runtime, strict proposals, test-only tool authority, memory/timing evidence and cleanup. |
| scripts/test-intelligence-preview.mjs | Add an explicit real-model Chromium mode while preserving the original five synthetic regression checks. |
| scripts/local-inference-boundaries.test.mjs | Real cloud handler regression proving reservation denial prevents provider calls despite forged client mode fields. |
| scripts/test-local-spindle-cloud.mjs | Three targeted local PostgreSQL mode-boundary checks appended in memory to the unchanged MSS transaction; 86-assertion plan and rollback validation. |
| package.json | Include the new handler-boundary regression in test:studio. |
| docs/benchmarks/milestone-2-desktop-inference.json | Sanitized raw actual benchmark evidence; synthetic prompts only. |
| docs/benchmarks/milestone-2-license-provenance.json | License/declaration sources and SHA-256 evidence, including bundled LLVM OpenMP. |
| docs/ALEX_SMARTPHONE_INTELLIGENCE_INTEGRATION.md | Update stale “inference pending” status and link the actual closure evidence; native limitations unchanged. |
| docs/ALEX_MILESTONE_2_CLOSURE_REPORT.md | This report and release/integration gates. |
| docs/ALEX_AMI_MILESTONE_3_IMPLEMENTATION_PLAN.md | Detailed proposed AMI sequence, boundaries, data/security model and test matrix; no implementation. |

Temporary evaluation scripts needed two harness corrections during development: a Node-inherited PowerShell module-path issue was removed by using .NET hashing, and SQL dollar quoting was preserved by using a function replacement instead of JavaScript replacement-string expansion. Final verification/runs passed; production SQL/authentication was not changed to accommodate those errors.
