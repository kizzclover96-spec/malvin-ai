# MSS beta recognition and policy status

## Preserved boundary

This update is incremental. Existing MSS/MAV tables, session binding, age attestations, thresholds, replay/rate protections, TOTP, clearance and official export checks remain the security authority. The additional SQL is a new migration; it does not replace the earlier MSS/MAV migration. MSS remains in Studio/backend and is excluded from ANTP, firmware and phone interfaces.

## Delivered in this update

- MPC now has a backend-stored, versioned published agreement for Spindle 0.02 and Spindle 0.3. Basic has no agreement. Studio retrieves the current published document, displays the full terms and capability status, requires an unchecked explicit acceptance action, then records the current version through the protected MSS RPC. A material version change makes prior acceptance insufficient. The Security Centre displays publication version and acceptance counts behind admin permission and TOTP step-up.
- Added modular MHV movement profiles, random four-action challenge construction, ordered-sequence validation, and scoring for head yaw/pitch and eye-aspect changes. A separate development-only camera demo now uses MediaPipe Face Landmarker, real camera frames, neutral calibration and physical randomized movement prompts. Results remain browser-only and cannot satisfy production authorization. No recognition accuracy is claimed.
- Existing hardened CAPTCHA remains the only human-verification method that can complete MSS clearance. No camera, face image or landmark payload is accepted by an MSS API. The Studio labels CAPTCHA as the human-verification fallback and states camera verification is unavailable.
- Added strict MAV helper logic for Gregorian age calculation, owner-name normalisation/exact token matching, and labelled synthetic-fixture screening outcomes. The local demo performs browser image quality/bounds checks, synthetic logo/emblem template comparisons and Tesseract OCR on a fictional Testland card. This still cannot create an age attestation. The German profile stays disabled because no approved official references are configured.
- Added unit coverage for movement scoring, random challenge order/expiry, name normalization, date boundaries and synthetic-only MAV outcomes.

## Explicitly unavailable

- MediaPipe Face Landmarker is the evaluated client-side landmark candidate: its official Web task returns 478 3D landmarks, optional blendshape scores and transformation matrices. It is not installed or used here. Client-side results alone are forgeable, so they cannot grant clearance.
- Tesseract is an evaluated open-source OCR engine, but no OCR engine, traineddata, image capture or document upload has been added. Browser-submitted OCR and logo/layout booleans would be untrusted evidence. There is no backend image-processing runtime or approved evidence retention/deletion lifecycle in this project environment.
- No German identity-card logo/layout recognition, official reference image set, document authenticity validation or production identity workflow is enabled. The development-only registered legal-name field is separate from preferred name, transiently used by local demo matching, and excluded from packages/cloud requests.
- No MAV beta clearance is enabled. Synthetic screening results cannot satisfy production MAV, cannot write to `mss_user_security`, and have no Edge Function submission path. No document ownership verification, applicant/document face comparison or government database lookup was implemented.
- The MHV local demo is movement feedback only, not identity verification, certified liveness or an anti-spoofing service. Prerecorded video, virtual cameras, animated photos and real-time deepfakes remain out of scope and untested. Tesseract may fetch worker/language assets from its public CDN; the selected image is not uploaded.

## Verification and release limits

Automated tests cover pure algorithms and source contracts. They do not measure model accuracy, image recognition, document/OCR quality, physical-camera operation, end-to-end authorization, or SQL behavior against a live Supabase project. PostgreSQL/Supabase tools are unavailable in this environment, so the new migration and expanded pgTAP checks remain unexecuted. Nothing was deployed, no paid infrastructure was enabled, and no real-user documents were collected.

Before enabling camera or document workflows, Malvin still needs a backend-verifiable recognition design, threat testing, synthetic/authorized test corpus, data flow and retention controls, applicable legal basis, privacy review and DPO/counsel decision on DPIA requirements. GDPR requires a DPIA for processing likely to result in high risk; counsel must decide applicability to Malvin's intended processing.

## Library and infrastructure assessment

- MediaPipe Face Landmarker is a viable lightweight browser candidate for movement landmarks, but putting recognition in the browser would not make results authoritative. A trusted backend or privacy-preserving attestation design must be evaluated before activation. Its web quickstart also obtains model/WASM assets, so asset hosting, version pinning, offline behavior and supply-chain review would be needed.
- Tesseract is open source under Apache 2.0 and supports language-specific traineddata, but that does not solve card authenticity, owner association, or sensitive-image handling. Its runtime/model sizes and performance need measurement against any approved environment.
- German eID avoids a Malvin document-photo pipeline and can request age threshold data, but official German guidance requires an eID server path and may require authorization/trust-centre certificates. AusweisApp/SDK are free; server use/operation has costs, with no public tariff on the official integration page. [AusweisApp service-provider guidance](https://www.ausweisapp.bund.de/en/become-a-service-provider), [PAuswG §18](https://www.gesetze-im-internet.de/pauswg/__18.html).
- No new runtime dependency or paid service was added. Existing Firebase/Supabase costs depend on Malvin's actual plan, usage, retention and region; they cannot be estimated from this checkout.

## References

- [MediaPipe Face Landmarker for Web](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker)
- [Tesseract OCR documentation](https://tesseract-ocr.github.io/tessdoc/)
- [GDPR, including Articles 9 and 35](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng)
- [German AusweisApp eID provider guide](https://www.ausweisapp.bund.de/en/become-a-service-provider)
