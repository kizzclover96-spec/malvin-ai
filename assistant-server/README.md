# Anthony assistant backend

Zero-dependency Node (18+) server that keeps the Gemini API key off browsers, devices and packages.

```
cp .env.example .env   # fill GEMINI_API_KEY, ALLOWED_ORIGINS
export $(grep -v '^#' .env | xargs) && node server.mjs
node selftest.mjs      # runs against a fake Gemini, no key needed
```

- `GET  /api/assistant/health` -> `{ok, configured, model}`
- `POST /api/assistant/chat` -> `{reply, model}` (see ../docs/ASSISTANT_STUDIO.md)

Safeguards: origin allowlist, per-IP rate limit, 32 KB body limit, input validation and control-character stripping,
upstream errors never forwarded to clients, sampling parameters not sent (newer Gemini models reject them).
Model is pinned by `GEMINI_MODEL` (default `gemini-3.8-flash`).
There is no user authentication yet. Add it before exposing the URL publicly.
