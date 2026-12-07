# NeuralSpine requirements for native integration

2026-12-07. Read-only Studio/firmware source inspection and handoff. **No sketch changes, compilation, flashing or physical hardware tests were performed.** Reference source: `firmware/Anthony_Spine_v8_1_voice/Anthony_Spine_v8_1_voice.ino`.

## Existing source observations

The sketch targets ESP32-S3 N16R8, flash 16 MB/PSRAM 8 MB; SPIFFS stores the assistant. USB transfer supports staging/verify/commit/abort and attempts backup restoration on failed commit. Device information reports mounted free bytes/max package size and codec capabilities. Existing notifications use a 170-byte buffer under an MTU-185 assumption. None of these source observations proves current physical wiring, partition layout, secure pairing or successful installation.

ESP_SR owns microphone capture/recognition: 16-kHz mono I²S with 32-to-16-bit transform and stock flashed wake model (“Hey Alex”). Amplifier output uses MAX98357A I²S, normally 24-kHz stereo; packaged PCM16 mono16k is converted for output. MP3 support is conditional on `ARDUINO_HAS_MP3_DECODER`; a speaker alone does not provide decoding. Do not start a second microphone reader or assume runtime wake text retrains a flashed recognition model.

## Required firmware work, separately authorized

- Retain/expose complete installed canonical configuration and AIM through a negotiated authenticated encrypted retrieval service. The current sync v2 declaration is not that service. Do not infer implemented BLE messages/UUIDs from SDK-local interfaces.
- Establish independent package/device origin and owner/phone authorization, fresh challenge/session binding, durable revision/digest anti-replay and revocation. SHA-256 integrity and BLE bonding are insufficient origin/ownership proof. Keep MSS/tokens/entitlements out of ANTP.
- Preserve existing USB provisioning, BLE control/notifications, sensors, haptics, IR and BOOT/call-button behavior. No full LLM, dictionary, AMI corpus or phone speech model belongs in flash/PSRAM.
- Continue selected-pack manifest/codec/bytes/hash validation and selected-voice-only playback. Require the actual firmware's supported format and available free space before transfer; do not treat all 16 MB as configuration capacity. Reserve firmware/OTA/filesystem/recognition/configuration/old-new staging/essential operation needs.
- For future audio transport, measure real ATT MTU, connection interval, buffer/window/ACK/backpressure and coexistence before choosing compressed/PCM framing. Raw PCM16 mono16k costs 32,000 B/s before framing, 200 ×160-byte payloads/s. Existing control throughput is not audio acceptance. ESP32-S3 is LE-only; direct Classic Bluetooth earbuds are not assumed. Phone earbuds route through the smartphone OS.
- Bind audio/commands to connection, owner and stream/request epoch; cancel/scrub on disconnect or revocation; no automatic replay of incomplete commands after reconnect. The experimental TS fragment reference is not an installed protocol.

## Essential and emergency behavior

Supported standalone commands/sensor/status/recorded responses must survive missing phone/internet/model resources according to existing policy. AIC model failures cannot unlock device control or change mode. Core intelligence may produce proposals; native tools require current permission, request-bound confirmation, strict arguments and verifiable destination acknowledgement.

Emergency policy remains v2, mode/Vin/subscription/cloud independent. Contact assignments live only on the authorized smartphone. Disconnected phone must truthfully report nobody was contacted and use only supported local alerts. Never auto-call from unvalidated biometrics/radar/model interpretations. Physical SOS requires approved hold/cancel handling and BOOT-button arbitration; no GPIO was reassigned in M8. An initiated call is not a connected call; submitted SMS is not delivered SMS.

## Hardware acceptance checklist

Test actual wiring/pins/levels, power integrity, microphone sample alignment, amplifier speaker output, decoder/software configuration, selected voice integrity and measured usable partitions. Exercise real USB interrupted transfer/rollback, installed AIM retention and authenticated phone retrieval; owner mismatch/replay/digest conflict; BLE loss/recovery under audio plus sensor/IR/haptic load; buffer overflow and low storage; physical SOS cancellation; safe operation/receipt reconciliation after restart. Coordinate changes with the canonical phone team and approved test destinations. No existing source label or desktop fixture substitutes for these measurements.
