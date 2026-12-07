# Remaining limitations and blockers

2026-12-07. These are explicit acceptance gates, not features silently completed by Studio fixtures.

| Priority / area | Remaining work and evidence required | Owner |
|---|---|---|
| Production origin / ownership | Independently authenticated installed package/device/owner/phone proof; development owner metadata/plain SHA is insufficient; durable authenticated revision/replay protection | Native/firmware/security design |
| BLE configuration retrieval | Preserve/serve full installed AIM, negotiated authenticated encrypted transfer, descriptor-bound resume, atomic apply, receipt-loss reconciliation | Firmware + existing phone link service |
| Canonical phone repository/runtime | Select release repository and foreground-service integration; decide native-language port vs supported JS host without depending on suspended WebView | Phone developer |
| Encrypted AMI | Keystore/key loss/locked device, protected database/WAL/FTS/temp/backups, atomic receipts/watermarks, quotas/maintenance/erase/owner change | Native storage developer |
| Resource downloader | Independent catalog trust, consent, real streaming/resume/disk-full/OS-kill/final hash/atomic update and model unload coordination; planner/reference AKE are not a native downloader | Phone/resource developer |
| Durable operation receipts | Permission/confirmation at destination, idempotency/reconciliation across restarts, actual call/SMS/IR acknowledgements; in-memory 256-request journal is not sufficient | Native services |
| Android inference | Actual API/ABI build, runtime notices, latency/peak RAM/battery/thermal/background/audio/BLE coexistence on target devices | Native model developer |
| Final STT/TTS choice | Broader accuracy/noise/language/endpointing plus native performance; current Vosk/Whisper/Piper desktop evidence does not choose a production winner | Speech team |
| Kokoro | Source-reviewed candidate, **not executed** in M6–8; evaluate actual stack/voices/phonemizer/native budget before selection | Speech/licensing team |
| Unified selected voice | Licensed paired prerecorded/dynamic identity, no silent substitute, pronunciation and subjective identity comparison; zero complete developer voice packs exist | Voice/content team |
| Commercial speech rights | Exact engine/model/voice/dependency SBOM; Piper GPL stack and voice provenance need a product distribution decision; no unauthorized cloning/reference collection | Licensing/product |
| Subjective expressions | Human quality/humor/appropriateness review, real supported emotion/nonverbal synthesis; metadata/JSON choices are not perceptual evidence | Product/speech team |
| Physical audio/transport | Real mic/MAX98357A/speaker, wake coverage, earbuds/phone routing, codec verification, BLE throughput/backpressure/coexistence | Hardware/phone/firmware |
| Device operations/emergency | Existing IR Vault compatibility, phone contacts/OS permissions, deliberate SOS hold/cancel, truthful call/SMS states and safe physical tests | Existing native service team |
| Cloud/export release | Matching AIM-aware official export handler still undeployed; positive genuine Firebase/official-export/authorized cloud reservation-settlement integration before release; no live Gemini claim | Backend/release owner |
| Knowledge/research breadth | Six illustrative English packs/25 records; bounded providers, scalar conflicts/heuristic freshness; no general search, high-stakes authority or calibrated confidence | Content/retrieval team |
| Adaptation breadth | Ten-record visible window, UTC distinct dates, heuristic decay/confidence, ephemeral suggestion cooldown; native durable notification policy/owner UI/maintenance | Native/product |
| MVE/MAP/FBR | Declarative placeholders only; no rendering, avatars, animation or actuation; separate approval needed | Future visual team |
| Harness reliability | Intermittent cold Chromium module bootstrap timeout under load; diagnostics retained and original deadlines preserved; final successful rerun does not conclusively resolve cause | Studio tooling |

No additional hardware, SD card, MCU, dedicated decoder, paid inference subscription or Firebase billing upgrade was introduced. Do not mask an unavailable engine with cloud, an unrelated voice, simulated consent or fabricated hardware acknowledgements. Existing essential standalone operations must remain available according to actual supported capabilities.

## Release order

1. Agree native ownership/origin/pairing and canonical phone architecture before enabling private memory or downloads for real owners.
2. Resolve voice licensing/identity and resource/adapter targets; preserve existing phone/firmware behavior through narrow adapters.
3. Execute native lifecycle/security/resource tests, then actual authorized handset/NeuralSpine hardware tests. Keep physical/subjective evidence separate from desktop results.
4. Only after explicit deployment approval release the matching backward-compatible official export handler before the AIM-producing frontend, then run genuine account/ownership/export/cloud integration tests. Coordinate rollback; do not infer portable origin signing from successful backend export authorization.

M8 creates no second personalized package or new production credential mechanism. Full production/native readiness remains blocked even though Studio-side consolidation and local regression evidence are delivered.
