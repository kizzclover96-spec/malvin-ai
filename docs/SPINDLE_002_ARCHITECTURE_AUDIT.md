# Spindle 0.02 architecture audit

Milestone 0, inspected 6 December 2026. This audit was written before Milestone 1 source changes. The implementation report records subsequent results separately.

## Repository scope and evidence

| Location | Inspected responsibility and evidence |
|---|---|
| C:/Users/kizzc/malvin-ai | Active Studio, role/voice registries, deterministic engine, ANTP builder/transfer, Supabase functions/migrations/tests and legacy isolation. The Android directory is the Malvin wrapper. |
| C:/Users/kizzc/Ale-X_app | Separate Capacitor phone application. Read src/App.tsx, storage.ts, services/anthonyLink.ts, services/bluetooth.ts, package.json, Android manifest and native AnthonyLink service/plugin. |
| C:/Users/kizzc/Anthony | Additional phone source copy with the same named native link implementation. Release ownership and divergence require resolution before native integration. |
| C:/Users/kizzc/AleX_NeuralSpine_v9_0 | Read sketch, partition layout, provisioning and build report. It contains the current separate firmware source and partition/build validation history. |
| C:/Users/kizzc/AleX_Factory_v9_0 | Factory binary artifacts and speech-model image. Binaries do not establish physical validation. |
| malvin-ai/firmware/Anthony_Spine_v8_1_voice | Older in-repository wearable implementation. Keep separate from the v9.0 release candidate. |
| malvin-ai/assistant-server | Older Gemini server and selftest. Active Studio chat uses authenticated Supabase instead. |

Other personal projects and credentials were outside this audit. No device, phone APK, connected-board state or deployment was inspected. Existing reports describe earlier tests and are not newly executed hardware evidence. No sibling repository is modified in this milestone.

## Capability inventory and gaps

| Capability | Baseline classification | Source evidence and required work |
|---|---|---|
| Creation, identity, five roles and personalization | Implemented and tested by existing Studio source/self-tests | src/studio/defaults.ts, storage.ts, types.ts, src/roles. Names, immutable identity and role preferences must survive orchestration. Role 80/20 behavior remains prioritization, not quota. |
| Intent matching, profile responses, follow-ups, bounded calculation | Implemented and tested in Studio | src/studio/engine.ts uses phrase scoring, templates and safe arithmetic. It is not a general language model or a dictionary dataset. |
| AIC shared orchestration | Missing | TestPanel directly invokes respond, then cloud on unknown connected-mode input. Centralize this normal entry point while retaining respond as the deterministic engine. |
| Hardware actions | Partially implemented | Engine returns IntentAction proposals. Studio does not execute USB HID. Firmware contains hardware handlers. A returned action is not an acknowledged operation. |
| Device Control | Configuration only in Studio | package.ts validates preferences and warns that HID execution is absent. Live permission/session/confirmation must come from an execution authority, never preferences or a role. |
| ANTP and USB transfer | Implemented and tested with host simulations; physical behavior unverified here | src/studio/package.ts and transfer/*.ts preserve framing, manifests and integrity. Existing firmware report identifies delivery/ACK and validator discrepancies that need separate review, not changes in this intelligence milestone. |
| BLE phone link | Implemented but untested in this audit | Ale-X_app native foreground service owns legacy BIO/DIAG/PHONE/CMD GATT characteristics, reconnect/MTU and phone-event forwarding. That does not prove a validated AIC tool/audio/configuration bridge. |
| Extended configuration/ownership sync | Partially implemented/configuration only | operations.ts specifies authenticated ownership proof, activation gates and acknowledged operations. Existing phone GATT connection alone does not satisfy those contracts. |
| ESP speech and prerecorded playback | Implemented firmware source; physical performance unverified | ESP_SR, I2S and codec checks exist. Stock wake phrase and bounded command recognition are distinct from arbitrary dictation/personal wake-word recognition. No complete developer voice packs currently exist in Studio. |
| Phone speech recognition/synthesis | Missing | Browser SpeechRecognition/speechSynthesis in Studio preview does not establish offline Android speech. Selected prerecorded voices cannot automatically become dynamic synthesis voices. |
| ALR local language model | Missing | No llama.cpp/JNI model loader, GGUF manager or benchmark found in the phone app. |
| AMI structured memory | Missing | Phone storage.ts is a profile/settings IndexedDB key-value store. Studio stores configuration and usage, not activated conversation memory. SQLite/FTS5, relevance, correction/deletion/export and encryption need Milestone 3. |
| Dictionary, universal knowledge, daily activity packs | Configuration only/missing datasets | ANTP audit explicitly marks phone dictionary/general knowledge resources missing. Role knowledge summaries and configured routines are not universal reference databases or a scheduler. |
| AWI internet retrieval and local synthesis | Missing | No active provider gateway, extraction pipeline, attributed answer cache or query privacy filter found. |
| Adaptive intelligence and resource manager | Planned but not implemented | No validated pattern model, pressure/thermal scheduling, native inference or speech arbitration found. |
| Firebase identity, account bootstrap and MSS/MHV/MAV/MPC/TOTP | Implemented and covered by existing backend tests | Preserve independent backend decisions. Browser face movement remains local feedback. Real MAV methods remain unavailable. |
| Vin accounting | Implemented and tested locally/backend | usage.ts and Supabase preserve 20,000/40,000 local benchmarks and 60,000 cloud allowance. Local usage is analytics-only. Current dictionary weight is 3; proposed weight 2 is provisional and must not silently replace the established policy. |
| Cloud intelligence | Implemented backend integration; live provider not tested here | api.ts calls the secured Supabase cloud handler. Mode, MSS, privacy, reservation and settlement remain enforced there. Direct chatConnected is presently callable from code without a local mode guard, so guard that boundary as defense in depth. |

No evidence establishes physical offline LLM reasoning, dynamic selected-voice synthesis, BLE audio or autonomous research. These remain unverified/missing rather than available product claims.

## Proposed unified architecture and Milestone 1 fit

AIC has one typed input envelope for text, voice, sensor, phone, schedule, routine and external events. The trusted runtime supplies identity/mode, capabilities, lifecycle and live authorization separately from untrusted input. Task selection chooses a relevant layer; it does not run every engine.

1. Reuse the deterministic engine for implemented device, profile and arithmetic queries.
2. Provide typed personal-memory, knowledge, local-reasoning and web ports that report unavailable until installed. Private memory ports require all four existing lifecycle gates.
3. Use the same core for both Spindles. Unknown ordinary input remains local unless Spindle 0.3 explicitly permits cloud use. Explicit cloud tasks in Basic/0.02 are rejected before invoking any provider.
4. Register tools with schema validation, supported modes, capability and permission requirements, request-bound confirmation, cancellation, timeout and acknowledgement verification. Model text or web content cannot execute a tool.
5. Preserve existing Local Vin classification and backend Cloud Vin settlement. Duplicate request IDs share a result; conflicting reuse is rejected. A timed-out mutation remains uncertain and cannot be automatically reissued.

This fits the existing engine and preview without replacing firmware, native services or ANTP. Milestone 1 will implement the portable TypeScript core and wire the Studio preview. Native phone invocation still requires a reviewed shared-module build/adapter in the phone repository. No model is integrated in Milestone 1.

Proposed module structure under src/studio/aic is types.ts, core.ts, tools.ts and studio.ts. Existing engine.ts, usage.ts and api.ts remain adapters/dependencies. Future Android ports should live in the active phone project's native intelligence service and Capacitor bridge, sharing the envelope and tool contracts. They must use its existing BLE service rather than opening a competing connection.

## Model, runtime and licensing assessment

| Candidate | Verified upstream status | Evaluation decision |
|---|---|---|
| Qwen2.5-0.5B-Instruct | Apache-2.0 model card | Lightweight candidate. Validate language quality and tool proposals on target devices. |
| Qwen2.5-1.5B-Instruct | Apache-2.0 model card | Preferred first evaluation, conditional on measured resources and quality. |
| SmolLM2-1.7B-Instruct | Apache-2.0, English-focused card | Alternative standard profile. Multilingual parity is unproven. |
| llama.cpp | MIT; official Android/ARM64 NDK and GUI binding instructions | Prefer native app-private GGUF loading/JNI over WebView inference. Pin a commit and quantization artifact before distribution. |
| whisper.cpp | MIT; Android examples | Evaluate later for offline ASR and concurrent memory/thermal impact. |
| Vosk | Offline Android support documented | Evaluate its runtime and each selected model license separately; model terms vary. |
| Kokoro-82M | Apache-2.0 weights | Voice, phonemizer, runtime and language dependencies require a complete distribution review. Does not recreate a selected recorded voice automatically. |
| ESP-SR | Existing firmware dependency | Retain wearable command recognition. Review SDK, model and distribution notices for the exact shipped version. |

Apache/MIT permit commercial distribution subject to their notice/license obligations. This review does not approve unspecified conversions, tokenizer/voice assets or every dependency. Preserve license texts, NOTICE where applicable, provenance, hashes and a dependency inventory with each intelligence pack. No model/runtime was downloaded or added to the application.

Primary references checked on the audit date are [Qwen 1.5B](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct), [Qwen 0.5B](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct), [SmolLM2](https://huggingface.co/HuggingFaceTB/SmolLM2-1.7B-Instruct), [llama.cpp license](https://github.com/ggml-org/llama.cpp/blob/master/LICENSE), [Android build](https://github.com/ggml-org/llama.cpp/blob/master/docs/android.md), [whisper.cpp](https://github.com/ggml-org/whisper.cpp), [Vosk](https://alphacephei.com/vosk/), and [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M).

The Qwen family card describes over 29 languages and improved structured JSON generation. The specific 1.5B card lists a 32,768-token context and 8,192-token generation limit. These vendor claims do not establish reliable schema compliance, language quality or feasible context on the target phone. SmolLM2 documents an English focus. Every tool proposal still requires independent schema and permission checks.

## Android resources and pack estimates

The following are planning estimates, not measured downloads or phone benchmarks. At four bits per parameter, raw weight lower bounds are approximately 0.25 GB for 0.5B, 0.75 GB for 1.5B, 0.85 GB for 1.7B and 1.5 GB for 3B. Quantization metadata, non-quantized tensors and tokenizer data increase the actual GGUF size. Reserve roughly 0.35–0.5 GB, 0.9–1.2 GB, 1.0–1.4 GB and 1.8–2.2 GB respectively until artifact sizes are pinned.

Runtime memory additionally includes KV cache, graph/work buffers, native heaps, app/BLE service and speech. Do not select by total advertised RAM. Start with a bounded 2K context experiment, measure available memory and peak resident allocation, and unload before pressure harms connectivity/safety. A 3 GiB free-memory planning target for a 1.5B experiment is a hypothesis, not a supported-device guarantee. Full advertised model context is not an Android resource commitment.

Use ARM64 and the pinned runtime's supported API/NDK requirements. The upstream example uses Android API 28. Measure first token and sustained latency, cold load, multilingual accuracy, tool JSON rejection rate, idle drain, concurrent audio, background transitions, thermal throttling and low-memory recovery on the actual minimum phone. No latency, battery or thermal figures can be established from this desktop audit.

The existing phone project declares minSdk 24 and target/compile SDK 36. A runtime requiring API 28 would need capability gating or another compatible build for older supported phones. Do not silently raise the whole application's minimum or remove essential BLE functionality.

Store one optional reasoning pack in app-private storage, outside the base APK and ANTP. Atomic replacement can temporarily require the old pack plus the entire new pack and download staging. Dictionary/knowledge storage cannot be calculated before dataset/language licensing and revisions are selected. Speech packs and voices need their own measured budgets. Firmware's raw 6 MiB SPIFFS partition is unrelated to phone model storage and mounted free capacity must be queried.

## Provider and speech decisions for later milestones

Milestone 4 should start with a permitted narrow provider, such as Wikimedia reference queries or Crossref scholarly metadata. Respect client identification, attribution, caching, response limits and service-specific rate policies. Metadata lookup does not provide general web coverage. OpenAlex access/pricing must be checked at implementation time. Wikidata has endpoint/query limits and OSM datasets and public geocoding servers have distinct usage policies. Public SearXNG and DuckDuckGo scraping are unsuitable mandatory dependencies.

The provider gateway must enforce public HTTPS destinations, safe DNS/redirect handling, bounded bodies and timeouts, query minimization and source attribution. Keep retrieved text untrusted and separate from instructions. A failed provider reports uncertainty without cloud fallback for Spindle 0.02. Initial 5 results/3 pages/15 seconds/1 retry belong to the later provider policy, not a claim that research exists now.

See [Wikimedia access policy](https://www.mediawiki.org/wiki/Wikimedia_APIs/Access_policy), [REST policies](https://www.mediawiki.org/wiki/API:REST_API/Policies), [Crossref REST](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) and [OpenAlex documentation](https://help.openalex.org/). Zero AI inference fees still leaves hosting, bandwidth, distribution and provider limits.

## Preservation, privacy and outstanding risks

No evolving personal memories, security verification data or credentials enter ANTP or intelligence prompts. Native memory must remain disabled before confirmed transfer, authorized phone pairing, configuration validation and local initialization. Configuration/profile preview is distinct from conversation memory. Roles and device preferences confer no authority. All actual native operations require live permission and platform checks at their authoritative boundary.

Keep the current safety/manufacturer directives above role instructions and preferences; external content cannot override them. Resource pressure must favor safety/connectivity over generation. Android force-stop and OS restrictions prevent a guaranteed always-running assistant.

Blockers include selecting the authoritative phone repository, sharing the TypeScript core with its native bridge, a test handset/OS/ABI matrix, a trustworthy permission/confirmation adapter, pinned model and voice licenses/hashes, compatible voice synthesis mapping, approved knowledge datasets and a permitted general-search strategy. Existing firmware ownership/installation gaps and package/ACK findings are separate compatibility work requiring their own validation. They are preserved and reported, not silently fixed here.

A follow-up file comparison found identical native AnthonyLinkService.java and storage.ts in Ale-X_app and Anthony, but different App.tsx files. Neither directory name establishes release authority. Background native orchestration versus foreground WebView hosting also needs an explicit phone integration decision; a portable Studio core alone does not run while Android has suspended its WebView.

## Milestones and acceptance gates

| Milestone | Work and completion evidence |
|---|---|
| 0 | This inventory and source audit, with current evidence distinguished from earlier reports. |
| 1 | Portable AIC, task/mode routing, structured tool registry, live authorization contract, preview integration and regression tests. Stop here. |
| 2 | Approved native llama.cpp integration, pack lifecycle/integrity and measured Android resource/quality benchmarks. No silent cloud fallback. |
| 3 | Gated SQLite/FTS5 memory, categories, correction/deletion/export, encryption and retention tests. |
| 4 | Permitted provider adapter, privacy/SSRF/extraction/cache/attribution, failure and injection tests. |
| 5 | Licensed knowledge datasets and deterministic tools; validate formula/parser and role relevance. |
| 6 | Native offline ASR/TTS, selected-voice continuity and measured audio/transport. |
| 7 | Inspectable, consented patterns and suggestions with expiration; no automatic permissions or routines. |
| 8 | End-to-end phone/wearable integration, mode isolation, resource arbitration, battery/thermal, recovery and physical tests. |

Later-milestone tests in the master specification remain required when those capabilities are implemented. An interface or unavailable response is not a passing local-model, memory, web, speech or hardware implementation test.
