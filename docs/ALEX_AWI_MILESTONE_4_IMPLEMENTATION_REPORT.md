# AWI Milestone 4 implementation report

2026-12-06. Studio-side AWI code, interfaces and developer evaluation are implemented and final Studio-side validation is closed: full Studio 127/127, existing SQL 165/165, ten Deno checks, Chromium regression, final live provider/local-model evaluation and production build passed. See the validation report for acceptance scope and limitations. No production deployment, smartphone/firmware change, paid dependency or Milestone 5 implementation occurred.

## Implemented behavior

AWI is a portable module behind the existing AIC web port, not a competing intelligence router or memory system. It detects explicit search/academic/population/comparison/current intents, minimizes a public query, obtains host approval and routes to reviewed structured providers. Source retrieval/extraction, heuristic relevance/credibility, scalar fact comparison, freshness, citation compilation, scoped caching and answer construction are separate modules.

Implemented providers are English Wikipedia extracts, Crossref bibliographic metadata, and Wikidata descriptions/population claims. General factual retrieval, academic metadata and supported numbers have actual live evaluation evidence. Unsupported current weather/news/general search is unavailable, not silently redirected to a personal free tier or remote AI. Other providers were evaluated and recorded but remain disabled/interface-only.

AIC prefers supported device information; private memory remains under all existing named initialization gates and cannot be sent to AWI. Confident local knowledge may satisfy a non-current request. Current requests bypass that shortcut. AWI then uses valid scoped cache or explicitly approved retrieval. Ordinary ALR/cloud routing remains separate. Spindle 0.02 never calls remote AI; AWI failures do not escalate to Gemini in 0.3 either. No Cloud Vin reservation or accounting-weight change was added.

Cached results preserve source/publication/retrieval/expiry/attribution. Time-sensitive queries have a short cache age and cannot treat an old measurement or a newly retrieved citation count as a current publication. Offline stale reference fallback is marked partial/stale. Same-date conflicting quantities are not resolved automatically; general prose contradiction detection remains a limitation. Matching assertions are not proof that sources are independent.

The optional existing ALR adapter generates constrained JSON selections of eligible facts. IDs are mapped from short aliases; exact content, numbers and citations are compiled deterministically. Unknown IDs/prose/extra fields/unsupported quantities cannot become an answer. Failed synthesis keeps deterministic evidence when the remaining overall deadline permits. This is extractive evidence-grounded generation, not unrestricted model-written summarization.

## Security and preservation

The injected authority supplies live verified owner/Ale-X/mode/permission/epoch/connectivity/private-context state. Explicit query approval is separate from connectivity and retention approval. Sensitive-query checks and a private-context denial prevent known disclosure paths, while history/AMI/biometrics/credentials are absent from the query interface. Pattern detection is not complete DLP; native provenance and explicit review remain essential.

The Node evaluation transport only accepts fixed documented HTTPS endpoints. It vets DNS answers, pins a checked address in the TLS connection, verifies the original hostname/certificate, rejects unsafe IPs/schemes/ports/credentials, revalidates bounded same-origin redirects and shares a physical request budget. JSON is bounded before allocation, with content/encoding/shape/depth limits. Rate slots, Retry-After, concurrency, timeout and cancellation are bounded. Production-wide aggregate coordination is not established by one in-process limiter.

Retrieved content remains untrusted. It cannot grant permissions, change MSS/AIC/AMI policy, execute tools or start further searches. Known instruction-like content is excluded; heuristics are not universal semantic protection. The production boundary rests on typed/validated dispatch and host authority, not model obedience. No source/citation number or security decision relies solely on Qwen.

External cache is distinct from owner memory. Optional retention requires separate approval plus existing AMI gates/recording/write permission and stores an inferred external_knowledge snapshot with provenance. It never becomes a confirmed owner fact. Existing AMI content limits can reject oversized snapshots. Source expiry remains explicit even if the historical snapshot has a longer memory-retention interval.

AIM/ANTP formats and closed schema, selected voice packaging, roles, legacy compatibility, authentication/MSS, firmware and Vin allowances were preserved. A new actual-builder test excludes evolving web caches/runtime settings from ANTP. There is no provider secret or cache in the package. Normal Studio preview does not automatically register AWI: a trusted developer/native host must supply consent, transport and source presentation. The supplied CLI is an evaluation harness, not a production Studio search UI.

## Actual measured evidence

`docs/benchmarks/milestone-4-awi-live.json` records seven HTTP 200 responses across the three structured providers, six query scenarios and three accepted actual Qwen 1.5B local generations. No credentials, real owner data or cloud inference were used. Reference, academic and comparison answers had accepted extractive model selections. Numerical conflict and insufficient-current-evidence cases remained partial; unsupported weather remained unavailable.

The first evaluation exposed long synthesis/provider timing and overly long model IDs. The completed implementation bounds synthesis separately and uses aliases; unsupported output remains rejected. An initial legacy AIC test regression was corrected by scoping AWI's stronger dispatch rule to AWI/private ports, rather than weakening the legacy test. After execution approval became available, the final live rerun exercised metadata/rate-queue/transport-deadline hardening: seven HTTP 200 responses and three accepted actual Qwen generations, zero cloud calls. The benchmark file now contains that final run; measured timings and partial-result distinctions are in the validation report.

The final complete `npm run test:studio` passed 127/127 Node groups, including 44 AWI, 53 AMI, 19 AIC, one cloud-handler boundary and all ten provisioning groups, including real loopback HTTP. Its 35 self-checks, auth checks and three contract checks also passed. MSS source/unit regressions, fresh local SQL 165/165 plus three additional unique mode-isolation assertions, all ten Deno checks, focused strict TypeScript, actual Chromium preview regression and production build passed. No tests or implementation code were changed during closure to obtain these results. Exact counts/commands/limits are in the validation report.

## Changed files

This list is this milestone's scope; the repository already contained extensive earlier uncommitted changes.

| File | Change |
|---|---|
| src/studio/awi/types.ts | Versioned policy, source/fact/result, authority, transport/provider/cache contracts. |
| src/studio/awi/policy.ts | Intent/query minimization, privacy and endpoint policy, bounded JSON/normalization. |
| src/studio/awi/providers.ts | Three structured provider adapters, registry/routing and evaluated-but-disabled provider inventory. |
| src/studio/awi/evidence.ts | Source ranking/validation, scalar comparison, freshness, deterministic citations/answers and strict local selection. |
| src/studio/awi/cache.ts | Bounded cloned owner/Ale-X public-evidence cache. |
| src/studio/awi/engine.ts | Live authority/approval, retrieval orchestration, limits, retries, rate scheduling, deduplication and optional ALR. |
| src/studio/awi/aic.ts | Existing AIC web port and explicit external-snapshot AMI retention. |
| src/studio/awi/native.ts | Native host/cache/network/background/source presentation interfaces only. |
| src/studio/awi/schema.ts | Machine-readable schema and host-contract source. |
| src/studio/aic/types.ts | Optional web evidence and compatible web-port capabilities. |
| src/studio/aic/core.ts | Adjusted task priority, offline AWI cache support, private/external routing restrictions, validated metadata and no indefinitely retained AWI results. |
| src/studio/aisdk/index.ts | Additive AWI exports; SDK contract 0.4.0, independent of AIM native-runtime version. |
| scripts/lib/awi-node-transport.mjs | Developer reference with DNS pinning/TLS/stream/status/redirect/request-budget enforcement. |
| scripts/awi.test.mjs | 44 focused fixture/transport/AIC/cache/AMI/security tests. |
| scripts/evaluate-awi-live.mjs | Small authorized public-query and optional actual local-model evaluation; runtime cleanup and evidence. |
| scripts/generate-awi-contract.mjs | Generate/check result schema and host contract. |
| scripts/intelligence-provisioning.test.mjs | Additional web-cache/runtime exclusion regression for real ANTP builder. |
| package.json | test:awi; include AWI tests and schema check in test:studio. |
| .gitignore | Ignore local AWI evaluation runtime logs. |
| docs/schemas/alex-awi-result-v1.schema.json | Generated closed evidence schema. |
| docs/schemas/alex-awi-contract-v1.json | Generated default policy/provider/host requirements. |
| docs/benchmarks/milestone-4-awi-live.json | Actual public network/local-model evidence with synthetic approval context. |
| docs/ALEX_AWI_MILESTONE_4_IMPLEMENTATION_REPORT.md | This scope and implementation report. |
| docs/ALEX_AWI_SMARTPHONE_INTEGRATION.md | Standalone AISDK/native integration and security/presentation requirements. |
| docs/ALEX_MILESTONE_4_VALIDATION_REPORT.md | Final executed tests, measured results, acceptance/closure decision, commands and remaining native/product limitations. |
| docs/ALEX_AWI_PROVIDER_LICENSE_AND_COST_REPORT.md | Current provider rights/access/cost and disabled-integration decisions. |
| docs/ALEX_AKE_MILESTONE_5_IMPLEMENTATION_PLAN.md | Proposed next milestone only. |

## Remaining requirements

Native secure cache, app-wide limits, metered/background behavior, source UI, genuine owner/query approval, DNS/TLS/decompression and Android performance/service-preservation tests remain separate phone integration. No general free commercial search/weather dependency was established. The prototype only supports limited structured extraction, heuristic credibility and literal scalar comparison, not broad semantic truth adjudication.

Provider and runtime licensing limitations are documented separately. No dependency was installed; Node built-ins and existing local model artifacts were reused. The earlier automatic approval-review availability limitation is resolved and all documented pending Studio validation gates passed. Milestone 4 satisfies its original Studio-side acceptance criteria within the bounded structured-provider/extractive-generation scope; native and production acceptance remain separate. No database or Edge deployment was performed. Milestone 5 has not begun.
