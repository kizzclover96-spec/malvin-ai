# AISDK 0.8.0 specification

2026-12-07. Source entry: `src/studio/aisdk/index.ts`. Descriptor: `docs/schemas/alex-aisdk-v1.json`. Reusable source structure/neutral ESM closure, **not an npm publication or Android binary**. Project licensing applies; no new public license is asserted.

| Area | Source / interface | Portability and host boundary |
|---|---|---|
| Routing/operations | `aic/core.ts`, `aic/tools.ts` | Direct reusable TS logic; host authorizes/executes tools and persists receipts |
| Essential deterministic engine | exported `respondDeterministically`, `evaluateRules` | Pure supported commands/math/proposals; no hardware execution |
| ACD policy | existing operational, emergency and honesty/no-fabrication rules | Structural enforcement and normative policy; not a new omniscient semantic safety engine |
| Local reasoning | `EnginePorts.localReasoning` | Native model execution required; desktop adapter excluded |
| AMI | `ami/*`, `AmiStore`, `AmiAuthority`, `NativeAmiProvider` | Reuse domain/validation; native encrypted storage/key/index lifecycle required |
| AWI | `awi/*`, `JsonTransport`, `WebAuthority`, `NativeWebHost` | Reuse provider/extraction/cache policy; native DNS/TLS/stream transport/approval/cache required |
| AKE/ALE | `ake/*`, `ale/*` | Reuse indexing, evidence and deterministic math; native files/catalog lifecycle required |
| AAI/ABE | `adaptive/*`, `behavior/*` | Reuse bounded AMI patterns/state/expression; real consent/events/time/safety inputs required |
| Speech | `speech/*`, `NativeSpeechHost` | Reuse lifecycle/validation/dispatch; native mic/STT/TTS/audio/wake/codec adapters required |
| Composition | `IntegratedAleXRuntime`, `IntegratedHost` | Host-resolved lifecycle, cancellation, bounded work and explicit private recall |
| Resources | `planResourceInstall`, trusted `RuntimeResource` catalog | Planning only; actual resumable file install is native work, not a second package |

## Initialization sketch

Supply validated canonical configuration from the existing AIM/ANTP reader. Construct existing resource engines and tool registry with live authority. Construct AMI only with the four established gates and owner consent. Inject engines as existing AIC ports into `IntegratedAleXRuntime`; inject the same AMI as `memory` for binding/cache protection. Optional AAI/ABE instances must use the same live scope and memory stamp.

`run(AicRequest, signal)` remains an AIC request. `recall()` is explicit private deterministic recall. `expression()` computes separate style output and never changes AicResult facts/receipts. `runEssential()` is a host-only scheduling lane for reviewed registered tool IDs, not an ASR/model-selected privilege. `changed()` should be called immediately on revocation/update; the 50-ms watcher is defense in depth. `interrupt()` cancels working requests; `close()` permanently disables this runtime instance. Host native speech cleanup still owns actual audio drainage.

Host context includes current owner/assistant/epoch, role/mode, capabilities, online/cloud consent, configuration/resource revisions and four Boolean memory gates. `active` means live authorized host context, not internet availability. These fields are trusted adapter results, not authentication tokens or UI toggles. A disconnected network does not inherently revoke local operation authority.

## Versions and migration

SDK 0.8.0 is additive. ANTP remains v1; AIM remains v1; operational/sync/emergency contracts remain v2; AMI/AKE/ALE/speech/adaptive-behavior remain v1. SDK version is independent of AIM's declared native runtime minimum. Unknown required versions must reject before activation without destroying the last valid configuration or memory. No deployed database/storage migration was introduced.

Existing `contextGuard` denotes a private conversation and blocks cloud/web disclosure. New `authorityGuard` checks live platform scope without treating ordinary public requests as private. Native hosts must keep recalled facts out of public histories. Tool authorization is reentrant/idempotent for a request: it is rechecked after confirmation and cannot consume an unrelated one-time permission on each read.

## Build/validation and exclusions

Run `node scripts/audit-aisdk-boundary.mjs`, `node scripts/check-behavior-types.mjs`, `npm run test:system` and the full Studio suite. The ESM audit builds in memory, emits no production package and checks actual imports/global access. Source TS requires a compatible transpiler/runtime and Web Crypto/AbortSignal/TextEncoder/structuredClone support. A native-language port must reproduce semantics with golden tests; TypeScript compatibility is not Android acceptance.

Excluded: Studio React UI, Firebase/Supabase clients/secrets, MSS, Node/Python evaluation runners, desktop HTTP adapter, BLE/OS implementations and bundled model binaries. Test SQLite is synthetic-only plaintext. Universal resources, resource descriptors and SDK code are distinct from personalized AIM/ANTP. No service-role credential or security entitlement is part of this SDK.
