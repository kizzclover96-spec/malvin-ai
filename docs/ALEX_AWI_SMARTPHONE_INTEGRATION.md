# AWI v1 native/AISDK integration contract

2026-12-06. Implemented in Studio: portable AWI domain/provider/cache logic, AIC port, Node evaluation transport and tests. Not implemented: Android networking/background/cache/UI integration, genuine native permissions/pairing, production service or general search. No phone or firmware files were modified.

## Interfaces and versions

`src/studio/aisdk/index.ts` now exports the additive AWI surface under SDK contract 0.4.0. AMI remains schema v1; AIM/ANTP and their existing native-runtime requirements are unchanged. SDK source version is not an installed Android runtime version or activation proof.

Entry points: `AleXWebIntelligence`, `createAwiPort`, `ProviderRegistry`, `defaultProviders`, `InMemoryWebCache`, `detectSearchIntent`, `retainExternalKnowledge`, and the typed `NativeWebHost`. Generated contracts: `docs/schemas/alex-awi-contract-v1.json` and `docs/schemas/alex-awi-result-v1.schema.json`. Check with `node scripts/generate-awi-contract.mjs --check`.

`AleXWebIntelligence.search(publicText, signal)` obtains identity, mode, permissions, connectivity and private-context status from the trusted injected `WebAuthority.current()`. `approveQuery({query,intent,providers}, signal)` must establish explicit approval for the exact minimized query and provider list. A client/model boolean is not permission. Neither identity nor history is accepted as query payload.

Native host must verify its installed configuration/owner/device association separately; current development-unverified package ownership does not become verified because AWI exists. Do not carry MSS, CAPTCHA/TOTP or backend entitlements to the phone. Internet connectivity does not authorize retrieval or Gemini. No provider keys are required for implemented adapters, and no credentials belong in AIM/ANTP.

## Existing AIC routing, not a replacement router

Inject `createAwiPort(engine)` into the existing AIC `ports.web`. Explicit web tasks and recognized explicit public search/current intents use this port after supported device information. Relevant private recall stays in AMI under all four named memory gates; private guarded conversations cannot reach providers. Confident local knowledge may satisfy a non-current question first. Current questions bypass that shortcut. AWI then uses valid scoped cache or authorized structured retrieval. Existing general local reasoning/cloud paths remain otherwise separate.

Basic rejects advanced web tasks. Spindle 0.02 can retrieve approved public data but never invokes remote AI. Ordinary Spindle 0.3 cloud reasoning remains independently authorized by the existing backend. AWI failure never causes automatic Gemini fallback, and internet presence alone changes no authorization. Local/Cloud Vin weights and ledgers are unchanged; AWI never reserves Cloud Vins. Host-side operational accounting must reuse existing policies, not invent new weights or claim a provider request was cloud inference.

AWI ports advertise offline-cache support and pending-only AIC result retention. Completed AWI responses are not retained indefinitely in AIC's generic request cache; each new invocation rechecks authority/freshness. In-flight duplicate lookups coalesce within the same owner/assistant/epoch/query/policy context. A caller's cancellation is bounded; cancellation of the originating shared request may make other coalesced callers retry. No provider mutation is duplicated because retrieval is GET-only.

Legacy web ports retain their prior behavior. The stronger external-origin dispatch restriction applies to AWI/private ports. External content can be evidence data but cannot initiate AWI or call tools.

## Provider registry and evidence

Enabled: English Wikipedia JSON extracts, Crossref bibliographic metadata, Wikidata entity descriptions and dated population claims. All use exact fixed HTTPS origins/paths/query-key allowlists. No arbitrary URL, HTML browser, generic SPARQL, scraping or article-download API is exposed. Unsupported live weather/news/general-search requests report unavailable. Other reviewed providers remain disabled/interface-only; consult the provider license/cost report before adding one.

`WebResult` v1 includes status/code/reply, source metadata, extracted facts, citation labels, answer fact IDs, comparison results, freshness/limitations, generated flag and cache status. Source fields retain provider, URL/title, retrieval time, available publication date, expiry, license/attribution and descriptive credibility basis/score. The score is a ranking heuristic, not a calibrated probability of truth or a peer-review certificate.

Extraction is deliberately bounded: short normalized reference excerpts, publication metadata/citation counts, and supported numeric quantity fields/units/measurement dates. It is not general semantic fact extraction. Comparison detects exact same-subject/predicate/unit/date scalar disagreements and matching assertions; it does not solve arbitrary prose contradictions, infer source independence or resolve disputes by model vote. Different dates are not automatically contradictions.

Freshness is independent of request success. A recently retrieved old measurement is still old. Current queries accept a short cache age and require eligible measurement/publication dates within the current implementation's 30-day window; citation-count retrieval time cannot make an old paper a current publication. This heuristic does not establish that a dataset is truly complete/latest. Insufficient/conflicting results remain partial or unavailable.

AIC's outer `answered` status means it has a displayable response. Always inspect `result.web.status`, freshness and limitations: a partial result is not a fully supported answer. Present source links, dates, attribution and stale/partial warnings. Render excerpts as plain data, never executable HTML/Markdown instructions or `dangerouslySetInnerHTML`.

## Optional local reasoning

The existing ALR port may select short aliases for already eligible facts. Output is strict JSON with known fact IDs and a whitelisted introduction. The engine resolves IDs, validates eligibility/conflicts and compiles exact quotations/numbers/citations itself. The model cannot add links, source IDs, numerical values, extra fields or free-form factual prose. Rejected/failed/timed-out synthesis falls back to the deterministic attributed answer. This is constrained extractive answer generation, not unrestricted model summarization.

The measured desktop adapter uses the verified Qwen 1.5B candidate; no irrevocable production model dependency was introduced. A separate local synthesis budget is capped at five seconds inside the overall request deadline. The existing AIC outer timeout can be shorter than AWI's budget (normally eight seconds in Studio); a native host must budget deliberately. Desktop execution does not validate Android latency, ABI, memory pressure or background behavior.

## Search policy and resource limits

Versioned defaults/maxima: five results, three documents, 256 KiB actual JSON body, 15-second request deadline, one appropriate retry, six physical requests including the reference transport's redirects/retries, at most two same-origin redirects. Provider queues reserve at least one-second slots per provider in the default engine; Retry-After can postpone/deny subsequent work. Eight active searches maximum per instance. Real application-wide budgets across instances/processes remain a native/deployment responsibility.

Bodies are bounded while streaming, not after unbounded allocation. JSON decoding requires supported MIME, valid UTF-8/object shape and bounded nesting/node count. The Node reference requests identity encoding and rejects compressed bodies; it does not claim to implement safe general decompression. Native adapters may support decompression only with actual decoded-byte limits before allocation. Response headers are bounded in the Node transport.

Native background work needs an explicit bounded lease and cancellation. `NativeWebHost` defines authority/cache, network session, connectivity/metering, owner-request cancellation, source presentation and background lease. It is an interface only; no Android code is included. Reuse existing link/service orchestration and preserve BLE/IR/calls/SMS/notifications. Do not start a competing service or starve audio/connectivity with retrieval/synthesis.

## Transport security

`JsonTransport` exposes only scoped JSON GET retrieval; a session shares the physical-request budget. `scripts/lib/awi-node-transport.mjs` is a developer reference, not a browser/native implementation. It resolves approved hosts, rejects nonpublic/special IP answers, pins a vetted address in the connection lookup, preserves the original TLS SNI/certificate verification and uses no proxy/global cookie/auth state. A second DNS resolution at connect is not permitted. Redirects are manual, bounded, same-origin and revalidated. Source URLs are presented but not automatically fetched as new endpoints.

The public-address check is conservative, including restricted IPv6 support; it may reject otherwise reachable hosts. Future native equivalents must handle IPv4/IPv6/mapped addresses, DNS rebinding, TLS, redirects, proxy configuration and compressed bytes correctly. Do not replace these controls with a WebView fetch claiming equivalent SSRF protection. Compromised providers can still return false content; origin authentication does not make their statements authoritative.

## Privacy and cache isolation

Only the approved minimized query is disclosed. The engine has no AMI/history/biometric/configuration credential input. Sensitive-query checks reject obvious personal/credential/biometric/email/long-number/URL patterns and control-character obfuscation. This is not complete multilingual DLP: trusted host provenance, a private-context denial and explicit query review are required. A model or retrieved page cannot approve disclosure.

`InMemoryWebCache` keys by owner/Ale-X and normalized intent/query/provider/policy, clones data and bounds entries/total bytes (32 entries, 512 KiB, 64 KiB per result). It stores public external evidence, not private conversation memories. There is no browser/localStorage/persistent production cache. Native persistence must preserve scope, integrity, private query metadata handling, deletion and retention, including across restart/clock changes; the reference time watermark is in-memory only.

Reference TTL defaults to six hours. Current cache age is capped at one minute. Offline stale reference fallback is labelled partial/stale and bounded to one extra day beyond TTL; current requests never use stale fallback. Cache expiry is not source-data freshness. Provider failure/rate-limit/timeout is explicit; no hidden cloud fallback. Native caches must validate schema/scope and must not import arbitrary untrusted cache JSON as trusted display text.

`retainExternalKnowledge` requires separate owner-approved snapshot retention plus the existing AMI gates, recording policy and write authority. It stores external_knowledge/inferred, not confirmed owner memory. The snapshot includes source URL/title/provider, retrieval/publication/expiry, a bounded extracted passage, confidence/provenance/license/attribution. Existing AMI content limits still apply; an oversized snapshot is rejected rather than silently dropping provenance. Its minimum one-day AMI TTL is a historical snapshot retention, not a claim the embedded source remains fresh for a day; the source expiry remains explicit. External records stay excluded from automatic personal-memory reasoning.

## Initialization and acceptance dependencies

No AWI provider is automatically registered in normal Studio preview. Integration requires a trusted native/developer host with explicit query review, safe transport and correct source presentation. The CLI evaluation is a synthetic-host harness, not a production UI or new authentication system. Existing AIM/ANTP security/export deployment gaps are unchanged, and no evolving cache or API key is packaged.

Native acceptance must cover genuine permissions and owner binding, private-context/query review, safe DNS/TLS/redirect/decompression implementations, persistent cache isolation/integrity/retention, app-wide provider limits, cancellation/OS kill/network changes, source/attribution/partial-state presentation, and BLE/IR/audio/phone-service preservation. These remain unverified. Run fixture/security tests separately from real provider/local-model evaluation and report all limitations accurately.
