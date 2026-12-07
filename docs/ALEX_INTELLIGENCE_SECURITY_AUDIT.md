# Intelligence security integration audit

2026-12-07. Source review plus executed local tests, not independent penetration certification, cryptographic protocol approval or production readiness. No security architecture redesign or deployment.

## Confirmed integration corrections

| Finding | Impact before | Correction/evidence |
|---|---|---|
| Live platform lifecycle guard missing from general AIC composition | Reusing the private-memory guard for all requests would incorrectly block public web/cloud; using no guard could expose stale host results | Separate optional `authorityGuard`, captured in request fingerprint and checked after completion; private guard retains its stricter disclosure behavior |
| Permission revoked during asynchronous confirmation | Prior single pre-confirmation authorization could still allow execution | ToolRegistry authorizes again after confirmation and checks live host scope before execute; targeted regression proves zero execution |
| Owner/epoch changes during confirmation | Copied initial RuntimeContext could become stale | AIC passes a live guard into dispatch; changed host identity rejects before execution |
| Revocation after actual dispatch | Reporting ordinary denial could imply no operation occurred | Indeterminate response, private receipt withheld, no automatic retry; execution-count regression |
| Miswired/cached private memory | An integration could bind another AMI or retain old recall after correction/deletion | AMI namespace/epoch/role/mode check plus live memory stamp in composition/cache identity; owner/correction/deletion tests |
| Refresh loses core-local mutation journal | Retried request after configuration change could execute again | Bounded composition journal preserves hashed request identity and requires reconciliation across stamps; no plaintext argument journal |

Native destinations must still authorize at execution and persist idempotency/receipts across process restart. A post-dispatch cancellation cannot undo an operation or audio already emitted. Essential scheduling priority does not grant authorization; it uses the same registry/capabilities/confirmation/receipt checks.

## Boundaries reviewed and tested

- **Modes/cloud:** Basic cannot invoke advanced ports; 0.02 cannot call cloud; 0.3 requires explicit consent/online/appropriate backend eligibility. Actual local SQL mode-reservation rejection passes. Cloud reservations/settlement remain server-authoritative; no positive live Gemini request was tested. Local weights/benchmarks and emergency exemption remain unchanged.
- **Owner privacy:** AMI four gates/permissions/confirmations, namespace isolation, correction/deletion/expiry, prepared snapshot stamps and no automatic private cloud/web history. Studio does not manufacture native gates. Host adapters must keep private recalled text out of public histories; arbitrary integration code remains trusted code, not sandboxed by TypeScript.
- **External content:** AWI query approval/privacy controls, fixed safe transport, bounded extraction/citations and separate cache. Model selections cannot create sources/facts or import confirmed owner memory. Heuristics are incomplete multilingual DLP/injection detection; structural no-tool/no-write boundaries are essential.
- **Resources:** Independent trusted pins, byte/hash checks, version/dependency/storage plans, no arbitrary manifest executable URL, AKE atomic reference updates, selected speech identity checks. Digest integrity is not catalog authenticity; native signed trust/resume/disk transactions remain unimplemented.
- **Generated calculations/actions:** ALE uses bounded parser/typed operations, no `eval`/shell/code execution. ALR text/tool proposals are untrusted; no automatic executor. ABE metadata cannot rewrite factual receipts, authorize devices or synthesize missing measurements.
- **Replay/cancellation:** Core deduplication, bounded active work, uncertain mutation reconciliation, context/owner cancellation, speech cleanup locks. In-memory journals cannot prove restart-safe operation idempotency; provider process-wide limits/native lifecycle remain dependencies.
- **Credential/package isolation:** SDK import audit excludes Firebase/UI/Node adapters and credentials. Real builder exclusions retain no evolving AMI/AAI/ABE/AWI/model/audio corpus or MSS data in ANTP/AIM. Selected mode is configuration, never a bearer entitlement. Backend secrets/signing keys were neither read nor changed.

## Residual risks / required decisions

Production ownership/origin and authenticated BLE configuration retrieval remain missing. Current `development_unverified` package metadata and plain SHA-256 cannot grant native access. No recurring MSS activation is added to installed offline Ale-X. Native adapters must resolve keys, pairing, OS permissions, truthful calls/SMS receipts, process-safe journals and protected encrypted memory before release.

No universal semantic safety/ACD proof exists for free-form models. ACD is existing structural policy plus domain validation, not a model that can perfectly judge all unsafe instructions or false facts. Small illustrative knowledge, heuristic confidence/DLP, ASR mistakes and partial external evidence require honest uncertainty/confirmation. No emotional dependency, guilt, coercion, hostile blame or fabricated emotional experience is an approved behavior.

The SDK host is trusted application code: injecting a malicious authority/port/catalog can lie about native facts. Types, hashes and UI flags do not authenticate the phone, signed publisher or owner. Test identities/true gate fixtures are not bypasses shipped into production code; no default demo/fixture adapter is registered in the SDK or normal memory preview.

No independently confirmed production SQL/Edge security defect was discovered or modified in this milestone. Existing 165 SQL assertions, MSS checks and all ten Deno checks pass. This audit leaves open genuine Firebase/native integration, production export-origin proof, native encryption/download/IR/audio permissions and real-device adversarial testing. No claim is made that every possible integration or semantic exploit has been eliminated.
