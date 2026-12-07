# Malvin Security System implementation plan

## Architecture decision

MSS is website and Malvin backend security infrastructure. It decides whether an account may select, create or configure Ale-X with a particular Spindle mode and use protected Malvin services. MSS is not part of Ale-X intelligence, NeuralSpine firmware, smartphone intelligence or the exported ANTP package.

Keep the current mode IDs and the ANTP file format unchanged. The ordinary `intelligenceModeId` remains in ANTP because firmware/application configuration depends on it. Do not put CAPTCHA outcomes, age or identity verification, identity documents, authentication factors, TOTP secrets, recovery codes, clearance or policy records, risk decisions, security session IDs, verification tokens, signed entitlements or administrator data in ANTP.

All verification evidence and authorization decisions stay in protected Malvin backend systems. A phone pairing or personalized NeuralSpine is not needed to select or unlock a mode.

## Required policy

| Mode | Required checks before authorization |
| --- | --- |
| Basic | Custom Malvin CAPTCHA, verified email and account eligibility |
| Spindle 0.02 | Basic requirements plus verified age 16+ |
| Spindle 0.3 | Spindle 0.02 requirements plus verified age 18+, mandatory 2FA and accepted advanced capability agreement |

Use configurable age thresholds with the provisional values above. CAPTCHA challenges regenerate every 15 seconds; the backend enforces expiry and maintains persistent abuse counters. Previously completed, valid checks carry forward. Policy and missing requirements are fetched from MSS when a mode is selected and displayed in a dynamic clearance popup. The selected mode remains locked until the backend authorizes it.

## Backend enforcement surfaces

Enforce eligibility server-side for mode selection/authorization, Ale-X creation, mode upgrades, official package generation/export, Cloud AI access, creation limits and account-level Cloud Vin allowances. Do not treat frontend state or browser-submitted booleans as proof of verification. Cloud chat and cloud allowance checks must consult current backend authorization so revoked or expired clearance takes effect.

The official transfer workflow currently builds ANTP entirely in the browser. Add an authenticated server-authorized export gate that checks the account's clearance and validates the package's existing mode field, then returns the exact ANTP bytes without adding a security token or changing the package format. Do not emit an entitlement for firmware to validate. A modified static client can still create an unofficial local package by bypassing the UI. Preventing that fully would require a server-controlled export/download path; clearly document that boundary and do not claim client-side locks are unbypassable.

## Website and backend sequence

1. Define versioned backend-only mode policy, verification status, eligibility, age-check attestation, MFA evidence, agreement version, risk, account creation count/limit, decision expiry and audit records. Apply strict RLS and service-role-only writes. Avoid storing identity documents or TOTP/recovery secrets unless an approved verifier specifically requires them.
2. Implement the 15-second CAPTCHA issue/verify flow, server expiry, replay protection, rate limits and persistent abuse counters.
3. Connect trusted email, age and MFA verification signals. Keep proof and timestamps in backend/identity-provider authority; do not accept a client boolean as verification.
4. Implement account eligibility, creation limits, risk decisions, agreement versioning and administrative audit actions.
5. Add authenticated endpoints to fetch mode policy and authorize the current account. Return only requirements, completion status and a decision needed by the website; never send security records into Ale-X config.
6. Add the dynamic Spindle clearance popup to Studio. Allow each check to be completed and revalidated, carry forward valid checks, and update the selected local mode only after authorization succeeds. Keep an unauthorized mode locked.
7. Gate create/config upgrade, package export, Cloud AI and Cloud Vin services at their backend boundaries. Provide an official package export gate while preserving ANTP bytes and format.
8. Add an administrator Security Centre for policy thresholds, access decisions, creation limits and audit review, with role-based authorization and immutable security audit events.
9. Validate allow/deny, expiry, retry/replay, stale policy, revoked clearance, account limits, mode downgrade, package mode mismatch and Cloud Vin denial against a deployed test backend before production enablement.

## Scope exclusions

Do not add MSS entitlement fields to ANTP, USB/Bluetooth protocol extensions, firmware verification, firmware-side revocation, smartphone verification/synchronization or offline entitlement renewal. Do not make a personalized phone or NeuralSpine a prerequisite for mode authorization. Preserve Ale-X identity, roles, modes, Vins, package integrity and existing transfer behavior.

## Implementation status (source added, backend not deployed)

| Area | Status in this checkout | Validation boundary |
| --- | --- | --- |
| Policy engine and mode selection | Implemented in SQL RPCs and the Studio clearance modal. Mode changes only after the backend returns authorization. | Frontend/build and source contracts can be tested locally; authoritative behavior requires applying the migration. |
| CAPTCHA | First-party randomized raster PNG symbol challenge; answer positions are not returned, challenges expire after 15 seconds, are single-use and session/purpose bound, and use HMAC answer digests. Persistent issue/failure limits, per-challenge caps, lockouts, accessible verified-email alternative, and stale challenge cleanup are in SQL. Only the gateway client-IP header is considered; its overwrite behavior must be confirmed for the deployed domain. | PNG and randomization unit tests pass; SQL/RPC behavior has not run against PostgreSQL. CAPTCHA is an abuse signal, not a guarantee against modern automation. |
| Email | Uses Firebase email verification; backend reads the authenticated JWT's `email_verified` claim. | Confirm Supabase Firebase third-party auth forwards that claim in the production JWT. Missing claims fail closed. |
| Eligibility and risk | Ordinary accounts default to eligible/clear; explicit suspension, rejection, review and blocked risk still deny protected actions. Eligibility requests are recorded; authorized Security Centre reviewers can update account status. | Admin membership and permission provisioning must be configured by an operator. |
| Age (MAV) | The single MSS account record stores the current minimal age attestation. Protected MAV methods, sessions, outcome attempts and rate limits support the workflow. Methods are unavailable by default, evidence cannot be submitted, and the clearance dialog reports exact outcomes. MSS mode and export checks require an unexpired, unrevoked attestation from the current approved method version. | No real verifier is approved, so Spindle 0.02/0.3 remain age-locked. See `docs/MALVIN_AGE_VERIFICATION_IMPLEMENTATION.md` for feasibility, Germany/EU method assessment, costs, privacy and legal review requirements. |
| TOTP | Encrypted server-side enrollment bound to backend session, enrollment ID and credential version; no active-factor overwrite; explicit replacement requires the current factor or a one-use recovery code; replacement revokes other sessions. RFC 6238 SHA-1 vectors, replay tracking, lockout, and one-time recovery-code hashes are implemented. Authenticator verification is application authorization only, not Firebase login MFA. | RFC vectors pass locally. Requires `MSS_TOTP_ENCRYPTION_KEY` and `MSS_RECOVERY_HASH_SECRET` in the Edge Function environment; no live Supabase validation yet. |
| Config, Cloud AI and Cloud Vin | The config-save RPC and Cloud Vin reservation consult mode authorization. Cloud chat reserves through that gated RPC before calling its provider. | Existing cloud provider still requires its already-configured secrets and a deployed migration. |
| Creation limits | Ale-X draft and active identity records are server tracked. Creation slots count unique Ale-X identities; updates and repeat exports do not create new identities. Export requests have separate rate limits and request-ID idempotency under a per-user advisory lock. | SQL/RPC transaction behavior has not run against PostgreSQL. The official flow does not prevent independently modified clients constructing unofficial ANTP files. |
| Official package export | Authenticated edge function bounds request size and validates ANTP v1 signature, flags, UTF-8 manifest, exact root and extension schemas, selected mode, resource ranges/padding, voice manifest correspondence, resource hashes, final SHA-256, owner registry, policy version, clearance and export idempotency. It returns identical bytes and does not add security fields. Integrity verification detects corruption; it does not establish package authenticity. | Source checks and package/Studio tests pass locally. SQL and Edge endpoint integration have not been run against Supabase/Deno. Modified clients can still construct unofficial packages outside Malvin. |
| Security Centre | Admin UI manages policies and reviews eligibility/risk; RPC checks `viewMssSecurity`, `manageMssSecurity` and `reviewMssEligibility` permissions and returns bounded audit/review data. | Existing admin membership records need explicit MSS permissions before operators can use it. |
| ANTP and external clients | `intelligenceModeId` remains ordinary configuration. MSS has no package type, resource, signature or entitlement additions. No firmware, phone app, USB transfer protocol or ANTP version changes. | Static package regression checks guard the source boundary. |
| Administrative controls | Policy versions must increase monotonically; sensitive policy/review/view operations require an admin TOTP step-up; reviewers cannot approve themselves; account restrictions revoke active sessions; audit rows are append-only. | SQL behavior and admin authorization require database integration tests and provisioned MSS permissions. |
| Local tests | MSS source-contract and CAPTCHA/TOTP unit tests, Studio checks, role validation, MAV age-assurance pgTAP fixtures, and production Vite build are run locally. The database suite is at `supabase/tests/mss_hardening.sql`; synthetic attestation fixtures roll back. | No PostgreSQL, Supabase CLI, Deno or Docker executable is available in this local environment, so pgTAP and Edge endpoint tests cannot run here. |

## Deployment requirements and blockers

The migrations and Edge functions are source-only until separately applied/deployed. Production deployment was intentionally not attempted. Configure `MSS_CAPTCHA_HASH_SECRET`, `MSS_IP_HASH_SECRET`, `MSS_RECOVERY_HASH_SECRET` and a base64-encoded random 32-byte `MSS_TOTP_ENCRYPTION_KEY` in the Supabase function environment, then provision MSS admin permissions through a trusted operator path. Confirm Firebase `email_verified` and `auth_time` claims, gateway client-IP header overwrite behavior, and session binding in the production JWT. MAV must remain unavailable until Malvin approves and validates a real verification method, required certificates/issuer trust, operational cost, legal basis, DPIA and retention controls. No identity-document collection is enabled.

Local checks cannot establish migration syntax/correctness against PostgreSQL, actual RLS behavior, Firebase claim forwarding, TOTP secret operations, Edge gateway IP headers, or deployed endpoint behavior. Run `supabase test db` against an isolated non-production project, then add authenticated Edge integration tests before enabling MSS for real users. No paid infrastructure is introduced by this source change.

The browser's existing ANTP builder remains locally callable. The official Studio generation/transfer/download buttons now require server authorization, but an independently modified client can bypass that gate. Preventing all unofficial package construction would require a server-controlled build/download path and is outside this iteration's unchanged ANTP architecture.

## Incremental beta recognition and MPC update

The separate status report in `MSS_BETA_RECOGNITION_AND_MPC.md` covers testable movement-profile scoring, synthetic-only MAV algorithms and versioned MPC agreements. Existing CAPTCHA remains the only MHV method that can satisfy MSS; camera movement scoring cannot grant clearance. Document profiles, image capture, OCR and real-user document collection remain unavailable. Production MAV continues to require the existing protected age attestation from an approved method. The beta update adds `20261204170000_mss_mpc_beta_agreements.sql` and preserves the original MSS/MAV migration.
