# Smartphone integration master handoff

2026-12-07. Actionable plan for the existing Ale-X smartphone developer. **No phone code or native capability is implemented by this handoff.** Select the canonical release repository before work: prior audit found shared link/storage sources but different UI in `Ale-X_app` and `Anthony`; names alone do not establish release authority.

## Preserve the existing application

Reuse the foreground link service, BLE connection, notifications, permissions, IR Vault, saved IR commands, call/SMS and screens. Do not start a competing BLE service, replace UI/storage or assume a WebView remains executing in background. AISDK source portability is not native Android ABI/API or service acceptance. Existing minimum API support must be preserved; candidate model API/ABI requirements should capability-gate optional inference, not silently raise the entire app minimum.

## Ordered initialization

1. Studio creates the identity and official authorized ANTP export using existing backend security. New AIM support in the official export handler is source-only/undeployed. Deploy only after separate approval and compatibility testing; older handlers reject the new extension. No deployment occurs in M8.
2. NeuralSpine receives the existing ANTP through the existing transfer process and returns a verified commit receipt. Read actual usable storage/codecs and installed version/digest. A successful browser simulation is not installation evidence.
3. Through the existing link service, negotiate supported schema/reader versions and establish an authenticated owner/Ale-X/device/phone session. BLE bonding, device name, raw SHA-256, a development owner ID or Firebase account login alone does not establish installed origin.
4. Retrieve canonical installed configuration/AIM through the authenticated encrypted channel. Verify origin, framing/length/digests, closed schemas, owner binding, compatibility, revision and expiry. Reject same revision/different digest, replay or unsupported required fields without changing the last valid state.
5. Resolve universal model/knowledge/voice/role references only through an independently trusted app catalog. No manifest-supplied arbitrary executable URL is accepted. Obtain download consent, verify measured storage/working reserve, adapters/ABI/dependencies and redistribution rights.
6. Stage missing resources in app-private storage with descriptor-bound resume, bounded retries/chunks/time, actual byte/hash verification, safe cancellation and atomic activation. Keep old resources until the new version is verified; do not replace in-use model files. `planResourceInstall` supplies conservative planning, not the native file/download implementation.
7. Initialize the appropriate engines. Basic still operates without advanced resources. Missing models/languages/voices report unavailable, never remote fallback for 0.02. Retain the selected voice identity; do not use arbitrary OS speech to mask missing synthesis.
8. Initialize/restore encrypted owner-and-assistant-scoped AMI only after all four named gates and consent. Never recreate the store merely because role/personality/configuration changes. Use protected keys, crash-safe transactions, durable idempotency receipts and explicit inspect/correct/delete/erase/export.
9. Construct existing engine ports/ToolRegistry and `IntegratedAleXRuntime` from live host state. Register real acknowledged tool events for AAI, fresh AMI-stamped preferences for ABE, and one audio coordinator. Attach SpeechController via `createSpeechDispatcher(runtime, trustedInputs)`; transcript text cannot choose a privileged task.
10. Atomically activate compatible configuration, increment live epoch/resource revision as appropriate and expose actual per-engine readiness. A manifest is a requirement, not an activation receipt. Keep recovery/reconciliation accessible when a receipt is lost.

## Required Android adapters

| Adapter | Required implementation / tests |
|---|---|
| Installation repository | Independent origin/owner trust, authenticated BLE retrieval, durable revision/digest journal, atomic updates, recovery |
| Foreground service host | Existing notification/service policy, lifecycle/background leases, cancellation, low-memory/thermal handling and independent link/safety responsiveness |
| ALR | Pinned local runtime build, model hash/ABI/API checks, bounded context/output/concurrency, cancellation/unload, no provider fallback |
| AMI store | Encrypted app-private database, Keystore/key loss/locked device, protected WAL/temp/FTS, atomic receipts/watermark, quotas, maintenance/backups/erase |
| AKE/resources | Trusted signed/independently approved catalog, file/index lifecycle, independent update/rollback, license/source UI |
| AWI transport | Safe public DNS/IP/TLS pinning, redirects/decompression/actual byte limits, app-wide rates and exact query approval; separate public cache |
| Speech/audio | Mic permission/VAD/endpointing, offline STT/TTS/selected voice, audio focus/routes, PCM/MP3 compatibility, bounded temporary audio and cleanup |
| Device tools | Live OS/device permission, request-bound confirmation, strict argument schemas, durable destination idempotency, truthful receipt/reconciliation |
| UI controls | Missing resources, source/citation/partial status, local drafts, AMI inspection/correction/deletion, learning/humor/simulation/quiet-time controls |

No memory or external evidence becomes a system instruction. Do not copy private recall into ordinary public/cloud histories. Private local reasoning uses the existing private context guard and has no cloud disclosure path. On owner/logout/permission/configuration/voice/resource changes, rotate epoch, cancel requests/audio and invalidate prepared context immediately. Snapshot revision stamps must remain live; no stale preference cache after deletion.

## Authenticated BLE and audio

Existing sync v2 describes future nonce/session/transfer binding, immutable package digest/length, revision and authenticated proof. It is not an implemented BLE configuration service. Review actual firmware retention/retrieval first; do not invent new UUIDs from SDK-local method names. Resume only an identical authorized descriptor, verify final bytes and commit atomically. Do not replay old commands/audio after an ownership or connection epoch changes.

NeuralSpine uses ESP32-S3 LE only; no Classic A2DP/HFP or guaranteed LE Audio. Phone-connected earbuds are Android audio routes. Raw 16-kHz mono PCM16 requires 32,000 B/s before framing (200 ×160-byte payloads/s); existing MTU/notifications do not establish this throughput. Protect sensor/IR/haptic/control budgets, negotiate MTU/backpressure/codec and measure real links. ESP_SR already owns the Spine microphone; no competing reader should steal samples. Experimental fragment TS types are not deployed wire messages.

## Calls, SMS, emergency and IR Vault

Essential authorized phone services remain mode/Vin/subscription independent. Register narrow AIC tools against existing services; device-control preferences are never active permission. Check OS permission, service availability, destination and confirmation on every operation. Use durable request IDs and reconcile uncertain results; do not automatically resend calls, SMS or destructive actions after reconnect/restart.

Emergency assignments belong only in the authorized phone's native-contact workflow. ANTP carries logical primary/secondary/all-assigned destinations and policy, not contact IDs/numbers. Revalidate the chosen contact/number locally. Manual/verbal SOS requires confirmation; physical SOS uses 2-second hold/5-second cancellation with existing BOOT-button arbitration. No biometric/radar/model result auto-activates calls. Report submitted/sent/delivered and initiated/connected only with corresponding service evidence. Disconnected phone means nobody was contacted; no silent cloud path.

Adapt IR Vault through its existing saved-command identifiers and device selection. Preserve learning/storage/replay behavior and required native permissions. Generated prose cannot emit arbitrary IR payloads or remap a saved command. No M8 IR command implementation or physical test occurred.

## Acceptance sequence before release

First run SDK golden tests and the local fixtures; then emulator/native storage/network/lifecycle tests; then real authorized phone/Spine pairing/transfer and physical audio/IR/sensors/calls testing using explicitly approved test destinations. Never call emergency services for a test. Test blocked permissions, airplane mode, BLE loss, OS kill, lock/key loss, insufficient disk, corrupt/resumed download, failed atomic apply, receipt loss, duplicate operations, owner switch, memory correction/deletion and safety interruption under STT/TTS/ALR load.

Measure target-device startup/latency/peak RAM/storage, battery/thermal, noisy microphone accuracy, selected voice identity/naturalness and background survival. No Android/physical metric can be inferred from this desktop's 1.5B Qwen/Vosk/Piper results. Reassess all unresolved licensing/distribution gates, including Kokoro's unexecuted status and Piper's engine/voice terms. Reuse SDK 0.8.0 and existing AIM v1; do not introduce another personalized configuration package.
