# Intelligence provisioning implementation report

2026-12-06. Scope: the revised Studio-only Milestone 2 and AIM handoff. This updates the earlier milestone roadmap's integration boundary: Claude owns the independently developed phone application. Milestone 3 has not started.

## Result

New packages contain a compact versioned AIM extension. It binds to the existing installed identity, owner association, role/personality/preferences, voice/version, mode, configuration revision and operational contracts. It does not duplicate those values. Studio and official export use the same closed validation. Existing ANTP framing, selected voice packaging, storage/codec checks, MSS authorization and legacy manifests without AIM are preserved.

The Studio preview can optionally reach an explicitly configured development-only loopback llama.cpp-compatible runtime, using the existing AIC mode and cancellation boundaries. It checks a loaded model alias, bounds response allocation and history, rejects redirects/tool-call responses and surfaces runtime failures. Ordinary and explicitly requested local reasoning both receive transient history. Supported deterministic commands take priority; Basic cannot invoke the advanced adapter. A failed runtime does not silently trigger cloud inference. Existing authorized Spindle 0.3 cloud routing remains separately protected.

Three model artifacts have pinned publisher metadata and separate downloadable-resource definitions. All remain evaluation-only and unapproved for phone download. No artifact/model/native runtime was installed or downloaded. A local streaming verifier checks the expected file size, GGUF magic and SHA-256; it does not attest server honesty, model quality or native compatibility.

## Changed files in this update

This repository already contained extensive uncommitted changes. The following list is this update's scope, not the complete Git working-tree diff.

| File | Change |
|---|---|
| supabase/functions/_shared/intelligence-manifest.ts | New pure AIM factory, shared semantic validator, candidate IDs and generated-schema source. |
| src/studio/types.ts | Optional AIM extension typing, retaining legacy ANTP acceptance. |
| src/studio/package.ts | Generate/embed/audit AIM bytes; validate a present AIM against the enclosing mode. |
| src/studio/operations.ts | Add AIM to existing declarative configuration synchronization field list. |
| supabase/functions/alex-mss-authorized-export/index.ts | Allow the exact new optional extension and validate it with the shared contract; existing authorization/framing/integrity checks retained. |
| src/studio/intelligence/resources.ts | Three pinned evaluation artifact definitions, license references, versions and explicit missing Android approval. |
| src/studio/intelligence/desktop.ts | Bounded loopback-only desktop inference port. |
| src/studio/aic/types.ts | Optional history in the local-reasoning port interface. |
| src/studio/aic/core.ts | Pass history on both reasoning paths; report ordinary runtime failure without silent cloud escalation. |
| src/studio/aic/studio.ts | Register explicitly configured development-only adapter with bounded identity/style/role context. |
| src/pages/assistant/panels/TestPanel.tsx | Accurate preview instructions about local resources and backend-authorized cloud use. |
| vite-env.d.ts | Type the two optional local preview environment settings. |
| scripts/generate-intelligence-contracts.mjs | Generate/check schema, example and resource catalog drift. |
| scripts/intelligence-resource-files.mjs | Streamed local artifact size/format/hash verification. |
| scripts/check-intelligence-resource.mjs | CLI for checking an explicitly supplied local artifact against the catalog. |
| scripts/intelligence-provisioning.test.mjs | Eight focused test groups covering manifests/packages/resources/HTTP failures/history. |
| scripts/test-intelligence-preview.mjs | Isolated actual Chromium preview interactions with synthetic loopback inference responses. |
| package.json | Include provisioning tests and generated-contract drift check in test:studio. |
| docs/schemas/alex-intelligence-manifest-v1.schema.json | Generated closed Draft 2020-12 AIM schema. |
| docs/examples/alex-intelligence-manifest-v1.json | Generated complete Spindle 0.02 AIM example. |
| docs/schemas/intelligence-resource-catalog-v1.json | Generated evaluation artifact catalog. |
| docs/ALEX_SMARTPHONE_INTELLIGENCE_INTEGRATION.md | Standalone Claude handoff: bindings, lifecycle/protocol, native interfaces, resources, security, errors and acceptance tests. |
| docs/ALEX_INTELLIGENCE_PROVISIONING_REPORT.md | This scope, measurements, validation and limitation report. |

## Actual validation

| Check | Result and scope |
|---|---|
| npm run test:studio | Auth/module static checks; 35 existing engine/package/transfer/audio checks; 19 AIC plus eight provisioning tests; generated-contract drift check. |
| npm run test:mss | 66 source-contract assertions, admin migration source check and 24 executable unit/handler/auth/workflow tests passed. These source checks do not replace SQL runtime testing. |
| All ten Edge Functions | Deno check with --node-modules-dir=none and --no-lock passed. Existing dependency cache used; no deployment. |
| Focused strict TypeScript | Zero diagnostics for changed Studio modules/TestPanel and their imported graph using the existing tsconfig and an already installed compiler. This was not a claim that every unrelated legacy component was type-checked. |
| Chromium preview | Five checks passed using the actual TestPanel, AIC and desktop adapter: visible labelled synthetic answer, deterministic arithmetic bypass, visible runtime failure without cloud, Basic isolation, and abort on unmount. No page exceptions. |
| Local PostgreSQL malvin-db-final | Unchanged admin 18/18, MSS 83/83, account isolation 64/64, CAPTCHA integration 13/13: 178/178, plans/counts checked and final rollback observed in every suite. No SQL/migration files changed. |
| Production build | Passed; five role packs validated. Existing voice validation reports zero complete developer voice packs. |
| git diff --check | Passed, with existing Windows LF/CRLF informational warnings. |

The first sandboxed loopback fixture run was blocked by local socket permissions; the test was rerun with local network access and passed. Chromium initially exposed a test-harness wait mistake (waiting for an empty input's Send button to become enabled); its wait now checks actual rendered results. Neither failure required relaxing production behavior.

Package tests exercise the real builder, binary framing, package checksums and both manifest validators. They reject altered/null/unknown AIM data even after recomputing the enclosing checksum, and accept a legacy package without AIM. They do not execute the export RPC against a genuine Firebase identity. HTTP inference fixtures test actual network handling with synthetic answers, including invalid alias, tool calls, redirects, malformed/oversized JSON and cancellation.

Measured synthetic package sizes: Basic 39,644 bytes; Spindle 0.02 39,868; Spindle 0.3 39,864. Their AIM payloads are 2,424 / 2,634 / 2,633 bytes. The existing broader round-trip fixture measures 99,628 bytes including synthetic voice data. No model weights/native libraries/universal databases are present in these packages. Actual selected voice and configuration sizes still determine real transfer capacity.

## Remaining requirements and compatibility limits

1. No reviewed local inference executable or cached model was found in the checked local command/default-cache locations. Actual model generation/quality/latency remains untested. Follow the optional manual desktop instructions in the handoff before claiming inference.
2. No smartphone, Android or firmware file was modified. Current firmware/phone retrieval of the complete extension and physical storage/playback are unverified. No new transport command or production synchronization service exists.
3. Package hashes establish integrity, not origin. Current ANTP identity remains explicitly development-unverified; authorized device/owner pairing, portable authenticated origin proof, durable revision replay protection and a compatible retrieval implementation still block production activation of this future phone contract. No cryptographic proof is fabricated by AIM.
4. Model metadata and SHA-256 came from pinned publisher repositories; complete artifacts were not fetched or independently attested. All catalog phone approvals remain false. Native build/ABI/API tests, distribution/license inventory, memory/storage arbitration, battery/thermal measurements and consented resource management remain future phone work.
5. Knowledge datasets, embedding models, production ASR/TTS mapping to the selected voice, approved web provider and personal-memory storage are not implemented. Missing engines must report unavailable. The four existing memory gates stay false in Studio preview, and configuration updates must preserve future owner-local memories.
6. No real Firebase/browser account integration, physical NeuralSpine transfer, phone inference or offline audio test was performed by this task. Existing backend database security was regression-tested locally only.
7. No production deployment, paid inference, remote database operation, migration/permission change, signing-key rotation, cloud allowance/mode behavior change or Milestone 3 implementation occurred.
8. The changed official export validator is undeployed. An old running handler will reject the new optional extension until reloaded/updated. Coordinate a future backward-compatible handler release before publishing the new frontend; local source validation is not a successful live official export.

Run the Studio, MSS, build, contract-drift and optional Chromium commands in the standalone handoff. No new service is started automatically and no restart is required for a default preview. To enable the optional local model adapter, start a reviewed runtime explicitly on loopback, set the two documented development environment variables and restart Vite. Remove those process variables and restart Vite to disable it.
