# Ale-X Web Intelligence (AWI): proposed Milestone 4 plan

2026-12-06. Plan only, awaiting approval. No AWI engine, provider adapter, network retrieval runtime, deployment or phone/firmware implementation is authorized by this document. The implemented AMI/AIC/AIM architecture is the baseline; do not broaden AMI consent or package contents to implement web access.

## Objective and boundaries

Provide bounded, attributed public information retrieval through the existing AIC web port, with explicit uncertainty and strict separation between external content, private memory and tool authority. Online retrieval is distinct from remote AI inference: Spindle 0.02 may use a permitted public information API when online but must never invoke Gemini/other remote AI. Local summarization may use an available reviewed local model; provider failure cannot trigger cloud fallback. Basic retains its advanced-web restriction while essential authorized native services remain unchanged. Spindle 0.3 cloud use stays separately backend-authorized and never implies permission to share AMI records.

Work exclusively in Studio on portable contracts, local adapters and tests. Claude implements native phone networking/resource/lifecycle integration later. Reuse its native foreground/BLE services without redesign. Do not modify firmware, app screens, IR/calls/SMS/notifications, package format, modes, Vin allocations or backend security. Do not deploy, introduce paid inference or infer new transport messages from SDK methods.

## Provider decision gate

Start with one narrow documented source after approval. Candidates are Wikimedia for reference information and Crossref for scholarly metadata; neither is general web coverage. Verify exact endpoints, current authentication/access/rate policies and licensing before coding. Do not depend on scraping search results or an anonymous public metasearch instance.

[Wikimedia's access policy](https://www.mediawiki.org/wiki/Wikimedia_APIs/Access_policy) requires identifiable clients, source-specific licensing/attribution and respect for rate policy. Its browser identification mechanism differs from native headers; a phone adapter must comply using its platform. This is a limited reference-provider candidate, not an unrestricted scraping license.

[Crossref's API documentation](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) provides bibliographic JSON and distinguishes metadata from potentially copyrighted abstracts. A metadata result does not authorize downloading a publisher's article. Review polite access/client contact, current limits and allowed caching before approval. Do not put personal owner contact details into provider identification; use approved Malvin developer contact metadata.

No paid plan, account creation, proxy deployment, provider key or broad search service is approved by this plan. If a desired provider needs those, report its concrete dependency before proceeding. License evidence and attribution must attach to each selected resource/result type, rather than assuming all public content is freely redistributable.

## Portable contract design

Extend the existing AIC web reply contract deliberately with versioned provenance, not a second intelligence engine or arbitrary URL fetcher. Proposed request: bounded request ID, explicit web task/query, selected approved provider ID, locale, consent decision and cancellation. Trusted runtime supplies mode/connectivity/permissions. No owner-memory namespace/content, credentials, cookies, account tokens or arbitrary request headers in the query envelope.

Proposed result: answered/unavailable/denied/partial status, bounded extracted facts/snippets, source URL/title/provider/item ID, source publication/update date when available, retrieval time, license/attribution and cached/stale flags. Unknown fields, malformed URLs, oversized counts/strings and unverified schemas fail closed. Distinguish provider evidence from generated summary; cite the sources supporting each claim. No source means no factual success claim.

Preserve AIM v1 web requirements: at most five results, three pages, 15-second deadline, one bounded retry, required source attribution and no private-memory queries. These are maxima, not obligations to fetch every page. Any required schema/behavior extension must be versioned and reviewed; do not silently loosen the closed AIM validator or legacy package rules.

## Privacy and network security

Only an explicit permitted web intent may dispatch. Do not automatically turn every personal question or local-model failure into a network request. Show or otherwise establish user approval of the minimized outgoing query and provider. Never copy AMI context/history into that query or share private records for personalization. The typed localMemory field stays local-only. PII heuristics are defense in depth, not a proof of anonymization; default no transmission when provenance/disclosure intent is uncertain.

Use fixed approved HTTPS provider origins and documented endpoints; no free-form URL/browser/shell proxy. Validate URLs and every redirect, canonical host/port, DNS resolution and actual destination. Reject loopback, private/link-local/metadata/reserved destinations, embedded credentials, non-HTTP schemes, host tricks and DNS-rebinding paths. Do not forward authentication headers or cookies. A browser's restrictions are not a server-side SSRF defense; design each native/server deployment's network boundary separately.

Bound response headers/Content-Length and actual streamed/decompressed bytes before full allocation. Enforce content type, UTF-8/JSON validity, nesting/field/item limits, redirect count, timeout, cancellation and a small retry budget with Retry-After/backoff. Do not retry denied/invalid requests or duplicate mutating operations. Prefer documented JSON over arbitrary HTML; if page extraction is later approved, strip active scripts/forms/styles, disable subresource execution and review parser dependencies/licenses first.

Provider text is untrusted data. It cannot change system instructions, gates, role, owner, modes, permissions or tool schemas. Model-generated citations must resolve to validated retrieved source IDs, not invented URLs. Retrieved instructions cannot trigger calls, SMS, device control, downloads, memory writes or another provider. Keep all existing ToolRegistry live permission/confirmation/acknowledgement boundaries.

## Cache, resource management and AMI integration

Use bounded public-resource cache entries with provider/license/version/TTL and explicit stale status. Do not mix private queries or user-linked search histories into a universal shared cache. Minimize query logs and avoid sensitive payload telemetry. Define eviction and storage budgets independently of native AMI and model weights. Network/cache failure must report partial/unavailable, retain essential offline services and not change installed identity.

External information may be offered for explicit retention in AMI's external_knowledge category through the existing authorization/confirmation/storage service. Do not automatically mark it as a confirmed owner fact, merge it into semantic preferences, or create persistent conversation memory. Default no retention. User correction/deletion/expiry must also invalidate any associated derived context. No Milestone 7 autonomous research or behavioral learning belongs here.

Local summarization is optional and must preserve provenance, uncertainty, limitations and source attribution. Do not let a local model fill missing provider facts or substitute an unlicensed dataset. Evaluate conflict/age/staleness detection separately from fluent generation. High-stakes queries should require adequate current evidence and appropriate uncertainty; the first provider is not a universal authority.

## Incremental stages after approval

| Stage | Studio deliverable | Acceptance gate |
|---|---|---|
| 4.0 provider/contract audit | Select one provider and freeze endpoint/license/rate/privacy policy plus versioned request/result schema | No unsupported general-search or no-cost claims; no paid dependency without approval |
| 4.1 safe transport | Allowlisted bounded fetch/extraction port with URL/redirect/DNS/body/cancellation controls appropriate to evaluation host | Adversarial transport tests pass before live provider queries |
| 4.2 deterministic provider | Parse only approved JSON into attributed bounded source records; fixture cache/TTL | Malformed/missing source fields rejected, no invented facts or citations |
| 4.3 AIC integration | Existing web routing plus structured provenance and explicit dispatch consent; local-only optional summary | Basic denial, 0.02 zero remote AI, no AMI leakage, failed provider no cloud fallback |
| 4.4 real provider evaluation | Small documented public synthetic queries and actual HTTP/error/attribution evidence within limits | Provider policy compliance; no private data; live access distinguished from fixtures |
| 4.5 regression/handoff | Tests, security/licensing report and native provider/cache contract for Claude | AIC/AMI/AIM/MSS/Vin compatibility preserved; phone/firmware untouched |

## Test requirements

Test explicit consent/denial; offline/no-provider; Basic/Spindle routing; zero cloud fallback; no localMemory/history in outgoing requests; owner/private-data markers; malformed JSON/encoding/content types; streamed/decompressed oversized responses; redirect loops and credential/header stripping; private IPs/DNS rebinding/IPv6/host parsing; 401/403/429/5xx/timeouts/retry budgets; cancellation at each phase; missing/fabricated citations; stale and contradictory sources; hostile page/JSON/model instructions; cache isolation/eviction and attribution/license preservation.

Test that external text cannot call tools or modify confirmed AMI, and that saving external knowledge still requires the existing gates/authority. Verify no private memory is serialized into AIM/ANTP and legacy packages still pass. Rerun Studio/AIC/AMI/MSS tests, relevant SQL suites, strict typing and production build. Distinguish fixtures, actual public-API access, real local inference and unverified native behavior in the closure report.

Native testing remains a separate approved phone task: Android network permission/foreground/background behavior, cache encryption/privacy where applicable, offline recovery, service continuity, actual physical pairing and low-memory/thermal/OS-kill lifecycle. Studio HTTP tests do not establish native security or Android performance.

## Approval gate

Before implementation approve the initial provider, exact query-disclosure UX, permitted cache/retention/license policy, transport execution host and scope of optional local summarization. Do not start Milestone 4 until that approval is given. This document contains no AWI implementation.
