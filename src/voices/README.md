# Developer voice library

Each complete pack lives in a folder named `<language-or-accent>-<gender>-Voice`, for example `american-female-Voice/`. Add a `voice.json` with `version`, `language`, `accent`, `gender`, and `description`, then add the mono MP3 files listed in `response-manifest.json` directly in that folder.

The folder name creates the stable voice ID and display name. The `-Voice` suffix is removed and the remaining words are title-cased. `gender` must be `female`, `male`, or `neutral`. Version follows semantic versioning. The web app discovers packs from these folders at dev-server start or production build; users cannot upload or assign recordings.

Packs are complete only when every required response exists exactly once and has a readable MP3 frame at 24 or 32 kbps, mono. Keep extra developer-owned response clips named with their response ID. The shared response manifest is included with the selected pack in an Ale-X package.

Run `npm run validate:voices` to see missing, duplicate, malformed, or unsupported files. Incomplete packs are omitted from the user-facing selector. Previewing requires browser MP3 playback. NeuralSpine playback requires firmware advertising MP3 support; a device that does not report that codec will reject the transfer.

The original compressed files stay in the package for the ESP32-S3 software decoder. The browser also decodes a temporary PCM copy for preview only. Firmware and physical speaker compatibility must be verified separately from website builds.

Milestone 6 adds an optional developer-only `speech-profile.json` beside `voice.json`. Its closed v1 type/validator is `src/studio/speech/types.ts` / `validation.ts`; the identity, language, pinned dynamic model, exact prerecorded resource pins, licensing and supported expression controls must be independently reviewed. `src/voice-scripts/speechProfiles.ts` discovers approved valid companions only for already complete matching voice packs. A companion cannot make an incomplete recording pack selectable. Its universal model/profile data is not added to ANTP/AIM. A `validated` identity-consistency label requires real comparative evidence; do not infer it from pitch/rate or an accent label. No production companion or complete voice pack was created during evaluation.

Phase 6 optionally adds `voice-assets.json` and an `assets/` subdirectory. `src/voice-scripts/assets.ts` validates functional clips, identity references, emotional references, nonverbals and compatible speech-model descriptors, including exact transcripts, byte counts, SHA-256, version, licensing, commercial redistribution and explicit cloning permission. Draft resources stay unavailable. `voiceResources(id)` returns approved metadata only for an already complete selected pack. Neither references nor a cloning flag establish compatibility, voice ownership or authorization to impersonate someone; developers must review evidence and the actual provider. Large smartphone resources remain outside ANTP/AIM.

Contributors can record a continuous WAV or M4A on a phone, with at least half a second of silence between sentences. Keep the original privately. Developers run:

```powershell
python scripts/prepare-voice-recordings.py recording.m4a --labels labels.json --rights rights.json --out .local/voice-drafts/recording-1 --ffmpeg C:\Tools\ffmpeg.exe
```

`labels.json` is an ordered array of `{ "id":"hello", "kind":"functional", "transcript":"Hello.", "emotion":"neutral" }` rows. Kinds also include `identity_reference`, `emotional_reference`, and `nonverbal`; give nonverbals an exact label such as `[sigh]`. Supported emotions are neutral, happy, excited, calm, concerned, serious, tired, playfully_annoyed, confused and urgent. Supply human-checked transcripts; the tool never invents them. Segmentation mismatch stops processing for correction. The tool accepts a trusted local FFmpeg executable, normalizes mono 24 kHz, splits silence, makes functional 32 kbps MP3 and reference WAV files, hashes them, and records source offsets. Output is always a draft and never overwrites existing output.

`rights.json` contains `identityId`, semantic `version`, and `license` with `id`, `attribution`, `commercialRedistribution`, `consentReference`, `cloningAllowed`. Review listening quality, source consent, text and licensing before copying assets into a developer pack. Reviewed functional MP3s must also occupy the existing root response filenames and pass the shared response manifest. References alone cannot create a complete voice. No contributor identity or voice pack is fabricated by these tools. Cloning is a future compatible-provider option; no cloning engine is activated.
