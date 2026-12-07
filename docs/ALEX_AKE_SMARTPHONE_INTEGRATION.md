# AKE / ALE portable smartphone handoff

2026-12-06. Studio interfaces/reference implementations only. No smartphone, native database, firmware, USB/BLE message, ANTP format or Android service was implemented or changed. Integrate in the phone repository only under separate authorization. Preserve its foreground/BLE/audio/IR/call/SMS/notification orchestration.

## Contracts and ownership

Use the portable `src/studio/aisdk/index.ts` entry point (contract 0.5.0). AKE runtime/pack schema is 1.0.0/v1; ALE command/result schema is v1. Machine-readable limits are in `docs/schemas/alex-ake-contract-v1.json` and `alex-ale-contract-v1.json`. The executable closed validators and TypeScript interfaces define exact supported fields; do not infer an ANTP extension or backend entitlement from these interfaces.

Keep five distinct services:

| Service | Responsibility and storage |
|---|---|
| AMI | Owner/Ale-X private facts/history under the existing initialization, consent, correction/deletion and owner-isolation requirements. |
| AKE | Independently installed universal/role educational resources; no owner memory or query history in packs/indexes. |
| ALE | Pure bounded deterministic operations; separate live-authority sensor reporting, no persistent calculation history by default. |
| AWI | Explicitly authorized external retrieval and scoped public evidence cache, existing freshness/privacy/provider restrictions. |
| ALR | Local language generation; optional constrained evidence selection cannot invent accepted facts, calculations or authority. |

Resource installation/update/role/configuration/model changes must not recreate identity or erase AMI. Personal conversation memory still begins only after successful configuration transfer, authorized phone pairing and validated local memory initialization. Studio Preview's false memory gates remain false. MSS/CAPTCHA/TOTP/backend entitlements remain Studio-only; do not export them to establish native memory ownership or make installed offline Ale-X repeatedly pass MSS.

## Pack and record format

`KnowledgeManifest` contains schemaVersion, ID, immutable version, locale, domains, role tags, publisher, license ID/notice/URL, sourceRevision, minimumRuntime, exact size/SHA-256, recordCount and exact dependencies. `KnowledgeRecord` contains ID/term/aliases/domain/roles, kind, bounded text/steps/prerequisites/limitations, claimKey/claimValue, source URI/title/revision, review level and validity dates. Unknown fields, malformed dates/schemes/IDs and unsupported versions are rejected.

All fields are data. Publisher/review/license strings are not signatures or proof of authenticity. A received manifest must match an **independently reviewed, securely delivered catalog pin** before use. The current immutable reference catalog is constructor-supplied. A trusted catalog refresh/reinitialization can change allowed resources without rebuilding the personalized identity; preserve previously verified files/AMI separately. There is no arbitrary URL downloader, dynamic executable formula or self-approving pack API.

Original seed references use `urn:malvin:ake:original:milestone-5`. Resolve this locally to the retained pack/revision/record and full notice; do not turn it into a fake public website. HTTPS citations are source references, not network-fetch commands. Source presentation must show original vs reference-checked review, license/attribution, validity, ambiguity/conflicts and limitations. A SHA-256 pin establishes bytes relative to the trusted catalog, not the truth of every statement.

## Lifecycle reference and required native implementation

`KnowledgeResources.install(id, version, AsyncIterable<Uint8Array>, {approved, signal, beforeCommit})` bounds input to the catalog size, checks SHA-256/UTF-8/schema/dependencies/capacity and stages before atomic in-memory activation. It rejects duplicate IDs, broken dependent versions, downgrades and concurrent installs. The old installation remains on failure. Same installed versions are reused; the in-memory reference has no external disk corruption. `remove` protects active dependencies. `snapshot` clones data; indexes derive only from verified records and resource revision.

The reference does **not** implement durable Android storage. `NativeKnowledgeHost` specifies trustedCatalog, reserveStaging, readPinnedResource, commitAtomically and recoverPreviousVersion. The phone must implement:

1. Authenticated owner/runtime context and explicit resource-install/download approval independent of content.
2. App-private files/catalog/indexes with no owner records in a universal pack. Do not follow symlinks or accept user-controlled paths. Current format is plain JSON, no archives; reject unsupported compression rather than trusting claimed decompressed size.
3. Actual free-space reservation including old/new packs, index rebuild, decoding, temporary files and other system resources. Reference quotas are not physical capacity measurements.
4. Bounded/cancelable reads and full pinned size/hash/schema validation before activation. Independently validate persisted existing files before reuse after corruption/restart.
5. Transactional durable commit (appropriate filesystem/database primitives, fsync where needed), crash journal/recovery, previous-version retention and rollback on OS kill/disk full. Do not call a partial write installed.
6. Rebuild indexes safely against the activated version; publish a new resource epoch only after successful commit. Reject incompatible/dependent updates until a coherent supported transition is available.
7. Cancel outstanding reads/model selection on owner/mode/role/permission/resource changes. Recreate AIC runtime context as appropriate; do not reuse a stale AIC owner snapshot for a new owner.

Reference defaults: 2 MiB body/staging capacity, 256 KiB/pack, 512 records/pack, 16 packs, 1 MiB serialized index limit, 500-character query, 512 candidates, five hits, six-second query deadline and 4.5-second model selection budget. A full reference install reserves three incoming body sizes beyond installed body bytes; native RAM/disk budgeting must use actual allocator/filesystem behavior. These maxima are not simultaneously available within the default capacity.

## Authority and retrieval

`KnowledgeAuthority.current()` supplies trusted ownerId, assistantId, authorizationEpoch, modeId, roleId, locale and permissions. Require `knowledge.read`; Basic is denied advanced AKE. Host authority must bind AIC and AKE to the same live authenticated/installed identity and mode. Never trust a model, imported record or user-supplied owner ID as authority. AKE verifies the context/resource epoch again after asynchronous generation.

Instantiate `AleXKnowledgeEngine(resources, authority, {clock, synthesis?})`, wrap with `createAkePort` and install as AIC's knowledge port. No AMI/history/credential parameter exists in AKE. Queries remain offline. Records are filtered by language, domain and validity before ranking. Role relevance influences rank/recommendations and eligible selection; it does not delete general knowledge or grant role-specific device privileges.

Results distinguish answered/unavailable/denied/ambiguous/conflict, include record/pack/version/license/source metadata and selected IDs, and mark actual model selection separately. `illustrative` is not a formal professional verification. Unknown words and uninstalled languages remain unavailable; ambiguous senses require clarification. Conflicting claims are detected across all relevant candidates before limiting output, not adjudicated by the model. The current comparison uses explicit claim keys/values, not general semantic truth detection.

Evergreen null expiry is intentional. Time-sensitive questions bypass AKE toward existing authorized AWI; no old record/cache is made current by a new lookup. Clock high-water is in-memory; native expiry/watermarks need durable restart/clock-change handling. No automatic external import into AKE/AMI occurs.

## ALE commands and AIC routing

`AleXLogicEngine.execute(unknown)` validates closed command shapes and returns a v1 computation receipt, or explicit unavailable code. It is pure computation, not a tool dispatcher. Example:

```typescript
const receipt = new AleXLogicEngine().execute({
  schemaVersion: 1, operation: 'fraction', a: [1, 3], b: [1, 6], operator: '+'
}); // Exact reduced fraction 1/2; decimal is approximate IEEE-754.
```

Install `createAlePort()` as AIC's logic port. A structured AIC request uses task `logic` plus `logic: {schemaVersion:1, operation:..., ...}` and the existing input envelope. Simple recognized text includes expressions, percentages, conversions, comma-separated statistics, bounded linear equations and UTC date differences. Unrecognized syntax is not permission to evaluate code. Use explicit typed commands for the full operation surface.

| Operation | Exact additional fields |
|---|---|
| expression | expression string |
| percentage | value, percent |
| percentage_change | from, to; zero base rejected; denominator is absolute from |
| fraction | a:[numerator,denominator], b:[numerator,denominator], operator:+/-/*// |
| ratio | nonnegative integer values array, not all zero |
| convert | value, from, to (registry unit symbols; dimensions must match) |
| date_difference | from, to (strict UTC date/date-time) |
| date_add | date, integer seconds |
| duration | nonnegative integer seconds |
| linear | a,b,c for a*x+b=c; no/non-unique solution explicit |
| statistics | values, sample boolean; sample variance requires at least two values |
| compare | left,right,operator:lt/le/eq/ne/ge/gt |
| boolean | Boolean values, operator:and/or/xor/not |
| plan | tasks of id,title,durationSeconds,dependsOn; at most 32, no cycles |
| routine | start UTC, durationsSeconds, breakSeconds |

All commands also require schemaVersion=1 and operation. Unknown fields/types fail. Normal numbers/intermediates are finite within 1e15, displayed with 12 significant digits; rational numerators/denominators are reduced with BigInt and emitted as strings. Statistics use Welford variance. Comparisons are exact floating-point comparisons, not tolerance-based scientific inference. Units are explicit registry entries including dimensional temperature offsets; no currencies or ambiguous imperial gallons are guessed. Invalid division, domains, incompatible units, powers, calendar dates and bounds return unavailable. Dates are UTC, without local timezone/DST/leap-second scheduling. Plans/routines are proposed calculations, never executed reminders, workouts, payments or device operations.

AIC keeps device/legacy arithmetic first, then gated owner memory, ALE and AKE as applicable; current public requests use AWI; ALR handles separate local reasoning. An unknown explicit knowledge request does not automatically invoke cloud or ask a model to invent it. Basic retains its existing essential arithmetic but cannot acquire advanced ports through a client task string. 0.02 never calls cloud inference; 0.3 still requires separately authorized cloud operations. Local results do not reserve Cloud Vins. Existing ToolRegistry permission/confirmation/acknowledgement boundaries still govern every real action.

`interpretSensor(authority)` is deliberately not a user command accepting asserted readings. Trusted host authority supplies device binding, current time, quality/unit and actual sample. Missing/invalid/stale (>10 seconds)/future/mismatched samples or authority failures return unavailable. Allowed raw kinds are heart_rate and spo2; reporting is not medical interpretation, calibration or diagnosis. No physical sensor evidence was collected in this milestone.

## Acceptance remaining on the phone

Test independently managed installs/upgrades across app restart and OS kill; actual disk full/corruption and rollback; secure catalog delivery; owner logout/switch and epochs; locale absence; role changes without AMI loss; numeric tolerance/format differences; optional model ABI/storage/RAM; cancellation/audio coexistence; offline recovery; and source/ambiguity/conflict UI. Desktop JS/Chromium/Qwen timings do not establish Android performance or physical NeuralSpine functionality. No deployment or phone implementation is authorized by this handoff.
