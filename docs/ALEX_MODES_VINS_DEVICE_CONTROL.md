# Ale-X website, accounting, and device configuration contract

This document covers the Malvin website and Supabase functions/migration only. Smartphone, Desktop Bridge, and NeuralSpine firmware implementation and hardware verification are future work.

## Malvin Security System boundary

The detailed MSS implementation sequence and repository gap report are maintained in [`MALVIN_SECURITY_SYSTEM_IMPLEMENTATION_PLAN.md`](./MALVIN_SECURITY_SYSTEM_IMPLEMENTATION_PLAN.md).

MSS is website and Malvin backend infrastructure. It decides whether an account may select a mode or use protected Malvin operations. It is not part of Ale-X intelligence, the NeuralSpine, the smartphone app, or ANTP. The selected mode remains an ordinary ANTP configuration field; no verification record, security policy, authentication factor, risk result, session token, or signed entitlement may be exported. MSS must not change ANTP format or add firmware/smartphone verification.

The current checkout does **not** implement MSS: there is no dynamic security policy/clearance popup, CAPTCHA challenge lifecycle, age or MFA verification, account eligibility/creation-limit/risk service, advanced capability agreement workflow, Spindle authorization endpoint, or Security Centre. Current mode selection updates local Studio configuration immediately. `alex_save_my_config` validates the mode identifier and ordinary preferences, but does not check MSS eligibility. Cloud chat and cloud allowance reservation enforce mode/Vin state, not the complete MSS clearance policy.

The official transfer builder (`buildPackage`) and package bytes are currently generated in the browser. A frontend-only lock can be bypassed by a modified client. Before describing Spindle selection, creation, package export, or cloud use as MSS-authorized, add authenticated server checks to each protected backend operation and a server-authorized official package-export gate that validates the package's existing mode field while returning ANTP bytes unchanged. This gate must not issue an entitlement for inclusion in ANTP. A user who modifies the static client can still create an unofficial local package; preventing that entirely would require server-controlled export/download rather than trusting a browser gate. This limitation must remain explicit until that workflow is deployed.

Correct MSS policy requirements: Basic requires CAPTCHA, verified email and account eligibility; Spindle 0.02 adds age 16+; Spindle 0.3 adds age 18+, mandatory 2FA and the advanced capability agreement. Previously completed valid checks should carry over; policy is requested from MSS at selection time and displayed as a dynamic clearance popup. A personalized NeuralSpine or authorized smartphone is not a prerequisite to select/unlock a mode. CAPTCHA answers/challenges, age/identity attestations, factors, agreements, risk/limit records and audit data stay in protected Malvin backend systems. CAPTCHA refresh is every 15 seconds; backend challenge expiry and persistent abuse counters are required.

Implementation order: (1) define backend-only mode policies and verification/clearance records with strict access controls and audit history; (2) implement expiring CAPTCHA issue/verify endpoints and trusted email, age and MFA verification inputs; (3) implement account eligibility, creation limits, risk decisions and agreement versioning; (4) expose authenticated policy and authorization endpoints; (5) add the Studio clearance popup and carry-over state using backend results only; (6) gate config creation/upgrades, package export, Cloud AI and Cloud Vin allowances server-side; (7) build the Security Centre with privileged audited policy operations; (8) test denial, expiry, replay, revoked clearance and mode downgrade paths. Do not store TOTP secrets/recovery codes in ANTP or accept browser booleans as verified records.

No live MSS policy or verification backend is deployed or present in this checkout. These requirements therefore remain implementation and deployment dependencies; the frontend must not claim users are authorized solely because they selected a mode.

## Intelligence modes

| Stable ID | Display name | Local monthly benchmark | Cloud monthly allowance |
| --- | --- | ---: | ---: |
| `basic` | Basic | 20,000 Local Vins | None |
| `spindle_0_2` | Spindle 0.02 | 40,000 Local Vins | None |
| `spindle_0_3` | Spindle 0.3 | Not applicable | 60,000 Cloud Vins |

Local benchmarks are reporting targets; they never disable local commands. Local Vins are stored in the browser as content-free operation counters. Cloud allowance is created and spent using UTC server time in PostgreSQL. Cloud calls reserve capacity atomically, carry an idempotency UUID, and settle actual usage against a versioned server policy. Provider token counts are stored separately. Provider monetary cost is shown only when its rate policy is configured and measured.

## Analytics and consent

`alex_local_usage_reports` accepts only period totals and allowlisted mode, role and capability aggregates. Analytics consent is a separate explicit setting. Withdrawal deletes existing uploaded local reports for that account and future submissions are rejected unless the latest consent is granted. Analytics does not accept chat, audio, profile, role setting, sensor or document content. Browser-supplied month values are estimates for local reports and do not determine Cloud allowance renewal.

The admin functions return monthly aggregates only. Provision `alex_admin_memberships` by trusted operator tooling: `viewVinAnalytics` allows aggregate reads and `manageVinPolicies` allows versioned policy changes. Do not infer this table from a website role, email address, or browser claim.

## Device Control configuration

The package extension uses `configurationVersion: 1` and contains the selected OS profile, keyboard layout, session timeout, and permission flags. Verbal authorisation and an additional physical/pair confirmation are required values and cannot be disabled through the website or configuration RPC.

The website only saves these preferences. It does not execute USB HID commands, verify a physical confirmation, implement an authorisation state machine, or enforce runtime capability limits. The future firmware/bridge must reject unsupported privileges, require fresh verbal plus physical confirmation, enforce mode limits and timeout, and report actual supported capabilities before this setting can be called operational.

## Configuration package and transfer

The existing ANTP package retains its protocol and version and adds `extensions.configurationVersion`, `vinPolicyVersion`, `deviceControl`, `requiredVoiceResponseIds`, and privacy consent status. It contains the selected voice pack manifest/resources and local assistant configuration. It must not contain a provider API key, Cloud Vin balance, reservation credential, Supabase secret, Firebase token, or admin authority.

The existing transfer layer checks protocol, firmware, reported storage and codec capabilities. Runtime mode, authorization, firmware flash encryption, and secure boot guarantees require firmware/device work and are not asserted by the website contract.

## Supabase deployment dependencies

1. Apply `supabase/migrations/20261203160000_alex_modes_vins_analytics.sql` to the intended project.
2. Register Firebase Auth as the Supabase third-party provider and ensure signed-in Firebase ID tokens satisfy the documented Supabase authenticated-role claim requirements.
3. Configure `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, Supabase function secrets `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` (or service role key), `MALVIN_ALLOWED_ORIGINS`, and `GEMINI_API_KEY`. `GEMINI_MODEL` may select another model only after adding an active matching server policy.
4. Deploy the functions listed in `supabase/config.toml` with JWT verification enabled.
5. Provision approved administrator memberships through a trusted server-side process.
6. Configure role and storage limits, provider cost rates, CORS origins, and production monitoring before enabling cloud usage.

The repository does not include project credentials or a configured Supabase project, so database deployment and live authorization/settlement tests remain deployment checks.
