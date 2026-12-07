# Milestone 7 — implementation validation

2026-12-06. **Studio-side reference implementation and desktop validation delivered for review.** No deployment, production/remote database changes, smartphone/firmware changes, MVE implementation or Milestone 8 work occurred. This report does not establish native integration, subjective behavioral quality or emotional speech synthesis.

## Executed results

| Check | Actual result |
|---|---|
| `npm run test:studio` | **249/249** Node test groups pass, zero failures/skips; existing 35 self-checks pass; authentication module graph 93 files; all resource/schema drift checks pass |
| New adaptive/behavior suite | **38/38**, included in the 249, not additional to it |
| `npm run test:mss` | 66 static contracts, administrative source checks and **24 executable groups** pass |
| `admin_step_up.sql` | **18/18**, local `malvin-db-final`, exact TAP plan, SQL exit 0 and ROLLBACK observed |
| `mss_hardening.sql` | **83/83**, same checks |
| `account_isolation.sql` | **64/64**, same checks; **165 total SQL assertions** preserved |
| Local SQL postchecks | **32/32** public tables retain RLS; zero matching synthetic fixture accounts; zero approved/available MAV methods |
| Deno 2.9.8 | **10/10** Edge entry points check with `--no-lock --node-modules-dir=none` |
| Strict TypeScript 5.9.3 | No errors in SDK/AIC Studio/TestPanel graph, **156 source/library files**, no emit |
| Production build | Exit 0, **2,551 modules** transformed, five role packs validated; zero complete developer voice packs remains accurately reported |
| Actual Chromium preview | **11 passing checks**, including behavior context/reset/disablement; actual UI and loopback HTTP; model/recognition fixtures explicitly synthetic |
| Offline desktop Qwen | **27/27 scenarios**, **8/8 valid actual generated choice outputs**, cloud calls 0, external network attempts 0 |
| Git/contract integrity | `git diff --check` passes; all prior generators plus adaptive/behavior descriptor match source |

The new total is the accepted 210 Studio groups plus 38 adaptive/behavior groups and one real package-builder privacy-exclusion group. SQL fixtures and the five validated migrations were not changed. No pgTAP assertion was removed or weakened. Local SQL tests run their original actual roles/claim fixtures; these are not cryptographically verified Firebase sessions.

Edge checks passed for alex-account-status, alex-admin-analytics, alex-admin-update-policy, alex-cloud-chat, alex-mss, alex-mss-authorized-export, alex-save-config, alex-set-analytics-consent, alex-submit-analytics and alex-vin-usage. Evidence and SQL invariant counts: `benchmarks/milestone-7-backend-checks.json`. No functions were deployed or live authenticated requests invented.

## Deterministic/security coverage

The 38 new groups cover AMI gates/recording/permissions, inferred recurrence versus confirmation, failed recognition/execution exclusion, closed catalogs and input rejection, quiet periods/time proximity/cooldown/negative feedback, decay/expiry/rollback, confirmed preference confirmation/revisions/deletion, inactive routine promotion, memory erasure, owner/assistant/role binding, external/model/malformed memory exclusion, non-causal correlations, frequent-command kind, Basic/disabled learning, all six time periods/shift, invalid cycle/personality rejection, failed-command patience, live task hurry acknowledgement, interruption, optional acknowledged banter, no invented success, immediate safety override, bounded deltas/personality stability, five roles, reset/disable/long conversation/context change, expired/foreign snapshots, speech fallback, eleven expressions, absent unsupported controls, bounded ALR choices/no factual rewrite, late owner change, AIC mode/no-cloud boundaries, preset sarcasm opt-out, stale snapshots after deletion, concurrent memory mutation, confirmed time preference, ten-record/midnight bounds, selected-profile nonverbals, task completion during generation, learning revocation before commit and behavior disablement before confirmed preference commit.

The real package builder is exercised with private adaptive/behavior sentinels. Neither manifest nor binary includes them. Existing AIC tool authorization, AMI isolation, AKE/ALE/AWI evidence, AIM/ANTP compatibility and 32 speech lifecycle groups remain covered by full regressions. Style never rewrites an AKE fact/citation, ALE receipt or authorized operation result. Cloud inference has no path from the adaptive/state engine. Existing eligible user cloud requests remain governed by the unchanged AIC/backend.

The inside-transaction AMI host guard was added after privacy review identified that a check only after `execute()` could report revocation after committing a record. Regression tests now assert zero committed observations/preferences when settings change before completion. Snapshots also carry live AMI version stamps; deletion/correction/expiry/recall changes invalidate prepared preferences. Late task completion invalidates generated ongoing-work wording.

## Actual local model evidence and measured resources

`scripts/evaluate-behavior-local.mjs` verifies the existing runtime and model pins before startup:

- llama.cpp **b12977**, commit `1579b02545274244eb159d204218d8dfab37baf0`, existing Windows CPU runtime.
- Qwen2.5 1.5B Instruct Q4_K_M, **1,117,320,736 bytes**, SHA-256 `6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e`.
- Loopback-only `127.0.0.1:8194`, CPU four threads, context 2,048, one parallel slot, GPU layers 0, `--offline`, no web UI; cloud-provider environment variables removed from child environment.

The Node evaluation permits fetch only to that loopback origin. Reported external attempts and cloud calls are both **zero**. This is process-level routing evidence plus runtime offline flags, not OS-wide packet capture or a real Firebase identity test. Synthetic AMI ownership/gates are intentionally fixture authority, never production activation.

The 27 scenarios cover greeting, repeat, failed command/recognition, correction, interruption, hurry with/without an active task, unusual query, acknowledged success, long conversation, routine recognition, preference correction, deletion/decay, cross-owner isolation, all five roles, safety/disablement and Basic/0.02/0.3 AIC routing. **Eight cases actually invoke Qwen generation; the other checks are deterministic**, not 27 independent neural conversations.

All eight generated responses were valid closed JSON choices selecting one approved social variation. Observed full adapter request latency ranged **463.3347–2,674.6052 ms**, mean **1,394.4314 ms**. Runtime observed peak working set was **1,767,796,736 bytes**. These measurements include the real adapter/model request overhead, under concurrent build/regression load, with a tiny corpus; they are not a fair general model benchmark, Android estimate, MOS score or voice/emotion quality metric. No model was asked to invent user preferences or rewrite factual results.

One hundred adaptive snapshots over five synthetic AMI records measured median **7.0082 ms**, p95 **15.1991 ms**, maximum **32.0980 ms**. Serialized active record JSON was **2,786 bytes**, snapshot **1,305 bytes**. The store is the existing in-memory reference, not a native database, encrypted-disk overhead or maximum-quota workload. AMI storage/receipt bounds still apply. New AAI observations are logically recall-eligible for at most 14 days; physical expiry scrubbing requires existing AMI maintenance.

Full raw results, decisions, timings and model outputs: `benchmarks/milestone-7-behavior-local.json`. Existing Qwen/llama resource and license evidence from Milestones 2/5 remains applicable; M7 introduces **no new dataset, model download, runtime dependency or paid API**. Original code/phrases and synthetic fixtures do not establish commercial rights for any unresolved speech voice. No complete prerecorded library was generated.

## Chromium and investigated validation failures

The actual browser test selects an unusual-context preview and sees surprised metadata, resets it, disables simulation and sees neutral metadata. It then verifies network-only ASR is not constructed, offline AKE/ALE bypass the model, creative preview uses the synthetic loopback fixture, local failure has no silent cloud escalation, Basic does not call ALR and unmount aborts a pending real HTTP request. These are actual browser interactions; synthetic model answers are not counted as actual Qwen generation or microphone inference. Physical camera/microphone/speaker behavior is outside this milestone.

Initial restricted-sandbox runs could not execute the PowerShell runtime integrity helper, connect a local HTTP test (`EACCES`), reach the Docker named pipe or control Chromium. Authorized elevated local reruns succeeded; no test was removed, no network destination expanded and no security policy weakened. One later browser run timed out at initial page mounting while concurrent checks were running. Failure diagnostics were added; a subsequent unchanged bounded startup run passed all 11 checks. The first mount timeout's underlying cause was not conclusively established; it is retained as a harness/startup reliability limitation, not misreported as a fixed product defect.

Initial code validation also caught Node's strip-only rejection of TypeScript constructor parameter properties; explicit class fields now match the existing portable execution style. Strict typing exposed explicit narrowing/initialization issues, corrected without `any` or unchecked bypasses. One new test attempted to insert external-origin data through AMI; AMI correctly rejected it. The fixture now asserts that rejection and separately checks untrusted external-category content. Production guards were not relaxed.

## Reproduction

From `C:\Users\kizzc\malvin-ai` in PowerShell, with existing cached runtime/model, Docker and Deno:

```powershell
npm run test:behavior
npm run test:studio
npm run test:mss
node scripts/check-behavior-types.mjs
node scripts/generate-behavior-contract.mjs --check
node scripts/evaluate-behavior-local.mjs
node scripts/check-milestone-7-backend.mjs
node scripts/test-intelligence-preview.mjs
npm run build
git diff --check
```

The backend runner targets only `malvin-db-final`, executes the existing suites using `ON_ERROR_STOP`, checks exact TAP plans/counts/rollback and performs read-only invariant queries before ten Deno checks. It does not initialize databases, run migrations, modify grants or reach remote Supabase. Optional `MALVIN_DOCKER` / `MALVIN_DENO` can point to installed executables. `check-behavior-types.mjs` uses an installed compiler, with `MALVIN_TYPESCRIPT_PATH` override; the current fallback reads the existing neighboring compiler without writing smartphone files. Model evaluation fails if cached pins/readiness are invalid; it does not download replacements or choose remote inference. Local logs are ignored under `.local/behavior-eval/`.

## Closure scope and remaining limitations

Delivered: portable bounded AAI/ABE, authorized AMI persistence/confirmation/decay, owner isolation, role relevance, context/time styles, safety/reset/disable controls, selected-profile speech fallback, future declarative MVE/MAP/FBR interface, actual desktop Qwen bounded selection, regression evidence and native handoff. No new authentication, intelligence mode, Vin allocation, package format, autonomous scheduler or device permission was introduced.

Not validated: subjective appropriateness/naturalness, free-form adaptive conversational generation, calibrated statistical activity learning, real production consent/AMI initialization, native encrypted storage/maintenance, durable notification scheduling, Android resource/lifecycle behavior, unified speech identity, real expressive synthesis/nonverbal assets, physical audio/BLE integration or MVE rendering. Safety input is supplied by the trusted host; ABE is not a medical/emotion/safety detector. The ten-record window, UTC distinct dates and ephemeral cooldown are explicit initial limits.

**M7 implementation and Studio-side validation are complete for review within those boundaries; acceptance remains the user's decision.** No full production/native acceptance is claimed. Milestone 8 remains plan-only and has not begun.
