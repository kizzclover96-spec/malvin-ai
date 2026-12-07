# MSS functional recognition demo

## Local setup

Recognition is available only in the Vite development server when the explicit flag is enabled. Create `.env.local` in the repository root with:

```env
VITE_MSS_RECOGNITION_DEMO=true
```

Run `npm install` and `npm run dev`, sign in to Malvin Studio, and open **Ale-X Creation Centre → Intelligence**. The demo remains behind the development flag and is not included in production builds. To try the synthetic MAV screen, set **Your profile → Registered legal owner name** to `Alexandra Example`.

### MHV camera movement demo

Select **Start camera challenge** and grant camera access. The browser requests one face, calibrates a neutral pose, and issues four randomized actions from the existing MHV helper: left/right, up/down, and eye close/open. Each action must be physically performed; steps advance automatically. A failed step can be retried. Cancel, completion, failure, and component unmount stop camera tracks, cancel the animation loop, and close MediaPipe.

The model and MediaPipe WASM are copied from local installed assets before the dev server starts. Camera frames and short-lived landmark observations remain in browser memory and are discarded. This demonstrates movement recognition only; it is not face identity, certified liveness, spoof resistance, or production authorization.

### MAV synthetic image demo

Choose **Load synthetic test card** or a local test image whose filename contains `synthetic`, `demo`, or `fixture` (8 MB maximum). The demo corrects EXIF orientation, can rotate the image, estimates quality and bounds, compares the fictional Testland logo/emblem templates, and runs Tesseract OCR in the browser. Results are evaluated against the current registered legal owner name and selected mode's local screening threshold. OCR name/date results are transient page state and are not sent to or stored by the backend.

The included card is fictional and visibly marked as a synthetic demo. Do not select real identity documents. The German profile remains disabled because approved/licensed reference assets are unavailable; no official artwork has been fabricated. The OCR worker and English trained data may be fetched from the Tesseract public CDN, but the selected image itself is processed locally and is not uploaded.

Basic mode has no MAV age requirement. The local demonstration displays 16+ for Spindle 0.02 and 18+ for Spindle 0.3. A preliminary screening pass or camera challenge completion never creates an age attestation, changes security records, satisfies production clearance, or unlocks a restricted mode. Protected backend CAPTCHA/MAV/MSS decisions remain authoritative and fail-closed. No migration or function was deployed.

## Scope and limitations

- Installed browser libraries: `@mediapipe/tasks-vision` and `tesseract.js`.
- Supported image profile: fictional synthetic Testland demo only. German identity-document recognition is unconfigured and disabled.
- Template matching is a lightweight pixel/template comparison for the included synthetic artwork, not document authenticity analysis.
- Camera challenge behavior must still be exercised with a physical camera and a human performing the prompts. No recognition accuracy was measured.
- Browser-only tests cover geometry, thresholds, field parsing, and scoring. They do not measure camera/model behavior, OCR quality across devices, or production authorization.
- Future production recognition would require a separately reviewed backend-verifiable workflow, authorized reference assets, security threat testing, and privacy/data-retention controls. Browser results cannot be trusted as proof.

The `registeredLegalName` Studio field is shown only in this development demonstration and is not part of the ANTP package or cloud request allowlists.
