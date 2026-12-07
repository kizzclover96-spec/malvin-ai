# Sequential MHV workflow

## Current behavior

The MHV requirement opens a CAPTCHA-only view. Incorrect answers retain that stage. Only a successful backend verification response starts the development face stage. The CAPTCHA is removed, an animated “Opening face scan...” transition lasts approximately three seconds, and actual camera acquisition and model initialization start concurrently. Pending permission/model loading then remains visible as initialization. A live preview with an oval positioning guide appears once ready. The existing MediaPipe tracker calibrates a single neutral face and evaluates randomized movement instructions.

The workflow state machine owns CAPTCHA, transitioning, camera initialization, face positioning, movement challenge, completed, failed and cancelled. Media/inference data lives in the reusable hook. Completion releases resources, displays the result and returns to requirements after three seconds. Failed/cancelled attempts retain retry and return actions. Back, popup close and unmount release the stream and model, abort model fetching and stop animation callbacks. Late capture/model results are disposed. Only one recognition camera owner can exist in the tab.

The standalone AI-mode demonstration and duplicate MHV camera interface were removed. The separate synthetic MAV test remains in the age workflow. Camera initialization uses the same minimal video:true, audio:false constraints as the reported successful console test, explicitly muted inline playback, a permissions-policy check, bounded loading and errors with their actual browser exception name. A direct capture success alone does not establish that preview attachment, playback, model initialization or inference work.

## Trust boundary

Current authoritative clearance still comes from the existing backend CAPTCHA and its protected session. The face stage is enabled only by the authorized development demonstration flag. Its completion, failure or cancellation does not update backend verification, generate an attestation or change MSS/MAV/TOTP authorization. Backend CAPTCHA completion may therefore satisfy current MHV policy even if the local face stage fails. The interface states the two outcomes separately. No production claim that both stages are mandatory is made.

## Additional architecture required before authoritative production use

1. A protected backend MHV session must bind both stages to the verified Firebase UID, current MSS authentication binding, purpose, method/policy versions, nonce, expiry and revocation state. The server must issue the randomized movement challenge after its CAPTCHA verification and enforce order, deadlines and one-time consumption.
2. A trusted verification service must assess suitable capture evidence against that challenge. A browser boolean, landmark array or client-signed score cannot establish trusted capture or liveness. Server-side scoring alone also cannot exclude injected video. A first-party method would need a defined capture threat model, replay/injection and presentation-attack defenses, measured accuracy, failure handling and accessibility alternatives before approval. Potentially heavier processing needs separate infrastructure and cost approval.
3. A service-only finalization transaction must grant an expiring method-specific attestation only when both stages pass under the same valid session and policy. All applicable clearance, creation, save and export RPC boundaries would need to require that composite attestation, with concurrency-safe checks. Missing, stale, failed, revoked or incomplete evidence must deny clearance. Client requests must never assign the evidence outcome.
4. Persisted attempt limits, shared abuse counters, replay protection, cancellation and administrator revocation must apply across both stages. Audit events should identify decisions and versions without logging face frames, landmarks or secrets.
5. Before any real face evidence leaves the browser, approve the privacy purpose, consent and access controls, protected transport, minimal retention, deletion and incident procedures. This task adds no evidence collection endpoint or production biometric processing.
6. This verification remains within Malvin Studio and its backend. It must not become an installed offline Ale-X activation dependency or enter assistant packages.

These are proposed requirements, not implemented production functionality. NIST discusses trust in capture/processing and presentation/injection threats for biometric authentication. Its guidance helps evaluate a proposed trusted method, but a movement demonstration alone does not establish conformance. See [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html) and the [W3C media-capture specification](https://www.w3.org/TR/2026/CRD-mediacapture-streams-20261119/).

## Validation and manual checks

Run the repeatable browser regression from the repository root:

```powershell
node scripts/test-local-camera.mjs
```

The script uses explicit CAPTCHA HTTP response fixtures to test UI sequencing. It uses Chromium's actual media capture, permission controller and MediaPipe/WASM, with a local blank-video test device. It checks incorrect CAPTCHA isolation, automatic activation, the transition, inference, cancellation, repeat attempts, unmount cleanup, actual permission denial, invalid model responses, request timeout and return to requirements. No face success is simulated. The pure state-machine tests run with `node --test scripts/mhv-workflow.test.mjs`.

A separate physical-device attempt was executed with:

```powershell
node scripts/test-local-camera.mjs --physical
```

This uses no fake camera flags. In the test session on http://127.0.0.1:5187, direct camera acquisition passed, then the actual workflow automatically opened the device and processed frames with MediaPipe after the CAPTCHA fixture. Cancellation released the tracks and the return action passed. Images were not saved or sent to a service. This does not claim successful human movement completion or genuine Firebase/backend CAPTCHA integration.

For the genuine session, reload http://127.0.0.1:5173, open Basic security requirements and select MHV. With the local demonstration flag enabled, solve the actual backend CAPTCHA. Expect the transition, then the live preview, positioning and individual instructions. Complete them and confirm the camera stops and the result returns to requirements. Repeat with denial/cancellation and confirm the camera indicator clears. Record the exact phase and exception name on a failure. This browser/backend completion and a cooperative person's full movement challenge remain pending until observed.

## Changed files

- src/pages/assistant/panels/MhvWorkflow.tsx owns the sequential UI, CAPTCHA requests, transition and result navigation.
- src/studio/security/mhv-workflow.ts defines the single phase reducer and rejects invalid/stale transitions.
- src/pages/assistant/panels/useFaceScan.ts reuses the real capture/calibration/movement engine with caller-owned phases, minimal capture constraints and resource cleanup.
- src/pages/assistant/panels/RecognitionDemo.tsx retains only separate synthetic MAV testing.
- src/pages/assistant/panels/IntelligencePanel.tsx mounts the single MHV workflow and removes standalone/duplicated camera sections and the old CAPTCHA lifecycle.
- src/studio/supabase.ts passes the CAPTCHA-verification cancellation signal.
- scripts/test-local-camera.mjs tests sequential UI, real inference, permission denial, timeout, retry and cleanup, and offers the separate physical-device attempt.
- scripts/mhv-workflow.test.mjs tests guarded phase transitions.
- scripts/test-mss.mjs follows the extracted engine and verifies the updated trust boundaries.
- package.json includes the new state tests in test:mss.

Studio authentication contracts and all 34 Studio self-tests passed. MSS source contracts, administrative migration checks, the existing 20 runtime tests and four new state tests passed. The production build and git diff --check passed. No database or production configuration changes were made.
