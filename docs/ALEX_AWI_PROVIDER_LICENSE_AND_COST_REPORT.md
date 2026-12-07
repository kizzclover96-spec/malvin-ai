# AWI provider licensing, access and cost review

Reviewed 2026-12-06. Data licensing, permission to use a hosted endpoint, and the cost of operating an application are separate. Public personal access does not establish free commercial hosting or unrestricted redistribution. No paid plan, subscription, API account/key, proxy service or new infrastructure was created.

## Implemented structured providers

| Provider | Rights and attribution | Hosted access/cost and implementation |
|---|---|---|
| English Wikipedia | Text reuse generally requires applicable CC BY-SA attribution/license and access to contributor/history information; verify source-specific exceptions. AWI links the article, credits contributors, links CC BY-SA 4.0 and labels shortened plain-text excerpts. No images are retrieved. | Documented MediaWiki JSON endpoint; identified Malvin developer client, small GET queries. Public access has policy/rate limits and no SLA. Implemented for bounded reference extracts, not unrestricted search scraping. |
| Wikidata | Structured main/entity data is CC0; non-structured page text has different terms. AWI credits Wikidata and keeps entity/measurement provenance. | Documented entity search and population-claim JSON requests only. Public service limits still apply. Implemented for descriptions and unitless population quantities with measurement dates, not a bulk database or general SPARQL executor. |
| Crossref | Public bibliographic metadata is broadly reusable; some abstracts have copyright restrictions. AWI deliberately requests DOI/title/publication date/type/citation-count metadata and excludes abstracts, full text and publisher downloads. Attribution identifies Crossref/depositors and links the DOI. | Public REST access needs no signup for these queries. Hosting limits/concurrency policy and future changes still apply. No Metadata Plus subscription or provider key used. Implemented as a scholarly-metadata search, not proof of peer review or free article access. |

Primary sources: [Wikimedia access policy](https://www.mediawiki.org/wiki/Wikimedia_APIs/Access_policy), [Wikimedia content reuse](https://www.mediawiki.org/wiki/Wikimedia_APIs/Reusing_free_content), [Wikidata licensing](https://www.wikidata.org/wiki/Wikidata:Licensing), [Crossref REST documentation](https://www.crossref.org/documentation/retrieve-metadata/rest-api/).

AWI reserves at least one second between requests to a given provider in one engine instance, with bounded retries and Retry-After handling. This is a conservative evaluation setting, not a claim that one instance enforces an application's aggregate limits across machines/users. A native production host must coordinate global budgets and current provider policy. Identified developer contact uses the Malvin project URL, never an owner's email. Requests send no owner credentials, cookies or Firebase/Supabase tokens.

## Evaluated but not enabled

| Provider | Verified distinction | Decision |
|---|---|---|
| OpenAlex | Data is CC0, including commercial reuse. API hosting has budgeted access: current docs allow limited unkeyed queries; verified free keys increase budget and enable cursor pagination. The stated free account budget is $1/day; more usage can require payment. Older claims of universal 100 requests/second are obsolete. | No key/account obtained. Not implemented because scalable quotas and provider provisioning need a deliberate product decision. No paid dependency introduced. |
| OpenStreetMap / public Nominatim | OSM database licensing is ODbL with attribution/share-alike considerations. The public geocoder has a separate restrictive usage policy, including app-wide limits, identification and privacy restrictions. It is not a generic unlimited commercial search endpoint. | No geocoding code, location disclosure or map-tile scraping. The public service was not selected as a generic platform dependency. An explicit developer/provider decision and policy-compliant deployment would be required. |
| Open-Meteo | Data is CC BY 4.0, but its free hosted API is for non-commercial use. Commercial applications require the appropriate service arrangement; self-hosted code licensing and operating costs are separate. | Disabled for Malvin's commercial/product context. No subscription purchased; AWI reports current weather unsupported rather than quietly using a personal free tier. |
| SearXNG | Code is AGPL-3.0; that does not grant hosted-instance capacity or rights from upstream search engines. JSON API formats may be disabled on public instances. Self-hosting introduces infrastructure and compliance decisions. | Registry/interface evaluation only. No public instance chosen or rate limits bypassed; no mandatory self-hosting. |
| DuckDuckGo | Official results documentation describes sources/partnerships; it does not establish a general unrestricted commercial full-search API license for this integration. Instant-answer capabilities must not be represented as full web search. | No suitable free general-search integration was established in this review. No HTML search scraping, CAPTCHA bypass, undocumented proxy or speculative endpoint implementation. |
| Official public information | Government/agency information may have useful APIs, but dataset licenses, attribution, territorial coverage and service limits vary. A `.gov` name alone is not blanket reuse/security permission. | Per-source review hook only. No arbitrary “official URL” fetcher or unreviewed weather/news/financial source was enabled. |

Primary sources: [OpenAlex authentication](https://help.openalex.org/api/authentication/), [OpenAlex pricing](https://help.openalex.org/access/pricing/), [OSM/Nominatim policy](https://operations.osmfoundation.org/policies/nominatim/), [OSM copyright](https://www.openstreetmap.org/copyright), [Open-Meteo terms](https://open-meteo.com/en/terms), [SearXNG API](https://docs.searxng.org/dev/search_api.html), [SearXNG license](https://github.com/searxng/searxng/blob/master/LICENSE), [DuckDuckGo source documentation](https://duckduckgo.com/duckduckgo-help-pages/results/sources).

No free unlimited commercial general-search service or free commercial weather service is claimed. Provider budgets and restrictions must be rechecked before releasing a product. The review does not authorize creating accounts or spending money later without approval.

## Actual evaluation and distribution limits

The recorded live run made seven successful HTTP 200 responses across Wikipedia, Wikidata and Crossref. It used synthetic public questions and developer identification only. There were no API credentials or remote AI calls. Actual HTTP success proves availability during that small run, not permanent access, production reliability or a general redistribution license.

Three actual Qwen 1.5B local generations selected evidence IDs; sources/numbers/citations were compiled deterministically. Qwen/llama.cpp license evidence remains in the Milestone 2 closure and provenance records. No model or cache was packaged for NeuralSpine. AWI uses built-in platform primitives, with no new package dependency; an eventual Android network/cache implementation still needs its own dependency/SBOM review.

Before production distribution, preserve source-level attribution/license/history presentation, changes/shortening notices, cache expiry and applicable share-alike requirements for reused content. Do not treat this implementation report as a complete legal clearance or as approval of every future provider/dataset.
