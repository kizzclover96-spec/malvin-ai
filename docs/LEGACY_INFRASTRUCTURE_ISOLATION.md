# Malvin website and Studio isolation

## Active paths

The public website starts at `src/main.jsx` and uses the route allowlist in `src/App.jsx`. The homepage, legal pages, Studio login and Studio remain available. A retired deep link redirects to the homepage before loading any retired module. The footer's Studio administration link opens the existing MSS Security Centre and Vin analytics panels at `/assistant/admin`. Their data and operations require the existing backend permissions and TOTP step-up. A development preview cannot open the administration route.

The login screen uses the Firebase Auth SDK for email/password and Google, including the native Google credential flow. The remember-me choice selects browser-local or session persistence. Recovery uses Firebase's password reset email and gives the same confirmation for unknown addresses. The project already has email enumeration protection enabled. Firebase's managed email limits apply. The MSS email verification workflow, sign-out and ID token refresh still use Firebase Auth. Studio sends the current ID token to its Edge backend, which verifies it, provisions/retrieves the Malvin account and uses the existing internal ES256 identity for PostgreSQL.

## Dependency and change inventory

| Files | Active change and preserved implementation |
|---|---|
| `src/App.jsx`, `src/main.jsx` | Removed the business app shell, team-invite listener, claims synchronization, premium and wallet flows, business dashboards, storefront token handoff, push registration, system-status listeners, global translation observer and payment/install overlays from the active graph. Original entry points are under `legacy/src/`. Business components, stores, services and hooks remain in their original locations. |
| `src/pages/system/LandingPage.tsx` | Preserved the public landing design. Replaced the RTDB personnel-login modal with a link to Studio administration. The original implementation is under `legacy/src/pages/system/`. |
| `src/pages/auth/loginscreen.tsx`, `src/studio/firebase-auth.ts` | Native Firebase sign-in, registration and password reset. Removed legacy IP lookup, RTDB metadata writes, Firestore universal-profile writes and the password-reset callable from the active screen. Its original implementation is under `legacy/src/pages/auth/`. `src/firebase.ts` remains the retired multiservice initializer. |
| `src/pages/assistant/AssistantLogin.tsx`, `StudioAuthGate.tsx`, `AssistantStudio.tsx`, `panels/IntelligencePanel.tsx`, `src/studio/supabase.ts` | Use the Auth-only initializer for signed-in identity, Studio entry, logout, email verification and token refresh. Preserve backend administration and return signed-out administrators through the shared login. |
| `public/firebase-messaging-sw.js`, `public/service-worker.js` | Retire the known previous registrations. The replacement workers unregister during activation, and the active shell unregisters those exact worker URLs on returning browsers. Original workers are under `legacy/public/`. Existing open clients must load the updated site or receive a worker update. |
| `firebase.json`, `index.html` | Default Firebase deployment configuration contains only active Hosting, targets the app site, and allows its Supabase endpoint. The original Hosting and Functions configuration is under `legacy/firebase.json`. |
| `malvinbackend/src/index.ts`, `malvinbackend/package.json` | Removed both blocking exports and the Functions deployment shortcut. Preserved the handler source and dedicated limits in `legacy/malvinbackend/blocking-functions.ts.txt`. The other legacy functions remain in source. |
| `scripts/local-account-edge.ts`, `scripts/local-account-edge.ps1` | Route the ten real Edge entry points locally. Check mode uses a separate port so the interactive harness can remain running. |
| `scripts/test-studio-auth.mjs`, `docs/MALVIN_FIREBASE_SUPABASE_BACKEND_AUTH.md` | Added an import-graph regression check, deployment assertions and updated retest guidance. |

### Deliberate restoration

There is no environment switch for the old shell. For a future legacy product, use an isolated branch or separate frontend entry and hosting target. The `legacy/` tree mirrors the previous files' repository-relative locations. Reconnect only the reviewed screens to the retained services and legacy Firebase initializer. Review any initialization that writes wallet, profile, entitlement or Stripe fields on login before using real accounts. Keep the two blocking functions out of shared Identity Platform configuration. Review deployment, data access, abuse controls and user migration separately. Restoring source alone does not require changing the deployed functions or historical data.

## Local integration and retesting

Keep the existing PostgREST listener on loopback port 3100. In PowerShell from the repository root:

```powershell
.\scripts\local-account-edge.ps1 -Mode Check
.\scripts\local-account-edge.ps1 -Mode Serve
```

Check uses port 3111 and exits. Serve uses port 3101. If an earlier account-status-only harness is already serving 3101, stop it with Ctrl+C in its own terminal before starting the new Serve process. The optional `-Mode Routes` runs the preflight and rejection checks on 3111 without a database or signing key.

In another fresh PowerShell window:

```powershell
$env:VITE_SUPABASE_URL = 'http://127.0.0.1:3101'
$env:VITE_SUPABASE_PUBLISHABLE_KEY = 'local-browser-routing'
npm.cmd exec -- vite --host 127.0.0.1 --port 5173 --strictPort
```

The browser value only marks the frontend as configured. The Edge Function verifies the Firebase bearer token and the harness creates its own temporary server-side database credentials. Do not copy any service key into Vite. Close both temporary shells when finished.

1. Open `http://127.0.0.1:5173/assistant/login`. Using existing authorized test identities, sign in with email/password and Google in separate browser sessions. Open Studio, refresh, sign out and verify the protected route returns to login.
2. With explicit authorization for the particular address, test native registration. For recovery, use a mailbox you control and verify delivery, completion, expired-link handling and generic confirmation. The shared screen no longer initializes balances or profiles in Firestore.
3. On the same browser origin, open `/scripts/local-firebase-account.html` and click **Check local account**. Expect HTTP 200, an exact Firebase UID match and retrieval on repeated requests. The Studio gate may already have provisioned the local row. To observe first creation separately, use the bootstrap-only procedure in the backend authentication guide with a UID new to the local database.
4. In Studio, change a synced configuration preference with the necessary MSS clearance. Inspect the network panel for the POST to `http://127.0.0.1:3101/functions/v1/alex-save-config` and its result. A successful save requires the backend to accept the account, policy and configuration. An explicit authorization rejection is distinct from a missing route or CORS failure. Refresh and check that no legacy Functions, Firestore or RTDB requests appear. Keep tokens out of screenshots and logs.

### Harness coverage and limits

All ten routes use their existing handlers, including their CORS and authorization checks. These are account status, configuration save, consent, analytics submission, Vin usage, cloud chat, administrative analytics, policy update, MSS and authorized export. Only the local PostgREST URL is used. The gateway replaces any caller-supplied trusted-IP header with the socket peer's address.

The interactive harness permits Google public-certificate retrieval for Firebase verification. Gemini credentials are cleared and provider network access is excluded. Cloud generation therefore remains unavailable. For MSS operations that need persistent encryption or hashing, use local-only values in `%LOCALAPPDATA%\Malvin\IntegrationTest\mss-local-secrets.json` with the production secret names and formats. Missing values leave the corresponding operations unavailable. Never reuse production secrets. MAV provider availability, MSS clearance, quotas and administrator permissions still come from the existing backend.
