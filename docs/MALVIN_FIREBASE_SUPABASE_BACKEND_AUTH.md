# Malvin Firebase-to-Supabase backend authentication

## Architecture

Firebase remains the only user sign-in system. The browser sends the current Firebase ID token to a Supabase Edge Function. Every protected function verifies the token signature against Google's Secure Token X.509 keys, checks the Firebase issuer, audience, timestamps, UID and non-anonymous provider, then creates or retrieves `public.malvin_accounts` by the verified UID. No Firebase role claim, Admin SDK credential, Firebase Cloud Function, Supabase Auth account or second password is used.

For existing database RPCs that rely on `auth.jwt()` and `auth.role()`, the Edge Function signs a three-minute internal ES256 Supabase JWT with the active Supabase signing key. That token is never returned to the browser. The service key is used only inside functions for operations explicitly marked service-side; ordinary RPC calls use the RLS client carrying the short-lived internal token. Direct browser table access remains revoked by the existing migrations.

The JWT signing private key is highly privileged: anyone who obtains it can mint database identities. Store it only as `MALVIN_SUPABASE_JWT_PRIVATE_JWK` in Supabase Edge Function secrets. Do not put it in `VITE_*`, source control, build variables, client logs or the Ale-X package. No Firebase service account credential is required.

## Database migration order

Apply the migrations in this order after checking the remote project's migration history and schema:

1. `20261203160000_alex_modes_vins_analytics.sql` — intelligence modes, Vin accounting, analytics and configuration.
2. `20261204120000_malvin_security_system.sql` — MSS/MAV tables, RLS and security RPCs.
3. `20261204170000_mss_mpc_beta_agreements.sql` — MPC policy and agreement records.
4. `20261204180000_malvin_firebase_accounts.sql` — Firebase UID profile table, existing-user backfill, foreign keys and idempotent account RPCs.

The user-reported empty public schema is not verified against the live project. Before applying, inspect `supabase migration list --project-ref xcmiieahuxqywtjnesdk` and the remote schema. If migrations are already recorded or tables exist, compare them before repair; do not blindly reset or push. The final migration creates profiles from existing user references before adding/validating foreign keys. A pre-existing orphan or an unexpected column type must be resolved as a reviewed migration conflict.

## Edge Function secrets and signing-key setup

Before enabling gateway bypass, configure the Supabase project's active asymmetric ES256 signing key and keep its private JWK for the server-only function secret. Its `kid`, public key and algorithm must match the signing key active in Supabase Auth. Never use an unrelated or legacy JWT secret. Confirm in staging that PostgREST accepts a short-lived internal JWT with `role=authenticated`, the Firebase UID as text `sub`, the expected `iss`, `auth_time`, provider and email verification claims.

Required function secrets:

- `MALVIN_SUPABASE_JWT_PRIVATE_JWK` — active ES256 P-256 signing private JWK; Edge Functions only.
- Supabase-provided `SUPABASE_URL`, publishable/anon key and secret/service-role key — server environment only; code accepts current singular/plural names.
- Existing MSS secrets required by existing workflows: `MSS_TOTP_ENCRYPTION_KEY`, `MSS_RECOVERY_HASH_SECRET`, `MSS_CAPTCHA_HASH_SECRET` and `MSS_IP_HASH_SECRET` (plus any additional names referenced in the deployed MSS function source). These remain server-only and should retain their existing values during upgrades.
- `MALVIN_ALLOWED_ORIGINS` — comma-separated approved website origins.

There are no Firebase Admin credentials in this design. Firebase verification uses public signing certificates fetched from Google's official endpoint with bounded caching and refresh on an unknown key ID.

## Ordered deployment preparation (not executed)

1. Back up the project and inspect project ref, migration history, RLS grants, Edge Function versions and required secrets. Confirm the existing project is on the intended plan; no plan upgrade is required by this implementation.
2. Compare the four local migration files with remote migration history. Apply only missing migrations in listed order through the reviewed Supabase migration workflow.
3. Inspect the active Supabase JWT signing-key configuration and import/configure an ES256 P-256 signing key if the project does not already have a compatible active key. Record only its public metadata for verification; protect the private JWK.
4. Set the private JWK and preserve/set the existing Supabase and MSS server secrets. Set the allowed-origin secret to the production Malvin origins and any explicitly approved local origin.
5. Deploy the shared auth files and all ten functions: `alex-account-status`, `alex-save-config`, `alex-set-analytics-consent`, `alex-submit-analytics`, `alex-vin-usage`, `alex-cloud-chat`, `alex-admin-analytics`, `alex-admin-update-policy`, `alex-mss`, and `alex-mss-authorized-export`.
6. Their `verify_jwt=false` gateway setting is intentional because Firebase tokens lack Supabase Auth's gateway token format. Verify each handler reaches `firebaseIdentityFromRequest`, `authenticatedUser`, `clientsForRequest` or `callRpc` before protected work. Do not use this setting for any new endpoint without the same independent verification.
7. Test a valid Firebase token without a custom role claim, first login, repeated and concurrent account bootstrap, expired/wrong-project/anonymous tokens, account restrictions, MSS/TOTP flows, cloud Vin, package export, browser table/RPC denial, logout and account switching in a non-production environment.
8. Promote only after reviewing logs for token/key errors and confirming no identity/security data enters Ale-X packages.

Example CLI shape, to be run only after explicit deployment authorization and after verifying the CLI version/options:

```powershell
supabase link --project-ref xcmiieahuxqywtjnesdk
supabase migration list --project-ref xcmiieahuxqywtjnesdk
# Review and apply migrations using the project's approved migration process.
supabase secrets set --project-ref xcmiieahuxqywtjnesdk --env-file .\supabase\edge-secrets.env
supabase functions deploy alex-account-status --project-ref xcmiieahuxqywtjnesdk
# Repeat for each function in the list above.
```

The example secret file must be outside source control, must not be a frontend `.env`, and must never be pasted into chat. Do not commit it. The CLI deployment commands above were not run.

## Authentication and account behavior

- `getIdToken(false)` asks Firebase for the current user's token and transparently refreshes it when expired/near expiry; the browser does not cache tokens between requests.
- Firebase sign-out unmounts the account-keyed Studio view. Local config, voice clips, usage and transfer history use the Firebase UID namespace, so switching users does not expose another user's local state. Data is retained separately for each UID until that user resets it.
- The Studio remains locally editable when Supabase is down. Protected calls still fail closed. Local/demo UI cannot grant MSS status, administrative access, Cloud Vin or official package export.
- Account bootstrap changes only backend profile claims (email, verified status and display name) from the verified token. Existing account status/restrictions are preserved. MSS and administrator entitlements live in their existing records.
- Restricted accounts can see local Studio but protected Edge operations return a denial.

## First administrator setup

Do not grant admin access by email, from browser input, or by changing a Firebase claim. After deployment, the intended first administrator must sign in once, initialize their account, and enroll a TOTP factor. A project owner then verifies the UID from Firebase Authentication and uses the Supabase Dashboard SQL Editor in a reviewed, audited session. Replace the placeholder with that UID only after independently checking it; this SQL fails unless the profile and active TOTP credential exist and there are no active administrators:

```sql
begin;
do $$
declare target_uid text := 'REPLACE_WITH_VERIFIED_FIREBASE_UID';
begin
  if target_uid = 'REPLACE_WITH_VERIFIED_FIREBASE_UID'
    or not exists (select 1 from public.malvin_accounts where firebase_uid = target_uid and account_status = 'active')
    or not exists (select 1 from public.mss_totp_credentials where user_id = target_uid and enabled_at is not null)
    or exists (select 1 from public.alex_admin_memberships where active)
  then raise exception 'initial_admin_preconditions_failed'; end if;

  insert into public.alex_admin_memberships(user_id, permissions, active)
  values (target_uid, array['viewVinAnalytics','manageVinPolicies','viewMssSecurity','reviewMssEligibility','manageMssSecurity'], true);

  insert into public.mss_security_audit(actor_user_id, subject_user_id, event_type, outcome, metadata)
  values (null, target_uid, 'admin.initial_membership.provisioned', 'changed', '{"method":"owner_sql_editor","requiresReview":true}'::jsonb);
end $$;
commit;
```

The operator should record the change ticket separately, avoid exporting/pasting credentials, and verify admin TOTP step-up before using the Security Centre. There is intentionally no browser/API bootstrap route for administrator membership. If a valid membership already exists, use the normal permission-gated admin workflow and a separately reviewed recovery procedure.

## Security limitations and open deployment checks

Public-key JWT verification proves the Firebase token was issued and is unexpired, but it does not immediately detect a disabled user or a revoked token. Firebase's revocation check normally requires an authenticated Firebase Admin request. This design therefore accepts that revocation can lag until token expiry (Firebase ID tokens are short-lived) and must not claim immediate disable/revoke detection. If immediate revocation becomes mandatory, it needs a reviewed, non-Blaze-compatible trusted service path or a product decision; do not add a service-account key casually.

`verify_jwt=false` makes independent function verification mandatory. The shared middleware currently performs it before account bootstrap or protected database operations. Deployment review must verify that the Supabase gateway preserves the `cf-connecting-ip` header used by MSS throttling and that preflight requests remain limited to CORS only.

The local changes are not a live Supabase integration test. Remote migration history, active signing-key compatibility, function secrets, and production Edge behavior remain unverified until authorized deployment/testing access is available.

## Retired workflow

### Firebase Authentication blocking hooks

On 2026-12-05, Identity Platform project `malvin-df21d` removed the `beforeCreate` registration for `blockAbusiveSignups` and the `beforeSignIn` registration for `guardSignIns`. A separate configuration read returned an empty trigger map. Both Gen 2 functions and their Cloud Run services still exist in `us-east1`. Studio sign-in no longer invokes these two legacy rate limiters.

**Deployment isolation.** The active Firebase configuration targets only the app hosting site. Both blocking exports have been removed from the legacy backend entry point and archived outside its compilation scope. See [legacy isolation and full Studio retest](LEGACY_INFRASTRUCTURE_ISOLATION.md).

The pre-change blocking configuration was saved outside Git in a Windows current-user DPAPI snapshot under `%LOCALAPPDATA%\Malvin\FirebaseAuthRollback` and verified by reading and decrypting the saved file. If rollback is separately approved, use the same Windows account to decrypt it, re-read the live configuration, and merge only the two original event-to-URI mappings into the current trigger map. Abort on a conflicting registration. Apply the `blockingFunctions.triggers` update mask and verify both targets by a separate read. Restoring those hooks while their targets reject traffic can interrupt authentication again.

### Manual authentication retest with local account provisioning

Use the existing local PostgreSQL and loopback PostgREST environment on port 3100. In one PowerShell window at the repository root, run:

```powershell
.\scripts\local-account-edge.ps1 -Mode Check
.\scripts\local-account-edge.ps1 -Mode Serve
```

Proceed with Serve after Check passes. In a separate fresh PowerShell window at the repository root, start Vite:

```powershell
$env:VITE_SUPABASE_URL = '/'
npm.cmd exec -- vite --host 127.0.0.1 --port 5173 --strictPort
```

This session-only override keeps the Studio gate from contacting hosted Supabase or automatically provisioning the local account before the tester can observe the first check. The Studio client strips trailing slashes, so its backend indicator will show unavailable during this test. The dedicated test page connects directly to the real local account-status function on port 3101. Firebase sign-in still uses project `malvin-df21d`. Use existing authorized test identities for the first two cases.

1. Open `http://127.0.0.1:5173/assistant/login` in a fresh browser session. Sign in with an existing email/password test identity. Verify the browser reaches `/assistant/studio`.
2. On the same browser origin, open `http://127.0.0.1:5173/scripts/local-firebase-account.html` and select **Check local account**. Expect HTTP 200 and an exact Firebase UID match. The page compares the returned account UID with the signed-in Firebase UID locally. For a UID new to the local database, expect **created** on the first check. Repeat and expect **retrieved**. An existing local row should report **retrieved** both times.
3. Use a separate signed-out browser session for an existing Google test identity. Select Google on the Studio login screen, complete the popup and repeat the redirect and exact-UID checks.
4. Only with explicit authorization for the particular test address, use **Sign up** on the same screen in a fresh session. Registration creates a real Firebase user. For this new identity, verify the Studio redirect, then **created** followed by **retrieved** on the local check page. Preserve the test user. No token copying is needed.
5. Record the sign-in method, HTTP status, UID-match result and created/retrieved result. Keep credentials and tokens out of logs. Stop Serve and Vite with Ctrl+C and close the temporary PowerShell windows.

### Firebase custom-role provisioning

The local Firebase Admin custom-role provisioning script and its instructions have been removed. Ordinary users need no manual claim provisioning. Existing Firebase `role` custom claims, if any, are ignored and are not required by Malvin.
