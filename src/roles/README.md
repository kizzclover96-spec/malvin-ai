# Developer-managed Ale-X role packs

The studio discovers role packs from `src/roles/<slug>-Role/*.json`. A valid pack has the ten files listed in `schema.json`; `manifest.json` supplies the stable ID, display name, version and focus. The selected role is configuration for the single Ale-X engine, not a separate app.

Use the JSON shapes in the five shipped role folders as examples. Keep developer instructions separate from user onboarding values. `commands.json` may add only deterministic setting-retrieval intents supported by the existing offline engine. Capabilities that lack an implementation must retain a non-operational status; routines and proactive triggers are currently preferences/templates, not a background scheduler.

Voice responses reference `src/voices/response-manifest.json`; role packs must not contain copies of voice packs. Optional settings remain local and are excluded from Spine transfer and cloud prompts until the user explicitly enables those destinations.

Run `npm run validate:roles` to validate all folders. Invalid packs are reported and omitted from the role selector. New valid folders register during development or the next build.
