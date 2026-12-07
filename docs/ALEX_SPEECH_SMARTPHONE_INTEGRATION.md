# Speech smartphone / NeuralSpine handoff

2026-12-06. Interfaces/reference implementations only. No smartphone, firmware, USB provisioning, BLE characteristic or ANTP/AIM format was modified. Do not infer implemented audio transport from these contracts.

## Portable components

AISDK 0.6.0 exports SpeechController, AudioCoordinator, voice/style/audio validators, resource hash verification, the AIC dispatcher, exact bounded-command matcher and experimental fragmentation/reassembly. `NativeSpeechHost` describes live authority, capture/STT/command/TTS/recording/playback ports, optional wake detector, codec negotiation, resource reservation, cancellation and a background lease. Machine-readable limits: `docs/schemas/alex-speech-contract-v1.json`.

Supply a single coordinator per native host/audio subsystem. The controller's default coordinator is shared within its module instance; separate processes/services need real platform-wide coordination. States are idle, authorizing, capturing, recognizing, thinking, synthesizing, playing, completed, failed and cancelled. Basic selects the bounded command port; extended modes select the offline STT port. Capture ends before intelligence/output work. No duplex listening during playback is enabled by this reference.

Authority must bind ownerId/assistantId, current epoch/mode, locale, selected voice/version, microphone/playback consent and allowed input/output routes to actual installed ownership. A recognition string, wake phrase, imported profile or preference is not identity authentication. Bind the AIC and speech contexts to the same owner; reinitialize/cancel on owner/mode/resource changes. MSS stays exclusively in Studio; no CAPTCHA/TOTP/security entitlement follows Ale-X or becomes a recurring installed-device activation requirement.

## Input and intelligence

Inputs are phone microphone or Spine microphone; output routes are phone speaker, Spine speaker and earbuds. A route name grants no hardware access. Implement microphone permission, audio focus, explicit capture UI, temporary buffers and actual native recorder/worker teardown. Input is PCM16LE mono 16 kHz, at most 30 seconds / 960,000 bytes. An energy floor rejects near-digital silence; this is not reliable VAD, semantic completion, anti-spoofing or speaker authentication.

Offline recognizer adapters return engine ID, language, final text, completion, confidence or explicit null, and alternatives. Wrong language/engine, partial/empty text, low confidence, conflicting alternatives and known non-speech labels are rejected before AIC. ASR confidence is not calibrated security evidence; unknown/null confidence cannot prove accuracy. Use independent VAD/endpointing, clarification and confirmation appropriate to the operation. Never treat a fuzzy transcript as permission to act. Basic's `commands.library` must supply its trusted bounded eligible phrases (up to 64 commands, 16 phrases each); the controller enforces one exact normalized match before AIC. Incomplete/repeated combined phrases do not become two operations automatically.

`createSpeechDispatcher` fixes source=voice and task=utterance, obtains current sensor/status input from the trusted host and calls the existing AIC. It never lets transcript text select a tool/schema or privileged task. A very narrow English `calculate/compute <0..20 or bounded digits> <plus/minus/times/divided by> <number>` normalization feeds ALE without rewriting names, memory facts or device destinations. AIC still owns AMI/AKE/ALE/AWI/ALR and cloud authorization. 0.02 cannot invoke remote AI; 0.3 cloud remains separately authorized. No speech cloud fallback exists.

WakeDetector is an optional interface only. The inspected firmware uses ESP_SR bounded recognition and its flashed stock wake model. No custom Ale-X wake model, continuous speaker verification or physical wake detection was validated. Missing wake/command/STT adapters must be unavailable, not replaced by a remote browser service.

## Output, identity and erasure

The host provides a reviewed VoiceProfile and independently verified universal models. TTS engine/model pins must match the profile; record pins come from its trusted resource list, not a resolver's self-supplied replacement digest. Recordings must match selected identity/pack/version. A dual prerecorded/dynamic identity requires comparative validation before dynamic substitution. An evaluation profile works only in the explicit evaluation environment; this is a developer boundary, not a backend entitlement or a production approval mechanism.

Speak exact selected knowledge/facts and limitations, retaining complete source metadata in the visual AIC result. Refuse >1,200 characters rather than arbitrarily truncating a factual claim/number. Unacknowledged engine actions are described as proposed, not executed. Expression controls cannot alter facts, tools or authorization. Playback adapters must validate target codecs and PCM/MP3 decoding before use; MP3 metadata is not proof of actual decoder support.

Controller deadline defaults to 45 seconds, maximum 60. Output bounds are mono, supported sample rates, PCM <=60 seconds / 5,760,000 bytes; prerecorded MP3 output is declared 24 kHz. Actual codec/duration validation belongs to the reviewed codec/recording installer and playback adapter too. Capture/playback/synthesis must honor cancellation; cleanup has a separate 750 ms budget. Buffers are zeroed, capture released, adapters stopped and temporary audio erased. If cleanup is unconfirmed, audio ownership remains locked; a false completed result is not emitted. Owner changes discard pending private results, including during cleanup. Polling is a reference fallback: native logout/permission events should call cancel immediately and acknowledge hardware buffer drain. Physical playback may already have emitted audio before revocation; no retrospective erasure is possible.

Persistent owner conversation memory still requires transfer confirmation, authorized pairing, configuration validation and local memory initialization, plus separate recording consent. Default no raw-audio retention. Adapters must bind erasure to their own temporary session files, not delete unrelated AMI/model data. The opt-in synthetic evaluation corpus retained by the developer scripts is not the production capture policy.

## Actual Spine constraints

Read-only inspection: `firmware/Anthony_Spine_v8_1_voice/Anthony_Spine_v8_1_voice.ino` describes ESP32-S3 N16R8, 16 kHz mono microphone with 32-to-16-bit transform, ESP_SR owning that stream, MAX98357A I2S output, PCM16 mono 16 kHz resources, and MP3 24 kHz mono only when the firmware advertises its software decoder. Do not create a second microphone reader that steals ESP_SR samples. No new firmware decoder or microphone stream was implemented.

The [Espressif Bluetooth overview](https://docs.espressif.com/projects/esp-idf/en/latest/esp32s3/api-guides/ble/overview.html) specifies LE-only support; do not assume Classic A2DP/HFP or native LE Audio. Earbuds are a **smartphone OS output route**, not a direct ESP32-S3 Bluetooth audio profile.

Existing firmware notifications use a small payload budget (one source buffer is 170 bytes under an MTU-185 assumption). Uncompressed 16 kHz PCM16 mono requires **32,000 bytes/second**, over 175 payloads/second even at 182 data bytes each, before protocol overhead. Existing BLE command/sensor notifications do not prove that throughput. The fragment reference defaults to 160-byte payloads, requiring 200 frames/second for raw audio; these are arithmetic requirements, not measured link capability. Negotiate actual ATT MTU/connection timing, application budget, backpressure and coexistence before choosing compression/chunking. Never starve sensors, haptics, IR, commands or essential services to keep audio live.

`fragmentSpeech` and `SpeechReassembly` are typed **experimental host contracts**, not new installed wire messages. They bind one stream ID, exact bounded bytes, strict sequence, total SHA-256, connection/owner epoch and deadline. Duplicate/gap/out-of-order/mixed/corrupt input fails closed; connection loss cancels/scrubs. A production transport needs reviewed framing/authentication, bounded windows/ACKs/retry budgets and reconnect rules. Do not replay old commands or unfinished audio after pairing/owner changes. No UUID or USB/BLE protocol was added.

Do not treat 16 MB flash or 8 MB PSRAM as free audio/model capacity. Native phone models are outside Spine/AIM/ANTP; only the selected existing prerecorded pack travels through the unchanged transfer workflow, with actual firmware/configuration/staging capacity checks. The evaluated 32 MB STT / 63 MB voice models are not Spine resources.

## Remaining native acceptance

Implement and test secure model/catalog delivery, exact licensing, staged durable install/recovery, actual storage/allocator budgets, background audio focus, OS kill/calls/earbud switching, microphone permissions, real noise/accents and VAD, wake behavior, interruption/echo/self-trigger handling, BLE throughput/reconnect/coexistence, actual decoder compatibility and private-data lifecycle. Benchmark Qwen+STT+TTS concurrency/thermal effects on representative Android hardware. No such smartphone/physical acceptance or deployed service is claimed here.
