# Malvin Age Verification (MAV)

## Decision and current state

MAV is a first-party age-assurance workflow inside the existing Malvin Security System (MSS). Basic has no age gate. Spindle 0.02 requires an attestation of at least 16; Spindle 0.3 requires at least 18. An 18+ attestation satisfies both thresholds, while a 16+ attestation does not satisfy 18+.

MAV is fail-closed. No verification method is approved or enabled, no age evidence is accepted, and no user can mark themselves verified. The website explains why the age check is required, lists the unavailable methods, creates an audited short-lived “method unavailable” result when one is selected, and returns the user to MSS. Basic remains selectable when an advanced mode cannot be age-verified.

The recommended future path is to integrate a trusted EU age-proof presentation flow when the EU trust/governance list and an issuer acceptable to Malvin are operational, with Germany's eID age-over-threshold flow as a possible first supported issuer route. A production method still needs assurance review and explicit approval. The existing document and manual methods stay disabled.

## Verification method feasibility

| Method | Assessment | Decision |
| --- | --- | --- |
| German eID | Germany's eID protocol supports requesting whether a person is above a specified age threshold. A service needs a connection to an eID server. Direct/eID-service integration requires an authorization certificate from the Federal Office of Administration and technical certificates from a trust centre; operating an eID server requires BSI technical requirements and significant operational effort. AusweisApp and its SDK are free, but eID-server operation/use has separate costs. | Strong candidate for a first-party threshold result after authorization, provider-free architecture, certificate and server work, security review, 16+ testing, and privacy/legal approval. Not enabled. |
| EU age-verification blueprint | The Commission blueprint uses privacy-preserving proof-of-age presentations, with zero-knowledge proofs as its required presentation mechanism and a fallback profile. It is designed to reveal a threshold result rather than identity. A proof issuer must reliably verify age and the verifier must trust that issuer. The Commission says Member State rollout and a trusted-solution/issuer scheme are still being established; the reference implementation currently focuses on 18+, and extra thresholds require assurance and legal validation. | Best long-term privacy direction, subject to a trustworthy issuer and official trust governance. Evaluate again when Germany's deployment and a trusted issuer for 16+ are operational. Not enabled. |
| Malvin document verification | OCR, MRZ, and barcodes can extract values but do not by themselves establish document authenticity or that the applicant is the document holder. A reliable first-party implementation would need validated chip/signature checks, robust document-type and validity handling, upload isolation, key/certificate updates, and identity association. Face matching/liveness is expressly out of scope without separate approval. | Not sufficiently assured in this checkout. Upload/storage is disabled. |
| Protected manual review | A reviewer cannot confirm age from a displayed date alone. A defensible review would need verifiable document authenticity and applicant association, controlled evidence access, reviewer training, separation of duties and a retention schedule. | No approved evidence standard or review controls exist. No manual approval route is exposed. |

The German eID choice is not automatically “zero disclosure”: the PAuswG permits transmission of an age-over/under result, but the service must obtain the applicable authorization and show the user the requested data categories and purpose before PIN entry. The verifier should request only the threshold result and validity checks. The statute also restricts use of the eID by anyone other than the holder. Legal counsel must confirm Malvin's eligibility, authorization-certificate scope and exact allowed data processing.

## Cost and infrastructure

- AusweisApp and its SDK are free to integrators, and use is free to end users.
- The German eID server or eID-service operation is not free in general. The official integration guide does not publish a tariff. A self-operated server has the higher investment path and requires BSI-conformant operation, certificates, trust-centre services, maintenance, monitoring, and security staff. A commercial identity-verification provider is not required by this design and is not integrated.
- The EU blueprint publishes specifications and open-source reference code, but this does not remove issuer operations, trust governance, app deployment, key management, testing, or legal costs. The official materials do not give Malvin a reliable price estimate.
- No paid service or infrastructure was enabled. Before procurement, get current written quotes for certificate/trust-centre and server operation, then compare them with the expected transaction volume and self-hosting staffing costs.

## Backend model and privacy

- `mss_user_security` remains the single canonical current account-level age attestation. MAV does not add a competing age-attestation table.
- New protected tables store method policy (`mav_verification_methods`), bound short-lived workflow metadata (`mav_verification_sessions`), outcome-only attempts (`mav_verification_attempts`), and session-request rate limits (`mav_rate_limits`). They contain no document or biometric evidence.
- The attestation stores only threshold, method ID/version, assurance level, verified time, policy version, optional expiry, revocation time, and a minimal audit reference. No legal name, full date of birth, document number, address, nationality, image, biometric, or OCR output is retained.
- `mav_age_eligible` is a backend-only helper. MSS uses it for mode clearance and package export; it requires an unexpired, unrevoked threshold attestation tied to the currently approved method version and assurance level.
- A server-role-only result RPC is reserved for a future approved verifier. It is not exposed through the Edge Function or frontend, rejects inactive/stale methods and policies, binds outcomes to the original MSS session and MAV request, and cannot be used while methods remain unavailable.
- Admin revocation requires the existing MSS permission plus recent TOTP step-up, revokes the attestation and active MSS sessions, and writes an immutable audit event. There is no admin “approve age” button.
- Workflow metadata is time-limited to ten minutes. Expired sessions are marked when MAV status is loaded or a new request starts. There is no evidence object storage, therefore no evidence deletion claim or backup-retention promise is made.

## User experience and security

Selecting an age-gated mode opens the existing MSS clearance dialog. Its age row opens MAV, which states the exact threshold and retained data, shows the available method list and reports unavailable, insufficient age, unable to verify, expired, cancelled, verified, or revoked as distinct states. “Unable to verify” is not treated as underage or fraud. Selecting an unavailable method records no evidence and never unlocks the mode. MSS remains authoritative and the frontend cannot set attestation state.

Session creation is account-, MSS-session-, mode-, threshold-, method-, version- and request-ID-bound. Requests are idempotent and serialized per account; there is one active verification session per account and a five-session-per-hour cooldown. Cross-account cancellation, replay, stale policy/method and expired sessions are rejected. Only service-role code can record a future verifier result; admin controls only revoke.

## Legal and compliance readiness

This is a technical assessment, not legal approval or a GDPR-compliance claim.

- GDPR purpose limitation, data minimisation, accuracy, storage limitation, security and accountability apply to the retained threshold decision and account linkage. The controller must choose and document a valid Article 6 legal basis; consent should not be assumed to be the right basis where an age gate is a condition for a service.
- Because the workflow concerns children and an access decision using new assurance technology, Malvin's DPO/privacy counsel should decide whether a DPIA is mandatory under Article 35 and complete one before enabling a real method. If residual high risk remains, assess Article 36 prior consultation.
- Confirm transparency, access/rectification/deletion handling, retention and backups, processor/controller roles, international transfers, minors' rights and the relevant German implementation of GDPR Article 8 if consent is used for an information-society service.
- German counsel must review PAuswG authorization-certificate eligibility and scope, data categories visible to users, purpose text, retention rules, and whether Malvin's intended service qualifies for the selected eID integration.
- The product's provisional 16+/18+ thresholds are Malvin policies, not statements of general legal age requirements.
- Facial recognition, biometric matching, liveness, card-image collection, and third-party identity vendors are not in this implementation.

## Implementation and validation status

Implemented in source:

- Protected MSS age-attestation metadata and approved-method version checks.
- Fail-closed method registry seeded with German eID, first-party documents and manual review all unavailable.
- Session start/status/cancel, idempotency, expiry, active-session uniqueness and rate controls.
- Server-role-only result recording for a future validated method; users and admins cannot create an attestation.
- MSS clearance and package export check the same attestation helper; age expiration and revocation immediately stop satisfying MSS checks.
- Clearance popup MAV workflow and Security Centre statistics/revocation controls.
- pgTAP synthetic fixtures for 16+/18+ compatibility, expiration, revocation, unavailable methods and direct privileges. Fixtures run in a rollback transaction and are never exposed in production.

Not enabled or tested against a live backend:

- No real eID server, certificate, EU issuer, proof-of-age exchange, document intake, or manual decision workflow exists.
- The Supabase migration, RLS, RPC transaction races and Edge flows have not been executed against PostgreSQL/Supabase in this environment. No production migration or function was deployed.
- End-to-end Firebase claims and admin TOTP behavior require a non-production Supabase/Firebase integration test before method activation.

## Primary references

- [German AusweisApp service-provider integration guide](https://www.ausweisapp.bund.de/en/become-a-service-provider)
- [German Identity Card Act, §18 electronic identification](https://www.gesetze-im-internet.de/pauswg/__18.html)
- [BSI Technical Guideline TR-03130, eID server](https://www.bsi.bund.de/EN/Service-Navi/Publikationen/TechnischeRichtlinien/tr03130/tr03130_node.html)
- [European Commission: EU age-verification solution](https://digital-strategy.ec.europa.eu/en/policies/eu-age-verification)
- [EU age-verification blueprint technical portal](https://docs.ageverification.dev/)
- [GDPR, Regulation (EU) 2016/679](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng)
- [European Commission: safeguards for children's data](https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/legal-grounds-processing-data/are-there-any-specific-safeguards-data-about-children_en)
