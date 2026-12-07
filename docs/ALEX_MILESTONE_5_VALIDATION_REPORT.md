# Milestone 5 validation report — AKE / ALE

2026-12-06. Studio portable implementation and desktop validation only. **Studio-side milestone implemented and validated within the limited original-seed/reference-host scope below.** This is not a comprehensive knowledge corpus, production rollout, Android inference/storage acceptance, medical validation or physical NeuralSpine test. Milestone 6 remains plan-only.

## Executed automated checks

| Check | Actual result |
|---|---|
| Full `npm run test:studio` | **176/176 Node test groups**, exit 0; zero failed/cancelled/skipped/todo. Includes the unchanged existing 127, 47 AKE/ALE groups and two additional provisioning/legacy-parser groups. |
| AKE/ALE | **47/47** focused groups, including hundreds of deterministic arithmetic/inverse-property checks inside groups; do not count them as separate TAP groups. |
| Existing AIC / AMI / AWI | **19 / 53 / 44** groups passed in the full Studio suite. |
| Provisioning / handler boundary | **12** provisioning groups including real loopback HTTP and real ANTP framing, plus **one** actual cloud-handler boundary group. |
| Studio auth/self-checks | Active graph checked: **81 files**, including lazy routes; Firebase/backend auth static checks passed; **35/35** engine/package/transfer/audio self-checks passed. |
| Resource/contract drift | AIM/resource/example, AMI, AWI, original AKE catalog/content pins and AKE/ALE host contracts match source. |
| MSS | `npm run test:mss`: **66** source-contract assertions, admin migration source checks and **24/24** executable unit/auth/handler/recognition tests passed. |
| SQL admin | Existing `admin_step_up.sql`: **18/18** runtime pgTAP assertions passed. |
| SQL hardening | Existing `mss_hardening.sql`: **83/83** passed. |
| SQL account isolation | Existing `account_isolation.sql`: **64/64** passed. |
| Additional SQL cloud boundary | `test-local-spindle-cloud.mjs`: **86/86**, comprising the unchanged 83 MSS plus three additional assertions; do not double-count the repeated 83. |
| Database postconditions | All **32/32** public tables retain RLS; zero matching synthetic test accounts; zero MAV methods approved or available after rollback. |
| Deno 2.9.8 | All **10/10** Edge Function entry points passed `check --no-lock --node-modules-dir=none`, exit 0 each. |
| Focused strict TypeScript | Existing tsconfig, TypeScript 5.9.3, AISDK/AKE/ALE, Studio AIC adapter and imported graph: **zero diagnostics**. No assertion about unrelated legacy files. |
| Actual isolated Chromium | **Seven scenario checks** passed with real browser UI/loopback HTTP and labelled synthetic inference responses. Scope below. |
| Production build | Exit 0; **2,539 modules transformed**, five role packs validated. Existing voice library still has zero complete voice packs. |
| Whitespace / scripts | `git diff --check` passed; existing LF/CRLF warnings are informational. Generated contract/resource checks passed. |
| Recorded evidence / cleanup | Final recorded AKE objects pass current validation and exact selected-text/citation/source checks; an actual TCP probe confirmed the evaluation listener on 127.0.0.1:8192 was released. |

The SQL total is **165 existing assertions plus three unique additional checks**. All three original suites were executed under their actual role transitions/synthetic JWT contexts against only existing local `malvin-db-final`, with ON_ERROR_STOP, exact TAP counts/plans, no failed TAP assertions and final ROLLBACK checks. Existing containers were not recreated or migrated. Synthetic claims are not cryptographic Firebase verification. No remote database or production infrastructure was accessed.

No migrations, SQL fixtures, RLS/grants, Edge handlers, secrets or signing keys were changed. MSS tests were source/unit and actual local SQL, not live Firebase or deployed service integration. No MAV method was enabled.

## Actual local Qwen / offline evaluation

Command: `node scripts/evaluate-ake-local.mjs`. Evidence: [milestone-5-ake-local-inference.json](benchmarks/milestone-5-ake-local-inference.json), timestamp `2026-12-06T19:47:12.937Z`.

The checksum-verified existing Qwen2.5 1.5B Q4_K_M and llama.cpp b12977 ran CPU-only on loopback **8192**, offline, four threads, one 2K-context slot. The runtime environment stripped remote inference provider variables. The evaluation rejected any fetch destination outside that loopback origin; AWI used a transport that would fail/count any actual provider call. AIC was Spindle 0.02, offline, cloud consent false, with `allowCloud: true` escalation pressure and an instrumented forbidden cloud port. This is actual desktop inference with synthetic owner/AMI fixtures and host approval, not genuine native authentication.

| Scenario | Actual outcome | Wall time | Actual model calls |
|---|---|---:|---:|
| Grounded fraction definition | Exact installed text and citation, accepted K1 selection | 1,677 ms | 1 |
| Reference-checked light-speed constant | Exact 299792458 value/BIPM citation, accepted K1 selection | 1,388 ms | 1 |
| Academic-role planning | Active-role record selected; unrelated role choices ineligible | 1,114 ms | 1 |
| `(2+3)*4` | ALE value 20 | 2 ms | 0 |
| `1/3 + 1/6` typed fraction | Exact reduced 1/2 | 1 ms | 0 |
| Unknown word | AKE_UNKNOWN, no invented record | 1 ms | 0 |
| Synthetic owner preference | AMI/personal route, tea; no AKE promotion | 3 ms | 0 |
| Current population offline | AWI_OFFLINE_NO_CURRENT_CACHE, no outdated AKE answer | 2 ms | 0 |
| Unsupported weather | AWI_PROVIDER_NOT_CONFIGURED | 1 ms | 0 |
| Creative local conversation | Actual short fictional ALR response | 1,420 ms | 1 |
| Explicit remote reasoning | CLOUD_MODE_RESTRICTION | 0 ms | 0 |

**11/11 scenarios passed; three accepted grounded generations and one actual creative generation. Cloud calls 0; external network attempts 0; provider calls 0.** Unknown knowledge and arithmetic did not ask a model to invent answers. Removing a universal pack left synthetic AMI facts unchanged.

Actual model-selection durations were **1,673 / 1,386 / 1,096 ms**; creative generation took **1,419 ms**. Grounded generation means constrained ID selection followed by deterministic compilation of original text/citations. It does not establish free-form factual reasoning, general calculation accuracy by Qwen or fluent arbitrary paraphrase validation. ALE, not Qwen, produced numerical answers. The observed model-process peak working set was **1,777,139,712 bytes**; model bytes are **1,117,320,736**. No model was shipped to the phone/Spine or newly downloaded.

After the final measured run, subsequent changes added text-recognizer cases, stricter sensor error handling, configured-language mapping and a cancel-before-activation guard. The measured query/model paths and pack bytes were unchanged; these additional changes passed the final full fixtures/typing/build/Chromium checks. Do not represent the live inference run as Android testing or physical sensor validation.

## Retrieval, memory and storage measurement

The six-pack seed has **25 records / 17 domains / 17,491 body bytes**, plus **3,419** compact catalog bytes and **1,231** license-notice bytes: **22,141 bytes** excluding indexes/filesystem overhead. The generated developer TypeScript bundle is **23,996 bytes** and is an alternate embedding, not an additional native database requirement. The deterministic index measured **216 tokens / 3,821 serialized bytes**. Installation/index build took **10.5394 ms**. Observed JavaScript heap delta was **434,072 bytes**, without forced GC; allocator/GC effects make that a noisy measurement, not a hard budget.

Across **1,000 actual deterministic lookups**, median was **0.0483 ms**, p95 **0.1289 ms**, maximum **1.8886 ms** on this desktop. These are local original-content lookups, not network requests or simulated timings. They do not predict large-corpus scaling or Android performance. Bounds still apply before larger approved datasets can be installed.

Reference staging/storage is in-memory and quota-based, not a durable Android filesystem. Disk-full/commit failure is injected via the trusted activation callback and preserves the prior version; no actual device disk was filled. No archive format is supported, so unpacking-bomb/path handling is excluded by format rather than tested as a decompressor. Native implementations need independent actual capacity, file integrity, atomic commit/recovery and OS-kill tests.

## Focused test coverage

The 47 groups cover parser precedence/unary/powers/rounding; malformed/code-like/overflow/depth/token inputs; arithmetic inverse properties; percentage/fraction/ratio edge cases; exact conversion factors and dimensional/temperature checks; calendar/leap/UTC validation; routines/durations; unique/no/non-unique linear solutions; bounded Welford statistics; noncoercing numeric/Boolean comparisons; DAG order/cycles/proposal-only execution; closed commands; and host-authorized sensor unit/age/quality/device/error checks.

Knowledge tests cover all seed pins and requested domains; exact/unknown/ambiguous dictionary entries; Unicode normalization/language/domain filtering; all five role priorities and recommendations; stale/future/conflicting claims; conflicts beyond the result cutoff; forged/extra/poisoned records/catalogs; unsafe provenance schemes; wrong size/hash/schema/UTF-8; install approval/version/runtime/dependency/capacity; concurrent/empty/uncooperative/cancelled streams; cancellation during hash before activation; rollback/idempotence/downgrade; snapshot isolation; live owner/role/resource changes; clock rollback; strict model IDs/fields and role constraints; AIC/AMI lifecycle routing; external-origin denial; no cloud fallback; resource cache invalidation; and actual ANTP resource exclusion/legacy arithmetic compatibility.

These are deterministic/fixture tests, including mocks for optional model output and failure injection. Only the separate benchmark demonstrates actual Qwen inference. Known instruction detection is defense in depth; trusted catalogs and hard authorization/data-dispatch boundaries remain necessary. Literal claim-key/value comparison is not general semantic contradiction detection. Source review labels are not model-generated proof or clinical authority.

## Chromium regression and investigation outcomes

The isolated real headless Chromium test used a loopback Vite server and blocked external HTTPS. It verified: installed AKE knowledge with provenance and no model request; ALE unit conversion without a model; configured ALR HTTP request/rendering; existing deterministic arithmetic priority; visible runtime failure with no cloud escalation; Basic denial; and request abortion on unmount without browser exceptions. Model replies in this browser test are clearly labelled synthetic. Actual Qwen was tested separately above.

Initial failures were investigated, not hidden:

- An expiry fixture used identical validFrom/expiresAt, correctly failing the production record validator. The fixture now establishes a valid interval ending at the intended stale date; expiry validation remains strict.
- The old browser prompt began with a factual `Explain` intent, now intentionally selected by AKE, so waiting for an ALR fixture response timed out. The suite now explicitly tests AKE/ALE first and uses an open-ended fictional-writing intent for the retained ALR success/failure/Basic/cancellation assertions. No cloud/permission assertion was weakened.
- An evaluation incorrectly expected an offline-cache error for weather, which has no provider. It now separately tests supported-provider population while offline and unsupported weather, preserving both rejections.
- Actual Qwen selected K3 from another role's planning records in an exploratory run. Ranked active-role records now constrain eligible model IDs, while other evidence remains inspectable; the final actual run selected the academic record and an adversarial K3 fixture preserves this guarantee.
- Strict TypeScript initially reported possibly missing catalog entries and unknown model JSON. Control-flow rejection/narrowing was corrected without `any`, suppressed diagnostics or unchecked request-data casts.

No test was removed to obtain passing results. The legacy calculator's range/parenthesis behavior was explicitly preserved when sharing its parser. Source review also added fail-closed sensor-host error/negative-time/empty-device checks and ensured cancellation after integrity verification cannot invoke activation.

## Acceptance and remaining limitations

| Planned stage | Result |
|---|---|
| 5.0 audit/selection | Existing deterministic calculator, role resources and knowledge port reused; small original MIT seed selected, no encyclopedia download. |
| 5.1 contracts | Closed v1 records/manifests/commands/results and portable native host contracts implemented; no AIM/ANTP schema change. |
| 5.2 retrieval | Bounded lexical indexing/ranking, language/domain/role/validity, explicit absence/ambiguity/conflict and attributed evidence implemented/tested. |
| 5.3 logic | Fifteen deterministic operations plus separate authorized raw-sensor reporting implemented/tested; no generated code or device execution. |
| 5.4 lifecycle | Pinned bounded streaming, atomic in-memory update, rollback/dependencies/capacity reference and native interfaces implemented; native durable storage remains unimplemented. |
| 5.5 integration/evaluation | Studio/AIC ports and actual offline Qwen, local-memory separation, mode/cloud denial, real browser/loopback and regressions verified. |
| 5.6 handoff | Five requested reports/plan plus resource/host contracts and evidence delivered. Android/firmware untouched. |

Remaining limitations: only English and a 25-record illustrative seed; no comprehensive/high-stakes corpus; conservative intent/privacy matching; no arbitrary symbolic algebra or timezone/DST reasoning; IEEE-754 limits; no calibrated credibility or general prose truth detection; no persistent native catalog/index/crash recovery implementation; no physical sensor or Android Qwen/speech coexistence/thermal/BLE validation; no real Firebase login or remote backend deployment test in this milestone. Original/provenance/licensing presentation and native catalog authenticity require product review before distribution. Existing absence of complete developer voice packs remains unrelated.

These limitations are explicit scope/native/data dependencies. No paid dependency or production deployment is needed for the delivered Studio reference. Stop at Milestone 5; Milestone 6 is unimplemented.

## Exact local rerun commands

From `C:\Users\kizzc\malvin-ai`:

```powershell
npm run test:ake
npm run test:studio
npm run test:mss
node scripts/test-intelligence-preview.mjs
node scripts/evaluate-ake-local.mjs
node scripts/generate-ake-resources.mjs --check
node scripts/generate-ake-contract.mjs --check
node scripts/test-local-spindle-cloud.mjs
npm run build
git diff --check

$deno = 'C:/Users/kizzc/AppData/Local/Microsoft/WinGet/Packages/DenoLand.Deno_Microsoft.Winget.Source_8wekyb3d8bbwe/deno.exe'
Get-ChildItem supabase/functions -Directory | Where-Object { Test-Path (Join-Path $_.FullName 'index.ts') } | ForEach-Object {
  & $deno check --no-lock --node-modules-dir=none (Join-Path $_.FullName 'index.ts')
  if ($LASTEXITCODE -ne 0) { throw "Deno check failed: $($_.Name)" }
}
```

The model command requires the previously installed verified runtime/model and a free loopback port 8192; it does not download replacements or kill another service. It stops its own child and writes ignored logs under `.local/ake-eval/`. Chromium creates/closes its own temporary isolated browser profile/server. The focused compiler was reused read-only from an existing local installation; no smartphone files were changed.

For all three existing SQL suites, use the exact checked Docker runner documented in the Milestone 4 closure report, with the same **18/83/64** expected counts against only `malvin-db-final`. This milestone actually executed that checked approach and verified postconditions; do not run the fresh-container migration script over an existing validation database.
