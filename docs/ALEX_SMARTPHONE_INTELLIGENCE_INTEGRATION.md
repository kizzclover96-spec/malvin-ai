# Ale-X smartphone intelligence integration contract

Status: Studio implementation and future integration specification, 2026-12-06. Revised Milestone 2 only. The smartphone is independently developed; this document does not establish that its implementation or NeuralSpine firmware already supports these contracts. Milestone 3 has not started.

Desktop validation update: see `ALEX_MILESTONE_2_CLOSURE_REPORT.md` and `benchmarks/milestone-2-desktop-inference.json` for actual CPU inference and browser-preview results. The original interface tests used synthetic responses; the later evaluation additionally ran all three pinned models. Native, pairing and production-origin limitations below remain unchanged.

## 1. Ownership of responsibilities

Malvin Studio creates the identity and personalized configuration. NeuralSpine stores the installed ANTP and supported wearable resources. An authorized smartphone must retrieve that installed configuration, resolve approved universal resources locally and initialize compatible engines. Models, dictionaries and native libraries must never be copied into NeuralSpine to make this work.

Implemented in Studio:

- An additive, versioned `extensions.intelligenceManifest` (AIM), generated for every new ANTP.
- Shared closed runtime validation in Studio and the official export handler. Existing MSS export authorization, resource framing/hashes and rate limits remain in place.
- Existing portable AIC interfaces, mode routing and Studio preview; optional development-only loopback desktop inference adapter.
- Evaluation resource catalog with pinned upstream revisions, byte counts and hashes; a streaming local GGUF verifier. No automatic download implementation.

Future smartphone/firmware work:

- Authenticated installed-configuration retrieval, pairing/origin proof and durable replay protection.
- Native inference, download manager, signed/independently trusted catalog, memory, web, knowledge and speech adapters, plus Android benchmarks.
- Real native/physical end-to-end tests. Desktop HTTP tests are not Android inference tests.

Preserve the current native foreground link service, its BLE connection, IR Vault, saved IR commands, calls/SMS, notification forwarding, Android permission handling and existing screens. Reuse those services through adapters. Do not start a competing BLE service or replace the phone UI to consume AIM. Essential phone services remain independent of extended intelligence modes.

## 2. ANTP placement and compatibility

The binary format remains ANTP v1: 16-byte header, UTF-8 manifest padded to four-byte alignment, existing selected-voice resources, then a 32-byte SHA-256 trailer. No new USB/BLE message, characteristic, firmware parser or package format is implemented here. Existing manifest extension configuration version 2 and synchronization contract version 2 are preserved; their configuration field list now includes `intelligenceManifest`.

New placement:

```text
ANTP manifest
  aleXIdentity                          canonical identity, owner association, revision
  assistant                             canonical personalization and mode
  voiceManifest + resources              selected wearable recordings, unchanged
  extensions
    operationalPolicy                   existing routing/resource references
    configurationSync                   existing future retrieval contract
    memoryActivation                    existing four lifecycle gates
    intelligenceManifest                new AIM v1, references the fields above
```

Old ANTP without AIM remains valid in the Studio and official export validators. An AIM-aware phone must explicitly report legacy/no-extended-manifest status rather than invent a resource specification. Unknown required AIM/reader versions must be rejected before activation, leaving the last valid installation intact. AIM version 1 is closed: arbitrary extra keys, modified policies, wrong mode variants and alternate binding paths are rejected. Extensions require a reviewed schema version, not arbitrary fields in v1.

The export change is source-only and has not been deployed. A running older handler has an exact extension allowlist and will reject new AIM packages. Reload the local handler through the existing local harness when testing official export. A future release must update the backward-compatible export validator before publishing the AIM-producing frontend; do not deploy either as part of this task.

The current firmware consumer has not been changed or tested on hardware. Storing an optional JSON extension is not proof that firmware exposes the complete installed configuration to a phone. An implementation must preserve the extension, negotiate reader support and retrieve it intact before enabling extended intelligence. Existing hardware/storage checks still use reported usable free/max storage and supported codecs, not the ESP32's advertised 16 MB flash. AIM does not enable MP3 decoding or native speech synthesis.

The synthetic regression packages measure 39,644 bytes (Basic), 39,868 (0.02), and 39,864 (0.3); they include ten tiny synthetic PCM clips. AIM itself is respectively 2,424, 2,634 and 2,633 UTF-8 bytes. These are fixture measurements, not real voice-pack budgets. The broader existing Studio fixture is 99,628 bytes. Production sizes must be calculated from the actual serialized package and selected voice resources. The current developer voice library contains no complete `*-Voice` folders, so synthetic tests do not establish a transferable real voice pack.

## 3. Machine-readable schema and personalization bindings

Source of truth: `supabase/functions/_shared/intelligence-manifest.ts`.

- JSON Schema: `docs/schemas/alex-intelligence-manifest-v1.schema.json` (Draft 2020-12).
- Complete Spindle 0.02 example: `docs/examples/alex-intelligence-manifest-v1.json`.
- Evaluation catalog: `docs/schemas/intelligence-resource-catalog-v1.json`.

Regenerate with `node scripts/generate-intelligence-contracts.mjs`; check drift with the same command plus `--check`. The JSON Schema enumerates the three exact supported mode variants. Additionally run semantic validation against the enclosing `assistant.intelligenceModeId`; JSON Schema alone cannot establish that external equality.

Bindings are JSON Pointers relative to the enclosing ANTP manifest, never URLs, expressions or executable code. Resolve only the declared paths after validating the parent ANTP. Do not evaluate a binding as code or fetch it over the network.

| AIM binding | Existing canonical value |
|---|---|
| identity | `/aleXIdentity` |
| configurationRevision | `/aleXIdentity/configurationVersion` |
| role / roleDirectives | `/assistant/role`, `/assistant/role/offlineInstructions` |
| personality | `/assistant/personality` |
| communication | `/assistant/style`, `/assistant/speed`, `/assistant/language` |
| voice | `/assistant/voice` (pack ID and pack version) |
| mode | `/assistant/intelligenceModeId` |
| personalDirectives | `/assistant/intents`, `/assistant/rules` |
| enabledCapabilities | `/assistant/capabilities` |
| deviceControlPreferences | `/extensions/deviceControl` |
| resourceRequirements | `/extensions/operationalPolicy/smartphoneResources` |
| memoryActivation | `/extensions/memoryActivation` |
| synchronization | `/extensions/configurationSync` |

Names, owner IDs, personality text, role instructions, voice versions and configuration revisions are not copied into AIM. Profile/routine context remains in the existing assistant fields. Future native prompts may use validated relevant context; they must never treat personal directives or model output as platform authorization.

The complete example contains these principal controls (excerpt, not a replacement for the complete JSON file):

```json
{
  "schema": "malvin.ale-x-intelligence",
  "schemaVersion": 1,
  "minimumReaderVersion": 1,
  "runtime": { "interface": "alex.aic", "minimumVersion": "1.0.0", "phoneContractVersion": 1 },
  "localReasoning": {
    "enabled": true,
    "adapter": "gguf-local-inference",
    "minimumAdapterVersion": "1.0.0",
    "selection": "measured_device_compatibility",
    "candidateResourceIds": ["qwen2.5-0.5b-instruct-q4-k-m", "qwen2.5-1.5b-instruct-q4-k-m", "smollm2-1.7b-instruct-q4-k-m"],
    "modelRequiredForDeterministicCommands": false
  },
  "cloud": { "requested": false, "authorization": "separate_backend_authorization" }
}
```

Other v1 fields explicitly specify bounded future web access (five results, three pages, 15 seconds, one retry, attribution, no personal-memory queries), private memory categories, inspectable adaptive suggestions, knowledge schemas, selected-voice continuity and independently approved resource catalogs. Those settings describe requirements; they do not install the respective engines.

Runtime/adapter minimums and catalog/artifact versions serve different purposes. `1.0.0` runtime and adapter versions are integration contract targets, not claims about a released native app. Package version, configuration revision, AIM schema, catalog version, artifact version, upstream model revision and native ABI must be checked independently. The 13 existing operational resource references remain unchanged. Exact licensed dictionary/knowledge/embedding/ASR/TTS artifacts are not selected yet; their resource availability must be reported honestly.

## 4. Future initialization and synchronization

This is a protocol requirement, not an already implemented wire protocol. Coordinate the actual BLE/firmware implementation separately; do not infer new messages from these operation names.

1. Connect through the existing native link service; negotiate protocol/schema/reader capabilities without exposing personal configuration to an unauthorized peer.
2. Verify an authorized pairing bound to the NeuralSpine device, Ale-X identity, owner and current phone. BLE bonding alone is insufficient. Verify possession of authorized device/phone credentials using a reviewed authenticated challenge-response protocol.
3. Retrieve an authenticated descriptor of the installed Ale-X identity, owner binding, configuration revision, manifest/package length and digest. Verify the origin proof with an independently established trust root.
4. Retrieve the installed manifest and required wearable metadata through the authenticated encrypted channel. Verify framing, all applicable hashes, closed schemas, canonical bindings and mode consistency. Do not use cached Studio configuration as proof of what is installed.
5. Inspect the phone's content-addressed resource inventory and native runtime/ABI support. Resolve candidate references exclusively through an app-approved catalog; a manifest cannot supply arbitrary executable/download URLs.
6. Select a compatible resource profile based on measured available memory, storage, OS/ABI, thermal and concurrent link/audio requirements. Show actual download bytes and staging/replacement storage needs; obtain consent before downloads.
7. Download only missing approved resources directly to app-private phone storage, with bounded retries/resume and network controls. Verify expected length, hash, licensing provenance and runtime compatibility before atomically installing them.
8. Initialize the appropriate engines. Keep unsupported/failed engines unavailable without blocking permitted deterministic/essential services. Never silently enable cloud because a local model is missing.
9. Initialize or restore the owner-and-assistant-scoped local memory only after all four lifecycle gates below. An existing user's memory must not be reinitialized on each synchronization.
10. Atomically activate the verified configuration and report actual per-engine readiness. A manifest alone is not a successful activation receipt.

Every future synchronization session must bind a fresh nonce, transfer ID, owner, Ale-X ID, device, phone, immutable package digest/length, revision and expiry into its authenticated transcript. Persist the highest accepted revision and digest per authorized ownership epoch. Same revision/same digest is idempotent; same revision/different digest is a conflict. Lower revisions must be rejected unless a separately approved rollback workflow exists. Timestamps alone are not replay protection.

Staged chunks must bind offset/length and digest to that transcript. Bound total size, offsets, chunk counts and timeout. Resume only the identical authenticated transfer descriptor with the same digest/revision; discard corrupt or conflicting staging. Validate the final digest before atomic commit. Do not partially mutate live configuration or delete the previous good installation after interruption. Return an explicit verified commit receipt; reconnect and inspect installed revision/digest if the receipt is lost.

For a configuration-only update, preserve Ale-X ID and owner binding, increment the existing configuration revision, validate again and reuse resources whose exact content identities remain compatible. Do not redownload a model for personality/role/voice-preference changes when its model artifact is unchanged. Release engines safely before replacing their backing resources. Voice switching changes the selected pack; never mix recordings from packs or silently substitute an unrelated synthesis voice.

Ownership transfer requires explicit approval, revocation of previous phone authorization and a new authorization epoch. Existing memory remains inaccessible to another owner; do not rekey, expose or delete it merely because a different owner appears in an incoming JSON document. Recovery/wipe/approved transfer must use a separately authenticated process.

### Present origin-verification limitation

Current ANTP SHA-256 detects corruption, not who created the package. The official export handler authorizes an authenticated Studio request and returns validated bytes; it does not sign a portable package-origin attestation. Current package ownership is explicitly `development_unverified` with a `dev-...` owner ID and `smartphoneAuthorizationStatus: not_authorized`. A phone must not equate that with a verified Firebase owner or accept a rewrite of those fields as proof.

Production acceptance therefore remains blocked on a reviewed package/device-origin and owner-binding trust mechanism plus authenticated firmware retrieval. Keep those trust credentials out of AIM. Do not reuse MSS verification data, Firebase tokens or backend secrets as package fields. This task does not implement a signing scheme, change pairing or resolve these prior gaps.

## 5. Runtime interfaces and engine contracts

Use the existing TypeScript definitions in `src/studio/aic/types.ts`, `core.ts` and `tools.ts` as the executable Studio contract. A native implementation may mirror them in its own language; running an Android foreground service cannot depend on a WebView remaining alive.

- `AicRequest`: bounded request ID, input source, task, text/sensors/status, optional transient history and explicit cloud request. Supported sources: text, voice, sensor, phone, schedule, routine, external.
- `RuntimeContext`: trusted owner/Ale-X scope, mode, capabilities, connectivity, consent and named memory gates. Obtain it from validated installation and live host authority, not model text or request-supplied identity.
- `EnginePort`: `(EngineQuery, AbortSignal) -> EngineReply | null`, bounded text/confidence and explicit unavailability. Local reasoning additionally accepts optional transient history. Cloud usage is returned only from validated backend results.
- `AicResult`: request ID, status, selected layer, reply, confidence, optional error code and verified usage/acknowledgement. Distinguish answered/denied/unavailable/failed/cancelled/indeterminate.
- `ToolRegistry`: registered operation IDs and schemas, mode/capability checks, live permission, request-bound confirmation, validated destination acknowledgement. Generated prose never executes a tool. An unknown/timed-out mutation remains uncertain and must not be automatically repeated.

Future native host adapters must supply:

| Interface responsibility | Required behavior |
|---|---|
| Installed configuration repository | Authorized retrieval, origin/schema/hash/revision validation, atomic activation |
| Resource inventory/manager | Independently trusted catalog, consent, size/hash/license checks, bounded staged installation, reuse/eviction |
| Native local inference | Pinned runtime build, model/ABI validation, bounded context/generation, cancellation, safe unloading and memory-pressure recovery |
| Knowledge/web | Separate licensed data/providers, bounded retrieval and source attribution; external content is untrusted data |
| Memory | Owner isolation, lifecycle gates, explicit correction/deletion/export/retention; no automatic configuration-update wipe |
| Speech | Authorized microphone, offline compatibility, selected-voice mapping, truthful audio readiness, concurrent resource arbitration |
| Native tools | Existing phone service/OS permission checks, confirmation, durable idempotency and actual results |

Never expose an arbitrary native method dispatcher, file path loader, shell or unrestricted network fetch through model output. Durable mutation deduplication belongs at the destination; the current AIC journal is in-memory and scoped to a core instance.

### Mode enforcement

| Mode | Supported routing |
|---|---|
| Basic | Existing supported NeuralSpine/deterministic operations. No advanced local/web/memory/cloud inference routes. Essential authorized BLE/sync/sensors/telephone/SMS/emergency services remain available. |
| Spindle 0.02 | Deterministic plus available phone-local intelligence; permitted future web retrieval when online. Zero AI-cloud fallback, including errors/resource absence. |
| Spindle 0.3 | Same local-first path; cloud only with explicit request/consent, connectivity and separate backend eligibility/Vin authorization. |

Do not move MSS clearance, CAPTCHA, MAV, MPC, TOTP, admin records, session credentials or entitlements into the manifest or phone. They remain Studio/backend concerns. Cloud authorization is a separate backend boundary; AIM's selected mode is ordinary configuration, not a bearer entitlement. Do not introduce recurring MSS activation checks for an already installed offline assistant. Local Vin policies/benchmarks and Cloud Vin allocations are unchanged.

## 6. Resource evaluation and desktop preview

The catalog contains evaluation definitions, all `approvedForPhoneDownload: false`. Exact artifact metadata was read from the official repositories, not guessed from parameter counts:

| Resource ID | Artifact bytes | License metadata | Selection status |
|---|---:|---|---|
| qwen2.5-0.5b-instruct-q4-k-m | 491,400,032 | Apache-2.0 | Lightweight evaluation candidate |
| qwen2.5-1.5b-instruct-q4-k-m | 1,117,320,736 | Apache-2.0 | Initial standard evaluation candidate |
| smollm2-1.7b-instruct-q4-k-m | 1,055,609,536 | Apache-2.0 | Alternative evaluation candidate |

Exact SHA-256, upstream commit, filename and immutable download URL are in the catalog. Publisher metadata is provenance, not an independently authenticated catalog. Subsequent Studio validation downloaded and verified the three artifacts and ran actual inference with a pinned Windows CPU runtime; see the closure report. They were not redistributed in the product. A synthetic `GGUF` header test alone is not a valid model-loading test. Android download approval stays false until a pinned native runtime, compatibility/license inventory, distribution review and target-device tests exist.

Primary sources: [Qwen 0.5B GGUF](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF), [Qwen 1.5B GGUF](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF), [SmolLM2 GGUF](https://huggingface.co/HuggingFaceTB/SmolLM2-1.7B-Instruct-GGUF), [llama.cpp license](https://github.com/ggml-org/llama.cpp/blob/master/LICENSE), [Android build guidance](https://github.com/ggml-org/llama.cpp/blob/master/docs/android.md), [server interface](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md).

The candidate model licenses and llama.cpp's MIT license require review of notices, conversions, tokenizer assets and dependencies for the exact distributed build. No third-party voice or knowledge asset is implicitly licensed by these model entries. API 28/ARM64 is a candidate evaluation profile, not a newly imposed application-wide minimum. Do not remove existing phone support for lower API levels just to load a model.

Phone peak memory exceeds artifact size: KV cache, work buffers, native heaps, speech, the foreground BLE service and UI all count. Benchmark a bounded context first, cold load/first-token/sustained latency, accuracy, languages, low-memory cancellation, thermal/drain and concurrent audio/link operations. Do not claim desktop throughput as Android performance. Free disk must cover downloads, staging, the old artifact until commit, indexes and other phone resources. Do not bundle gigabytes into the base APK.

### Optional developer desktop evaluation

The initial environment had no discovered runtime/model. The closure evaluation now keeps a verified local runtime and models in ignored `.local/intelligence-eval/`, without global installation. Reproduce the pinned evaluation with `node scripts/prepare-local-inference.mjs --download`, `powershell.exe -NoProfile -File scripts/verify-local-inference-runtime.ps1`, then `node scripts/benchmark-local-inference.mjs --browser`. Downloads total about 2.7 GB; no service is left running after the benchmark. For an interactive preview with a separately reviewed runtime and catalog-matching file:

```powershell
node scripts/check-intelligence-resource.mjs qwen2.5-1.5b-instruct-q4-k-m 'C:\path\qwen2.5-1.5b-instruct-q4_k_m.gguf'
# Run the reviewed local runtime in a separate terminal; explicitly bind loopback.
llama-server.exe --model 'C:\path\qwen2.5-1.5b-instruct-q4_k_m.gguf' --alias qwen2.5-1.5b-instruct-q4-k-m --host 127.0.0.1 --port 8080 --ctx-size 2048
# Set only in the Studio development terminal, then restart Vite.
$env:VITE_ALEX_LOCAL_REASONING_URL = 'http://127.0.0.1:8080'
$env:VITE_ALEX_LOCAL_MODEL_ID = 'qwen2.5-1.5b-instruct-q4-k-m'
npm run dev
```

Use an explicitly permitted local browser origin in the chosen server's CORS settings if required; do not expose the inference server to the LAN. Inspect ordinary Studio preview replies tagged `local_reasoning`. Models must use the exact catalog alias. `/v1/models` verifies the reported alias, not file identity; the separate local file verifier checks bytes before loading. A dishonest local runtime can still lie about the file it loaded.

The adapter accepts only HTTP loopback literals, rejects redirects/non-root URLs/credentials, checks the model list and bounds JSON responses at 256 KiB. It sends at most six prior messages plus current input, a bounded system instruction, 256 output tokens and no tool definitions. Tool-call responses and malformed/oversized text are rejected. It has a 15-second I/O deadline; the existing AIC outer timeout can be shorter (normally eight seconds). Timeout/cancellation does not imply model success. Configure resources to meet the current preview deadline rather than treating cold-load timeout as successful inference.

Only development builds with the explicit URL enable this adapter. Production builds omit its activation path. It is an optional desktop preview, not a phone HTTP dependency. Studio transient conversation lines are not persisted phone memory and do not satisfy lifecycle gates. Browser speech preview is not proof of offline native ASR or matching selected-voice dynamic TTS. Existing prerecorded voice resources remain unchanged.

## 7. Memory lifecycle

No private conversation database, embedding index or Milestone 3 memory engine is implemented here. The four named existing gates must all be satisfied: confirmed configuration transfer, verified authorized smartphone, validated configuration, local memory initialized. Unrelated flags, a successful browser preview or BLE bonding cannot substitute.

Future storage must scope data and encryption to the verified owner/Ale-X identity, preserve compatible memory across configuration revisions and prevent cross-owner reads. Treat working context, episodic events, semantic facts, procedures and external knowledge as distinct categories; inferred observations are not confirmed facts. Offer inspection, correction, disable/delete/export, retention and explicit confirmation for destructive operations. Suggestions never grant permissions or create routines automatically. Resource caches and local reasoning weights are not personal memories and should be reusable independently.

## 8. Errors and safe failure

Existing AIC errors include `INVALID_REQUEST`, `INVALID_MODE`, `BASIC_MODE_RESTRICTION`, `CLOUD_MODE_RESTRICTION`, `CLOUD_CONSENT_REQUIRED`, `MEMORY_NOT_INITIALIZED`, `RESOURCE_NOT_INSTALLED`, `LOCAL_REASONING_NOT_INSTALLED`, `LOCAL_REASONING_UNAVAILABLE`, `INVALID_ENGINE_RESULT`, `OFFLINE`, `CANCELLED`, `TIMEOUT`, `REQUEST_ID_CONFLICT`, `ENGINE_FAILED` and tool errors. Preserve explicit denied/unavailable/indeterminate outcomes. A failed ordinary desktop inference reports `LOCAL_REASONING_UNAVAILABLE`; no automatic cloud retry occurs.

Proposed future initialization error vocabulary, not implemented wire responses:

| Error | Required response |
|---|---|
| PAIRING_UNAUTHORIZED / CONFIG_ORIGIN_UNVERIFIED | Deny configuration disclosure/activation; require verified authorization |
| AIM_UNSUPPORTED_VERSION / AIM_BINDING_INVALID | Reject without changing current configuration |
| CONFIG_REPLAY / CONFIG_REVISION_CONFLICT | Reject and reconcile installed authenticated descriptor |
| TRANSFER_INTERRUPTED / CONFIG_INTEGRITY_FAILED | Preserve active configuration; resume only matching verified staging |
| RESOURCE_NOT_APPROVED / RESOURCE_UNAVAILABLE | Do not download; expose unavailable engine and consent/options |
| RESOURCE_STORAGE_INSUFFICIENT / RESOURCE_INTEGRITY_FAILED | Reject staged install; preserve usable prior resources |
| RUNTIME_INCOMPATIBLE / MODEL_LOAD_FAILED | Keep engine unavailable; retain essential services |
| MEMORY_GATES_PENDING / OWNER_SCOPE_MISMATCH | Deny personal-memory access; never replace the owner namespace |

Sanitize diagnostic output. No private prompts, memories, full tokens, secrets or contact assignments in logs. Provide retry/cancel and accurate partial readiness rather than a blanket success banner.

## 9. Integration acceptance tests for the independently developed phone

Required future tests include valid/legacy/unknown AIM versions; missing or changed bindings; mismatched mode; tampered package/resources; forged origin; unauthorized/revoked pairing; wrong owner/device/phone; old revisions, same-revision conflicts, reconnect/replay; interrupted/chunk-corrupt transfers and lost commit receipt; consent denial; disk exhaustion; download resume and wrong hashes; unsupported ABI/API; native loading failure/cancellation; offline startup using cached resources; resource reuse and memory retention after role/personality updates; owner switch isolation; all four memory gates; Basic/0.02 cloud rejection; 0.3 backend denial/exhaustion; wrong voice/missing speech resources; untrusted retrieval/model tool injection; actual permission/confirmation/acknowledgement/idempotency boundaries.

Run the preservation suite on actual Android devices: foreground/background link continuity, BLE reconnect, IR Vault and saved commands, phone/SMS/notifications, permission denial/revocation, existing screens, sensors/emergency and essential Basic services. Test low-memory/thermal/OS-kill recovery and ensure inference cannot starve the link or audio. Establish a minimum-device benchmark matrix. These tests are not claimed completed by Studio's tests.

Studio commands for the implemented portion:

```powershell
npm run test:studio
npm run test:mss
npm run build
node scripts/test-intelligence-preview.mjs
node scripts/generate-intelligence-contracts.mjs --check
git diff --check
# Deno installed on PATH, from repository root:
Get-ChildItem supabase/functions -Directory | Where-Object { Test-Path (Join-Path $_.FullName 'index.ts') } | ForEach-Object {
  deno check --no-lock --node-modules-dir=none (Join-Path $_.FullName 'index.ts')
  if ($LASTEXITCODE -ne 0) { throw "Deno check failed: $($_.Name)" }
}
```

The optional preview browser test uses installed Chrome (`CHROME_PATH` can override its Windows default), an isolated temporary profile and loopback port 5188. It mounts the actual TestPanel with synthetic configuration and HTTP responses. It verifies UI dispatch, deterministic priority, visible runtime failure, Basic mode isolation and pending-request cleanup. It does not load a model or test genuine Firebase authentication.

No migrations, SQL permissions, firmware, smartphone files, cloud allocations, authentication architecture, production resources or signing keys were changed by this update. Do not proceed to Milestone 3 without approval.
