# Milestone 4 final validation and closure report

Closed 2026-12-06. **PASS: the original Studio-side Milestone 4 acceptance criteria are satisfied within the bounded structured-provider and extractive-generation implementation described here.** This is not Android acceptance, production deployment, unrestricted web search or unrestricted model-written summarization. Milestone 5 has not started. Live requests/local inference, fixture tests and unverified native behavior are distinguished below.

## Executed automated checks

| Check | Actual result |
|---|---|
| AWI suite | 44/44 tests passed, including mocked transport security, real bounded stream parsing, cache/authority/routing, scalar comparisons, local selection and AMI retention. |
| Existing AIC | 19/19 passed after preserving the legacy external-web-data behavior while restricting new AWI/private ports. |
| Existing AMI | 53/53 passed. |
| Cloud-handler boundary | 1/1 passed; denied reservation never reaches a remote provider. |
| Provisioning | **10/10 passed**, including the previously blocked real loopback HTTP adapter test, real ANTP framing, AIM variants/legacy/tamper checks and AWI-cache exclusion. No filters or skipped tests. |
| Studio auth/self-checks | Module graph/auth checks passed; 35 engine/package/transfer/audio self-checks passed. |
| MSS | 66 source-contract assertions, admin migration source checks and 24 executable unit/auth/handler/recognition tests passed. |
| Focused strict TypeScript | TypeScript 5.9.3: zero diagnostics for AISDK/AWI, AIC Studio adapter, desktop adapter/imported graph under existing tsconfig. Not a claim about all unrelated legacy files. |
| Production build | Passed, 2,530 modules transformed; five roles validated. Existing voice validation reports zero complete voice packs. |
| Generated contracts / whitespace | AIM/resource, AMI and new AWI artifacts match source; git diff --check passed with existing LF/CRLF informational warnings. |
| Recorded evidence compatibility | All six final live objects pass the current runtime validator and exact selected-fact/citation/source-URL checks. Seven approved HTTP responses, three generated results and zero cloud calls were independently asserted from the artifact. These artifact checks are local replays, not additional provider requests. |
| Full `npm run test:studio` | Exit 0: **127/127** Node test groups passed; zero failed, cancelled, skipped or todo. All three contract drift checks passed at the end of the command. |
| `admin_step_up.sql` | **18/18** runtime pgTAP assertions passed on existing `malvin-db-final`; exact TAP plan and rollback verified. |
| `mss_hardening.sql` | **83/83** runtime pgTAP assertions passed; exact plan and rollback verified. |
| `account_isolation.sql` | **64/64** runtime pgTAP assertions passed; exact plan and rollback verified. |
| Additional SQL cloud boundary | `test-local-spindle-cloud.mjs`: **86/86**, comprising the same 83 MSS assertions plus three additional mode-isolation assertions. Do not double-count the repeated 83. |
| Database postconditions | **32/32 public tables retain RLS**, zero matching synthetic test accounts, zero MAV methods approved or available after rollback. |
| Deno 2.9.8 | **10/10** Edge Function entry points passed `check --no-lock --node-modules-dir=none`, each exit 0. |
| Actual Chromium preview regression | All five scenario checks passed, using real loopback HTTP and labelled synthetic model responses; scope below. |
| Runtime cleanup | Subsequent actual TCP probe returned connection refused on `127.0.0.1:8191`; evaluation listener released. |

The final full Studio command passed all **127 Node groups** (19 AIC + 53 AMI + 44 AWI + one handler + ten provisioning), plus its authentication checks, 35 self-checks and generated-contract checks. MSS executable tests separately passed 24/24. SQL separately passed all **165 existing assertions**, plus **three unique additional mode-isolation assertions**. These different check layers are not combined into one misleading test total.

The prior split run's loopback EACCES was an execution-environment limitation. The final elevated run executed that unchanged test successfully, without name filters. No tests were removed, skipped, weakened or changed to obtain this result; no implementation failures requiring correction were found in this closure run.

## Resolution of the earlier execution limitation

The earlier automatic approval-review usage-limit failure has cleared. Elevated execution was available for the final full Studio suite, final live provider/local-model evaluation, Chromium preview regression, local SQL suites and all ten Deno checks. They actually executed successfully. **No elevated reruns from the previous report remain outstanding.**

Existing containers were reused without deletion, recreation or migration application. No migrations, SQL fixtures, permissions, production Edge Function logic, signing keys, secrets, smartphone files or firmware were changed. No deployment, paid infrastructure or provider account was created. Local SQL fixtures rolled back. Fresh SQL/Deno results are now final Milestone 4 evidence rather than historical results.

## Actual network and actual local inference

The final `node scripts/evaluate-awi-live.mjs --model` run completed after metadata, rate-slot and transport-deadline hardening, through the real AIC AWI port, Node pinned-DNS transport and existing actual local inference adapter. Evidence: `docs/benchmarks/milestone-4-awi-live.json`, timestamp `2026-12-06T19:15:26.633Z`.

- Seven provider HTTP responses were recorded, all HTTP 200: two English Wikipedia requests, two Crossref requests and three Wikidata requests.
- Three actual Qwen 1.5B local generations returned schema-valid extractive fact selections; all three were accepted.
- No Gemini/cloud calls, provider keys, real owner data or Firebase/Supabase credentials were used.
- Consent/owner/mode were explicit synthetic evaluation fixtures, not genuine native authentication.
- The actual evaluation mode was **Spindle 0.02**, with `allowCloud: true` escalation pressure, cloud consent disabled and a cloud-call counter. It retrieved public information and used the actual local Qwen adapter with **zero cloud calls**.
- The model runtime was checksum-verified llama.cpp b12977, CPU-only, offline, one 2K-context slot, on loopback 8191; model artifacts/provenance are the existing Milestone 2 pins. No paid dependency or model download was required for this run.

| Public synthetic scenario | Wall time | Evidence result |
|---|---:|---|
| Reference: photosynthesis | 4,846 ms | Two sources; answered with accepted local selection and deterministic citations. |
| Academic: solar-energy research | 4,279 ms | Three Crossref metadata sources; answered with accepted local selection. |
| Structured quantity: Berlin population | 1,992 ms | One entity source; partial because same-date quantities conflicted. Conflicting quantities withheld, one non-conflicting dated fact retained. No synthesis of the conflict. |
| Compare sources on photosynthesis | 3,556 ms | Three documents across Wikipedia/Wikidata; answered with accepted local selection. This does not establish source independence. |
| Latest solar-energy papers | 527 ms | Three metadata sources but no eligible current evidence; partial/insufficient, no invented current answer. |
| Current weather in Berlin | 1 ms | Unavailable without a network request; no approved commercial weather provider. |

The final local-model selections took **4,093 / 3,593 / 2,549 ms**. Each actual Qwen generation returned `{"factIds":["F1"],"intro":"The sources report:"}`. The program resolves aliases and compiles source quotations, numbers and citations. Accepted output cannot invent unsupported factual text or URLs. This is extractive evidence-grounded generation, not unrestricted free-form summaries or a general reasoning-quality benchmark.

The earlier exploratory run produced timeouts and rejected longer model-ID output, motivating the already documented separate synthesis budget and short aliases. This final measured rerun exercised the final hardening and supersedes the earlier pending-live status; it does not erase those exploratory observations.

For compatibility AIC maps a returned partial web result to outer status `answered`; consumers must inspect **`result.web.status`, freshness, limitations and answerFactIds**. The numerical and latest-paper cases retained nested status `partial`; the latter had zero eligible answer facts and explicit insufficient-evidence text. HTTP success and AIC's outer status must not be presented as complete factual verification.

No latency percentiles, uptime, Android throughput, battery, thermal or commercial reliability claims follow from these six queries. A future result may legitimately be partial or unavailable. Current publication completeness and general prose truth were not validated.

## Authorization, isolation and integrity conclusions

| Required boundary | Evidence and conclusion |
|---|---|
| AIC authorization | Existing AIC tests exercise mode/consent/connectivity, tools, live permissions/confirmation/acknowledgements, external-origin denial and owner/context snapshots. AWI additionally denies missing `web.read`, Basic, private context, declined query approval and changed authority during retrieval. Untrusted provider text cannot dispatch tools or change authorization. |
| AMI owner isolation | All 53 AMI groups passed, including in-memory and actual SQLite reference behavior, cross-owner/Ale-X reads/mutations/search/export isolation, initialization gates, correction/deletion/expiry invalidation, revision contention and private cloud exclusion. Database account-isolation 64/64 also passed. Synthetic JWT contexts are not cryptographic Firebase-token tests. |
| External knowledge separation | Scoped external cache contains public evidence. Retention requires separate approval plus existing AMI gates/write policy; retained snapshots are `external_knowledge` / `inferred`, never confirmed owner facts. No automatic conversation-memory initialization or private-history disclosure. Actual ANTP builder tests exclude AMI/working state and evolving AWI cache/runtime settings. |
| Citation and numeric integrity | Source/fact references and unique citations are validated. Local-model output selects eligible IDs only; factual text, quantities and source links are compiled deterministically. Fixtures reject fabricated references, malformed metadata, unknown aliases and revival of outdated facts. All final live objects pass the current validator. Provider claims can still be false; citation correctness is not a universal truth guarantee. |
| Provider restrictions | Only reviewed Wikipedia/Wikidata/Crossref structured endpoints are registered. Tests cover URL allowlists, schemes/credentials/ports/duplicate keys, public-address classification, private DNS rejection, pinned lookup/TLS identity, same-origin redirects, HTTP status, compression rejection, streamed bytes/depth, physical request limits, quotas/retries/Retry-After and deadlines. Live requests used only approved origins. |
| Mode / cloud boundary | Basic's advanced-web denial remains. 0.02 can retrieve authorized public evidence and invoke the actual local Qwen adapter without cloud inference. Explicit cloud attempts and provider/model failures do not escalate. 0.3 cloud still requires its separate mode/consent/connectivity/backend authorization. Internet access alone is insufficient. |
| Backend cloud accounting | The actual cloud handler test confirms reservation denial prevents provider calls. Additional SQL resolves the bound MSS session, proves valid advanced security clearance, then verifies a saved 0.02 configuration still receives `connected_mode_required` from the Cloud Vin reservation RPC under `authenticated`. Local retrieval/inference did not reserve Cloud Vins. Existing Vin accounting was unchanged. |
| MSS / account restrictions | Fresh 165 runtime assertions preserve TOTP, MAV, MPC, active-account, ownership, export and administrative boundaries; test fixtures roll back. MAV methods remain unavailable. AWI does not export MSS records or entitlements into installed Ale-X. |

These are supported Studio/reference-host conclusions, not a claim that synthetic host approval proves genuine owner consent or native device ownership. No live Firebase authentication, remote Supabase integration or deployed official export was tested in this closure run.

## Chromium and final Edge checks

`node scripts/test-intelligence-preview.mjs` launched actual isolated headless Chromium and a loopback Vite server, blocked external HTTPS and used clearly labelled synthetic model responses. All five scenario checks passed:

1. Preview submission reached the configured local HTTP adapter and rendered its labelled response.
2. Supported arithmetic remained deterministic without another model request.
3. Runtime HTTP failure was visible in 0.3 without silent cloud escalation.
4. Basic did not call the configured reasoning runtime.
5. Unmount aborted the real pending HTTP request; no browser exceptions were observed.

This verifies the unchanged ordinary Studio preview regression. It is not a new AWI browser workflow, real-model browser generation, camera test or genuine Firebase login. AWI's actual provider-plus-Qwen pipeline was exercised through the CLI AIC integration. Normal Studio preview still does not automatically register AWI; a trusted host must supply consent, transport and source presentation.

The Deno checks covered `alex-account-status`, `alex-admin-analytics`, `alex-admin-update-policy`, `alex-cloud-chat`, `alex-mss`, `alex-mss-authorized-export`, `alex-save-config`, `alex-set-analytics-consent`, `alex-submit-analytics` and `alex-vin-usage`. All ten passed on installed Deno 2.9.8. The focused TypeScript check used an already installed compiler as a read-only tool; it did not edit the smartphone project or install dependencies.

## Original acceptance criteria disposition

| Baseline gate | Disposition |
|---|---|
| 4.0 provider/contract audit | PASS: versioned contracts, reviewed provider rights/access/attribution/costs, three structured adapters, no paid or unsupported general-search dependency. |
| 4.1 safe transport | PASS for the developer reference host: adversarial fixture coverage plus actual approved HTTPS retrieval, pinned DNS/TLS, bounded manual redirects/streams/timeouts/cancellation. Native equivalents remain future integration. |
| 4.2 deterministic provider | PASS: attributed bounded records, dates/quantities, schema rejection, deterministic citations, scoped TTL/cache, explicit missing/conflicting/stale outcomes. Credibility/ranking is heuristic, comparison is literal scalar. |
| 4.3 AIC / ALR / AMI integration | PASS: existing router/memory reused, query approval and privacy gates, Basic denial, real 0.02 retrieval plus local generation, zero remote AI, explicitly approved inferred external snapshots only. |
| 4.4 real provider evaluation | PASS: final seven HTTP 200s and three accepted actual Qwen generations recorded separately from fixtures and synthetic authorization. Current/unsupported cases report their limitations. |
| 4.5 regression / handoff | PASS: full Studio/MSS, fresh SQL, ten Deno checks, strict focused typing, production build, native host/schema/license handoff; legacy packaging preserved and no app/firmware changes. |

The authorization's validation topics—factual, academic, numeric, current, multi-source, conflict/missing/stale/offline, failure/rate-limit/cancel/deadline, injection/private-query/citation, owner isolation, AMI integration, actual local inference and cloud rejection—have evidence at their appropriate fixture, runtime or live layer. No remaining Studio-side test blocker prevents Milestone 4 closure.

## Fixture/security coverage

Fixtures cover reference/academic/numeric parsing, publication dates and counts, multiple providers/document budgets, exact scalar agreement/contradiction, no unsupported missing-data answer, recent retrieval vs old measurement, old paper vs fresh citation counter, fresh/stale/offline cache, short current-cache window, owner/Ale-X isolation, provider errors, long Retry-After, one retry, cancellation/deadline even for an uncooperative fixture, permission/mode/private/consent denial, sensitive-query suppression, minimized disclosure, authority changes during retrieval, stored instruction exclusion, constrained model facts/citations, device/knowledge/current routing, AIC cache invalidation, zero cloud escalation, explicit AMI retention, fixed URLs, unsafe IPs, DNS pinning/TLS, redirects, status/encoding/body/depth limits, concurrency/dedup/rate scheduling, synthesis fallback, cache capacity/corruption and all named memory gates.

Mocked HTTPS options prove that the reference requests a pinned address with original SNI/certificate verification. They do not prove every native implementation, proxy environment or operating-system resolver is equivalent. Real HTTP success additionally establishes actual connectivity during the recorded run, but not a comprehensive adversarial DNS/TLS audit.

Sensitive-query filters are tested defense in depth, not a guarantee of complete multilingual DLP. Actual safety requires trusted context provenance, explicit public-query review and no AMI/history attachment. Heuristic instruction detection cannot recognize all attacks; hard boundaries prevent external content from gaining tool/policy/memory-write authority. Scalar comparison is not general semantic contradiction resolution. Credibility numbers are uncalibrated source-ranking heuristics.

## Reproduction

From `C:\Users\kizzc\malvin-ai` in PowerShell:

```powershell
npm run test:awi
npm run test:ami
npm run test:studio
npm run test:mss
node scripts/test-intelligence-preview.mjs
npm run build
node scripts/generate-intelligence-contracts.mjs --check
node scripts/generate-ami-contract.mjs --check
node scripts/generate-awi-contract.mjs --check
git diff --check

# Small public queries only; optional model flag requires existing verified local artifacts.
node scripts/evaluate-awi-live.mjs
node scripts/evaluate-awi-live.mjs --model

# Existing local regression infrastructure; no migration/deployment/recreation.
node scripts/test-local-spindle-cloud.mjs

# Installed local Deno used for this closure run; no deployment.
$deno = 'C:/Users/kizzc/AppData/Local/Microsoft/WinGet/Packages/DenoLand.Deno_Microsoft.Winget.Source_8wekyb3d8bbwe/deno.exe'
Get-ChildItem supabase/functions -Directory | Where-Object { Test-Path (Join-Path $_.FullName 'index.ts') } | ForEach-Object {
  & $deno check --no-lock --node-modules-dir=none (Join-Path $_.FullName 'index.ts')
  if ($LASTEXITCODE -ne 0) { throw "Deno check failed: $($_.Name)" }
}
```

The complete Studio command includes the three contract drift checks and all 44 AWI tests, and requires local loopback access. The final live run used `--model`; the deterministic-only variant above is optional, not an additional pending gate, and overwrites the same public benchmark artifact. The model evaluation requires a free loopback port 8191, verifies the runtime/model and stops its own child. It does not kill another service to obtain a port. Logs stay in ignored `.local/awi-eval/`; public JSON evidence contains synthetic queries/public provider results only. Chromium's executed command was `node scripts/test-intelligence-preview.mjs`; it closes its temporary isolated browser/server.

The three unchanged SQL suites were executed by streaming their UTF-8 content, prefixed with `set search_path=public,extensions;`, into `docker exec -i malvin-db-final psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -At`. The runner checked exit 0, no `not ok`, exact `ok` counts **18/83/64**, exact `1..N` plans and `ROLLBACK`. Reproduce the same checked invocation without modifying containers or fixtures:

```powershell
@'
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const docker='C:/Users/kizzc/AppData/Local/Programs/DockerDesktop/resources/bin/docker.exe';
for(const [file,expected] of [['admin_step_up.sql',18],['mss_hardening.sql',83],['account_isolation.sql',64]]) {
  const input='set search_path=public,extensions;\n'+readFileSync('supabase/tests/'+file,'utf8');
  const r=spawnSync(docker,['exec','-i','malvin-db-final','psql','-X','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres','-At'],{input,encoding:'utf8',timeout:60000,maxBuffer:2e6});
  const out=r.stdout||'';
  const count=out.split(/\r?\n/).filter(x=>/^ok \d+\b/.test(x)).length;
  if(r.status!==0||/^not ok/m.test(out)||count!==expected||!new RegExp('^1\\.\\.'+expected+'$','m').test(out)||!/^ROLLBACK$/m.test(out)) {
    console.error(out,r.stderr);throw Error(file+' failed');
  }
  console.log(`PASS ${file}: ${count}/${expected}, plan and rollback verified`);
}
'@ | node --input-type=module
if ($LASTEXITCODE -ne 0) { throw 'Local SQL validation failed' }
```

## Remaining limitations and integration dependencies

Native secure cache, genuine query/owner permission, Android DNS/TLS/decoded-body enforcement, app-wide quota coordination, background/OS-kill/network/metered behavior and source/attribution/partial-state presentation are unimplemented/unverified dependencies. BLE/IR/audio/phone-service preservation has not been hardware-tested here. No new normal Studio search UI, deployed backend, unrestricted general search, native app or firmware capability is claimed.

Source credibility is an uncalibrated ranking heuristic; scalar comparison is not general prose truth adjudication or proof of independent sources. The fixed freshness window cannot prove a dataset is complete/latest. Sensitive-query checks are not complete multilingual DLP. Provider/global aggregate rate policies and redistribution/attribution need release review. Persistent native cache integrity/lifecycle requires its own tests. Originating-request cancellation can affect coalesced waiters; a shorter AIC host deadline may end retrieval before AWI's maximum deadline.

These are explicit scope/native/product limitations, not outstanding elevated validation failures. Zero complete developer voice packs remains an existing content dependency, unrelated to AWI. No fresh database replay/schema-diff/concurrency automation was necessary for this unchanged SQL architecture; this closure reran its transactional security suites, not a new migration installation. Prior clean-install and concurrency evidence remains historical.

## Closure-run changed files

- `docs/benchmarks/milestone-4-awi-live.json`: replaced prior evidence with the actual final provider/local-model run.
- `docs/ALEX_MILESTONE_4_VALIDATION_REPORT.md`: final measured results, acceptance decision, commands and scope limitations.
- `docs/ALEX_AWI_MILESTONE_4_IMPLEMENTATION_REPORT.md`: synchronized earlier pending-validation statements with final successful results.
- `docs/ALEX_AKE_MILESTONE_5_IMPLEMENTATION_PLAN.md`: removed the resolved Milestone 4 rerun dependency; retained the explicit approval/no-implementation gate.

No production implementation or test source changes were necessary. The build refreshed ignored output and performed its existing development-recognition asset cleanup. **Stop here: Milestone 4 is closed for Studio; Milestone 5 is not authorized by this report.**
