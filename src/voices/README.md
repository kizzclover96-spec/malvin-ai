# Developer voice library

Each complete pack lives in a folder named `<language-or-accent>-<gender>-Voice`, for example `american-female-Voice/`. Add a `voice.json` with `version`, `language`, `accent`, `gender`, and `description`, then add the mono MP3 files listed in `response-manifest.json` directly in that folder.

The folder name creates the stable voice ID and display name. The `-Voice` suffix is removed and the remaining words are title-cased. `gender` must be `female`, `male`, or `neutral`. Version follows semantic versioning. The web app discovers packs from these folders at dev-server start or production build; users cannot upload or assign recordings.

Packs are complete only when every required response exists exactly once and has a readable MP3 frame at 24 or 32 kbps, mono. Keep extra developer-owned response clips named with their response ID. The shared response manifest is included with the selected pack in an Ale-X package.

Run `npm run validate:voices` to see missing, duplicate, malformed, or unsupported files. Incomplete packs are omitted from the user-facing selector. Previewing requires browser MP3 playback. NeuralSpine playback requires firmware advertising MP3 support; a device that does not report that codec will reject the transfer.

The original compressed files stay in the package for the ESP32-S3 software decoder. The browser also decodes a temporary PCM copy for preview only. Firmware and physical speaker compatibility must be verified separately from website builds.

Milestone 6 adds an optional developer-only `speech-profile.json` beside `voice.json`. Its closed v1 type/validator is `src/studio/speech/types.ts` / `validation.ts`; the identity, language, pinned dynamic model, exact prerecorded resource pins, licensing and supported expression controls must be independently reviewed. `src/voice-scripts/speechProfiles.ts` discovers approved valid companions only for already complete matching voice packs. A companion cannot make an incomplete recording pack selectable. Its universal model/profile data is not added to ANTP/AIM. A `validated` identity-consistency label requires real comparative evidence; do not infer it from pitch/rate or an accent label. No production companion or complete voice pack was created during evaluation.
