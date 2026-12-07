# Local MSS integration correction

## Confirmed failure

The signed-in browser returned MSS_SECRET_NOT_CONFIGURED when requesting the authoritative CAPTCHA. Its Basic status response had verified email and eligible/clear account state, with CAPTCHA incomplete. The local mss-local-secrets.json file was absent. The save response was SQLSTATE 42501 with mss_clearance_required. Session resolution and Basic requirement retrieval were already working. Save authorization was correctly denying an uncleared account.

Four independent 32-byte development secrets were generated with the Windows cryptographic RNG in %LOCALAPPDATA%\Malvin\IntegrationTest\mss-local-secrets.json. Values use base64 encoding, including the AES-256 TOTP key. File inheritance is disabled and the current Windows user has access. Existing local ES256 keys were retained. No production key was copied. The identified local Deno harness was restarted and all four presence checks passed.

The harness previously minted one-hour local database credentials only at startup. They now renew at 50 minutes, with concurrent renewal deduplicated. This was an additional source defect found during inspection. The captured CAPTCHA error specifically established missing MSS secrets as the observed 503 cause.

## Frontend lifecycle

Local draft autosave remains independent of backend saving. A connected active account must receive authoritative clearance before a backend save can be attempted. Draft edits do not retry an uncleared mode. The visible sync status reports local draft, pending save or confirmed preference sync. Retry sync explicitly rechecks clearance after completing MSS. The backend still rechecks authorization on every save.

The popup deduplicates pending clearance and CAPTCHA requests, aborts requests on close/unmount and exposes request errors. Successful CAPTCHA generation schedules refresh after 15 seconds. Failures back off and stop after three attempts. MAV polling has at most 40 attempts, stops after three consecutive failures, and cleans up its timer and request. Studio API requests have a 20-second timeout. Camera demonstration results remain separate from server clearance. MAV methods remain unavailable.

## Files changed

- scripts/local-account-edge.ts renews local credentials and records endpoint/status/error-code diagnostics without tokens, identities, bodies or answers.
- src/studio/supabase.ts passes cancellation signals and bounds request duration.
- src/pages/assistant/AssistantStudio.tsx gates backend autosaving and displays draft/sync status.
- src/pages/assistant/panels/IntelligencePanel.tsx bounds polling and deduplicates/cancels popup requests.
- scripts/test-mss.mjs recognizes the bounded timeout scheduler while retaining the 15-second success interval assertion.
- supabase/tests/mss_captcha_integration.sql adds a transactional synthetic-user test for real database CAPTCHA issue/verify, wrong/expired/replayed answers, MHV session persistence, legitimate Basic authorization, saving/retrieval and advanced-mode denial.

## Restart and genuine browser test

The updated local harness has been restarted on 127.0.0.1:3101. Its sanitized stdout and stderr logs are in the private IntegrationTest directory. To stop only the identified harness and run it interactively from the repository root:

```powershell
$listener = Get-NetTCPConnection -State Listen -LocalPort 3101 -ErrorAction Stop
$process = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
if ($process.Name -ne 'deno.exe' -or $process.CommandLine -notmatch 'local-account-edge\.ts') { throw 'Unexpected listener' }
Stop-Process -Id $process.ProcessId
.\scripts\local-account-edge.ps1 -Mode Serve
```

Keep the existing PostgREST container running on loopback port 3100. In a separate PowerShell window, start the frontend if needed:

```powershell
$env:VITE_SUPABASE_URL = 'http://127.0.0.1:3101'
$env:VITE_SUPABASE_PUBLISHABLE_KEY = 'local-browser-routing'
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Use the existing genuine Firebase session on the same origin. Open Basic clearance, select the human-verification requirement and solve the symbol CAPTCHA. Verify a successful response and completed MHV, then Use this mode and Retry sync. Check the save POST returns success and the sync message confirms it. Account-specific identity can be checked at /scripts/local-firebase-account.html. Do not copy tokens. Verify Spindle 0.02/0.3 remain denied with unavailable age verification. Close the popup and confirm requests stop. Genuine browser completion must be reported separately from synthetic database and unauthenticated route tests.

## Executed validation

- Local harness Check passed all 18 routing, CORS, credential and authentication-rejection checks. All four MSS key presence checks passed after restart.
- Existing PostgreSQL suites passed 18 administrative, 83 MSS and 64 account-isolation assertions, with correct TAP plans and rollback.
- The new CAPTCHA integration suite passed 13 assertions, including wrong, expired and replayed answers, persistent MHV, legitimate Basic authorization, saved configuration retrieval and denial of both advanced Spindles. All changes rolled back. Total SQL coverage is 178 assertions.
- npm run test:studio passed its authentication contracts and 34 Studio checks. npm run test:mss passed 66 static contracts, administrative migration checks and 20 runtime tests.
- All ten existing Edge Function entry points passed Deno checks with --node-modules-dir=none and cached dependencies. Production build and git diff --check passed.
- These checks exercise real local SQL and actual unauthenticated Edge routing. A successful genuine Firebase browser CAPTCHA completion and backend save remain pending operator confirmation. Existing signed-in responses supplied by the tester established the failure codes and email/eligibility state. No synthetic JWT is described as genuine Firebase authentication.
