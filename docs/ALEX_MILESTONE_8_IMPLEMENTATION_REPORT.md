# Milestone 8 — Complete Studio intelligence integration

2026-12-07. Studio implementation and desktop validation delivered for review. Milestones 0–7 retain their accepted Studio scope. **Not production-ready; no deployment, smartphone/firmware edits or MVE implementation.**

## Consolidation

The existing source barrel is retained as AISDK **0.8.0**, rather than relocating the accepted engines or introducing another personalized package. New `aisdk/runtime.ts` composes the existing AIC with AMI, engine ports, optional AAI/ABE and host lifecycle. `manifest.ts` describes platform boundaries and existing versions. `resources.ts` plans independently installed universal resources against trusted pins, adapter/dependency versions, distribution approval and actual available staging capacity. It is not a downloader or an alternate AIM.

The SDK now also exports the existing deterministic engine, operational/sync policy and emergency contract. A neutral ESM build audits the actual import closure: **46 modules, 223,918 unminified bytes**, no Firebase/UI/native/evaluation-adapter dependencies or browser/Node globals. No SDK distribution license or Android runtime is invented by this bundling result.

## Runtime/lifecycle behavior

`IntegratedAleXRuntime` accepts host-resolved current identity, role, mode, configuration revision, resource revision, active authority and the existing four memory gates. No request body or package self-assertion establishes these values. Every request goes through AIC. Live changes cancel outstanding work, stop attached speech through the host callback and reset working/behavior state. Configuration updates keep the same external AMI instance and identity; no database reset is performed.

The live stamp includes AMI's revision/expiry/permission context. Cached recall cannot outlive correction/deletion. A memory adapter bound to a different owner/assistant/epoch/role/mode is rejected. The explicit `recall()` lane strips cloud/history and requests AIC memory handling. Hosts must never copy private recall into ordinary public histories; the separate existing private ALR guard remains the mechanism for private reasoning sessions.

Eight ordinary requests plus one essential-operation slot are bounded. Host-reviewed `runEssential()` tool IDs can interrupt inference/speech without bypassing ToolRegistry permissions, capability/mode checks, confirmation or destination receipts. The test only reads synthetic emergency readiness; no call/SMS/local hardware event is claimed. Native system services must maintain their own independent responsiveness.

Mutation IDs survive core refresh within the runtime object: same-context repeats reuse AIC's journal; changed-context repeats require reconciliation and never reexecute automatically. Capacity is 256 retained mutation identities. Restart-safe idempotency remains a destination/native requirement. There is no autonomous model-to-tool dispatcher.

## Corrections from integration review

1. Added an optional AIC **authorityGuard**, separate from the existing private-memory guard. Host lifecycle revocation invalidates public results without incorrectly classifying every request as private or blocking legitimately authorized AWI/cloud routes.
2. ToolRegistry rechecks live permission after asynchronous confirmation and checks the optional AIC host guard before execution. Revocation/owner change while confirming cannot execute the approved earlier request.
3. If context changes after actual dispatch, AIC/runtime returns **indeterminate**, removes old private result data and requires reconciliation. It does not claim that a potentially completed operation never occurred.
4. Memory binding and version stamps protect the composed runtime from miswired/cached owner recall. Existing AMI confirmation, storage and gates remain unchanged.
5. Explicit `.ts` imports in the deterministic engine/phrases permit direct source execution with the existing Node strip-only toolchain; engine behavior is unchanged.
6. Initial runtime construction no longer cancels its own attached speech session on first dispatch. Existing-context refresh and explicit lifecycle change still request cleanup; a dedicated regression covers the initial/changed distinction.

## Scope/files

New: `src/studio/aisdk/{runtime,manifest,resources}.ts`; `scripts/system-integration.test.mjs`, `generate-aisdk-manifest.mjs`, `audit-aisdk-boundary.mjs`, `evaluate-system-{local,speech,web}.mjs`, `check-milestone-8-backend.mjs`; SDK/resource descriptors and M8 evidence/reports.

Modified: SDK exports; AIC core/tools guards; speech dispatcher accepts the structural `run` interface; deterministic engine/phrases import extensions; stale resource-catalog comment; real package-fixture regression; Chromium startup diagnostics; npm test integration; ignored `.local/system-eval/`. Existing unrelated working-tree changes were preserved.

No migrations, SQL fixtures, Edge implementation, authentication/provider architecture, intelligence modes, Vin weights, AIM/ANTP schema, USB/BLE wire messages, role definitions, selected voice assets, smartphone or firmware were changed. No secrets or new dependencies were introduced.

## Evidence and scope of completion

Full Studio **270** final groups (249 accepted +20 system groups +1 package fixture), 165 existing SQL assertions plus three unique mode-reservation checks, ten Edge checks, strict typing, production build and Chromium checks are recorded in the end-to-end report. Actual integrated Qwen knowledge/ALR, live AWI with local selection, and Vosk→AIC/ALE→Piper executed. Hardware tools/pairing/lifecycle authority are synthetic fixtures.

The ten requested documents form the current consolidation/handover. Historical milestone reports remain dated evidence and are not rewritten to imply native completion. Final acceptance is for user review; the explicit subsystem status matrix and open gates are in `ALEX_FINAL_STUDIO_CLOSURE_REPORT.md`.
