# Ale-X Assistant Studio and Spine firmware

Route: **/assistant/login** (preview sign-in, no auth) -> **/assistant/studio**.
Nothing in the studio uses Firebase. Settings live in `localStorage`; developer voice assets are bundled with the site,
the preview session in `sessionStorage` (email only, the password is never stored).

## Run it
```
npm run dev                      # website (proxies /api/assistant -> :3002)
npm run validate:voices          # check developer-owned src/voices/*-Voice folders
cd assistant-server
GEMINI_API_KEY=... node server.mjs   # only needed for Connected mode
npx tsx src/studio/selftest.ts       # 24 checks: engine, package, install flow (from the site root)
node assistant-server/selftest.mjs   # 10 backend checks
```

## Layout
| Path | What |
|---|---|
| `src/studio/engine.ts` | Offline intent engine. The reference for the firmware. |
| `src/studio/package.ts` | `.antp` container, validation, compatibility rules. |
| `src/studio/phrases.ts` | Voice phrase ids, number composition. |
| `src/studio/transfer/*` | Device protocol, USB/BLE transports, simulated device. |
| `src/pages/assistant/*` | Login, studio shell and panels. |
| `src/voices/` | Developer-owned voice folders and shared response manifest. |
| `scripts/validate-voices.mjs` | Checks pack completeness, duplicate names, MP3 frame, bitrate, and mono audio. |
| `assistant-server/` | Gemini backend (no dependencies). |

## Offline engine (what the firmware must do)
1. `normalize`: lowercase, drop apostrophes, keep `a-z 0-9` and spaces, collapse spaces.
2. Strip a leading wake word or assistant name.
3. For every enabled intent and example phrase: exact match = 1.0, else
   `0.5 * coverage + 0.5 * jaccard` over tokens after removing the stop list `the a an please what whats is s`.
   (`coverage` = shared tokens / phrase tokens.)
4. Best score >= 0.6 wins, ties go to the earlier intent. Otherwise say `sys_unknown`.
5. If the intent needs a capability the package does not include -> `sys_unsupported`.
6. `locked` intents (stamina, wellness) answer with their fixed honest text. Never compute them.
7. For each name in `requires`, resolve the variable. No real value -> speak `unavailable` (or `sys_unavailable`).
   Heart rate counts only if an integer 30..230 was really measured; SpO2 only 50..100. Never substitute a guess.
8. Otherwise render the response (`variant % responses.length`) and run `action` if present.
9. Advanced/Connected only: "again", "and now", "one more time", "repeat that", "check again" repeat the last intent;
   rules fire only when the sensor has a real reading, with a cooldown.
10. Connected: unknown input goes to the backend; on timeout/error fall back to step 4's result.

The Spine must run steps 1–9 locally and keep wake-word listening, speech-command recognition,
profile lookup, sensor checks, supported actions, and bounded arithmetic available without the phone.
Basic arithmetic supports `+`, `-`, `*`, `/`, parentheses, and phrases such as "times" and
"divided by"; results outside 0–299, non-integer results, malformed expressions, and division by
zero are rejected instead of guessed. In Connected mode, the phone/backend is an optional path for
requests outside this local feature set. The ESP32-S3 is not expected to host a general-purpose LLM.

Speech = ordered response ids: text segments use `s_<fnv1a32 of the trimmed text>`, numbers use
`n_<value>` pieces (76 -> `n_70`, `n_6`; 120 -> `n_1`, `n_100`, `n_20`), personal values `var_<name>`,
enums `enum_<name>_<value>`, system lines `sys_*`. Missing clips are skipped, never synthesised.

## Package format (`.antp`)
```
 0  "ANTP"
 4  u16 formatVersion = 1        6  u16 flags = 0
 8  u32 manifestLen             12  u32 dataLen
16  manifest JSON (UTF-8), zero padded to 4 bytes
..  voice data: mono 24 kHz MP3 resources (preferred), or legacy PCM16 LE mono 16 kHz resources, each padded to 4 bytes
-32 SHA-256 over every byte before the trailer
```
The manifest holds `requires` (protocol, minFirmware, hardware ids, capabilities), the `assistant` block
(identity, selected voice pack ID and version, owner details marked "on device", enabled intents, rules, connected settings),
the shared `voiceManifest`, and the selected pack's `resources` (response id, pack ID, encoding, offset, size, sha256).
It never contains the Gemini key, cloud-only profile fields or disabled content. Only resources from the selected pack are included.

## Device protocol v1 (USB serial 921600 8N1 in the current sketch; BLE transport is reserved)
Frame: `A5 5A | type u8 | seq u8 | len u16 LE | payload | crc16 u16 LE`, CRC-16/CCITT-FALSE
(poly 0x1021, init 0xFFFF) over type, seq, len, payload. Max payload 1024. Skip anything that is not a valid frame
(boot logs) by resyncing on `A5 5A`. Stop logging to the same UART during a transfer.

| Host -> device | type | Device reply |
|---|---|---|
| HELLO `{"proto":1,"host":"..."}` | 0x01 | HELLO_ACK 0x81 JSON `DeviceInfo` |
| BEGIN `{size,sha256,assistantId,packageVersion}` | 0x02 | BEGIN_ACK 0x82 `{ok,resumeOffset}` or `{ok:false,code,message}` |
| DATA `u32 offset` + bytes | 0x03 | ACK 0x83 `u32 nextOffset` (after every DATA frame) |
| END | 0x04 | VERIFY 0x84 `{ok}` or `{ok:false,code,detail}` |
| COMMIT | 0x05 | COMMIT_ACK 0x85 `{ok,installed}` |
| ABORT | 0x06 | ABORT_ACK 0x86 |
| STATUS | 0x07 | STATUS_ACK 0x87 `{installed}` |
| any problem | | ERROR 0xFF `{code,message}` |

`DeviceInfo`: `{proto:1, fw:"0.3.0", hw:"neuralspine-s3-n16r8", caps:["biometric","haptics","radar","led"],
audio:{out,in,codecs:["mp3"]}, storage:{free,max}, installed:{assistantId,packageVersion,sha256}|null}`.

Device rules (see `transfer/mockDevice.ts`, which implements all of this):
- DATA: if `offset == next` write to the staging file and advance; otherwise ignore. Always reply `ACK(next)`.
  The host uses go-back-N (window 4 KB serial / 1.6 KB BLE), so duplicates and gaps must be tolerated.
- BEGIN with the same sha256 as an interrupted staging file may return `resumeOffset = next`.
- END: confirm `next == size`, hash everything except the last 32 bytes, compare with the trailer and the BEGIN sha256,
  parse the manifest, check every resource hash, and re-run the compatibility check against your own caps.
- COMMIT: only after a successful VERIFY. Use two slots (`pkg_a`, `pkg_b`) and flip the active-slot flag **last**,
  so a power loss at any point leaves the old assistant working.
- Give the UART a large RX buffer (`Serial.setRxBufferSize(8192)`) before `Serial.begin`.
- Opening the port can reset an ESP32 (DTR/RTS). The host keeps sending HELLO for 8 s.

Reserved BLE transfer design (not implemented by the current sketch; package deployment is USB serial only):
service `a3c87510-8ed3-4bdf-8a39-a01bebede295`, host->device write-without-response
`a3c87511-...`, device->host notify `a3c87512-...`. Advertise a name starting with `ANTHONY`.
Use MTU >= 185; the host writes at most 180 bytes at a time.

## Connected mode
The Studio Test tab POSTs to `assistant-server`:
`POST /api/assistant/chat {assistant, profile?, messages[1..12], sensors}` -> `{reply, model}`.
The profile is only sent when the owner switched on "Share my profile with the online assistant".
The server holds `GEMINI_API_KEY`, builds the system prompt (never invent readings, not a medical device),
and calls Gemini `generateContent`. Replies are text; speaking them needs online TTS later, since only
pre-recorded clips exist today.
There are no accounts yet: protect the endpoint with rate limits and `ALLOWED_ORIGINS`, and add real auth before
publishing its address.

## Spine firmware
`firmware/Anthony_Spine_v8_1_voice/Anthony_Spine_v8_1_voice.ino` implements USB protocol v1, package checksum/resource verification, SPIFFS staging and rollback, ESP-SR command phrase loading, local profile and sensor response rendering, action dispatch, and PCM or conditionally enabled software MP3 playback through the MAX98357A.

Flash the compatible firmware once using Arduino-ESP32 3.3.8+, ArduinoJson 6, an ESP32-S3 N16R8 board profile, OPI PSRAM, and an ESP-SR 16M partition scheme. MP3 support is advertised only when the Arduino core provides `mp3dec.h`; the website blocks MP3 transfer otherwise. After that, use Ale-X Studio > Deploy > USB cable to send a package; the phone is not needed for those local commands. Keep `Serial` logs and the serial monitor closed while the web installer is connected.

The local speech recognizer matches the package's configured phrases (up to 200) after the stock “Hey Alex” wake phrase. It is not open-ended speech-to-text. Responses are spoken only when the selected voice package contains the matching recorded clip; otherwise missing clips are skipped. The configured custom wake word is stored but is not yet a custom WakeNet model.

The ESP32 runs the bounded offline behavior and stores the assistant package; it does not host a general-purpose LLM. The current Spine firmware does not yet bridge arbitrary speech or cloud requests through the smartphone. Connected Gemini behavior currently runs in the Studio test preview; phone-to-Spine online conversation still needs an app bridge.

- Navigation and Emergency capabilities are placeholders with no built-in commands.
- Stamina and wellness stay locked until a validated algorithm exists.
- SpO2 is unavailable on current firmware, so those answers say so.
- The site does not contain a phone-to-Spine audio bridge today. Browser voice preview can use phone speakers or connected earbuds, but NeuralSpine response audio currently plays through its MAX98357A speaker. The firmware and speaker path have not been physically tested with this change.
