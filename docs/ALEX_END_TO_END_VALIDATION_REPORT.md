# Milestone 8 end-to-end validation

2026-12-07. Actual Studio/desktop execution is distinguished below from synthetic authority/device fixtures and unvalidated native behavior. No production readiness claim.

## Executed regressions

| Check | Result |
|---|---|
| Full Studio | **270/270** groups; 35 existing self-checks; auth/module-graph and all generated-contract checks |
| New system suite | **20/20**, included in 270; all-mode package fixture is one additional group |
| MSS | 66 static contracts, admin migration source checks, 24 executable groups pass |
| SQL | **18 admin +83 MSS +64 isolation =165/165**, actual existing local PostgreSQL roles, exact TAP plans/exit codes/rollbacks |
| Extra SQL cloud-mode path | 86/86 (83 overlap, **three additional unique** checks); saved 0.02 cannot reserve cloud despite advanced security clearance |
| SQL postconditions | 32/32 public tables retain RLS, zero matching synthetic accounts, no approved/available MAV methods |
| Edge Functions | **10/10** Deno checks, `--no-lock --node-modules-dir=none`; no deployments |
| Strict TypeScript | 5.9.3, **159 source/library files**, zero diagnostics, no emit |
| Neutral SDK closure | **46 modules /223,918 bytes** unminified ESM in memory; no platform adapter/credential/UI dependencies or platform globals |
| Chromium | **11 checks passed** with original 15-second interaction/startup assertions; final module bootstrap **3,172 ms** |
| Build | Exit 0, **2,551 modules**, five role packs, zero complete voice packs accurately reported |
| Contract/diff | Existing AIM/AMI/AWI/AKE/ALE/speech/behavior plus SDK/resource inventory drift checks and `git diff --check` pass |

Existing assertions were preserved. No migrations/SQL fixtures/Edge implementation changed. SQL roles/claims are synthetic runtime tests, not cryptographic Firebase token validation. No real Firebase login, positive Gemini billing transaction, official deployed export or remote Supabase operation was performed.

## Actual model, speech and retrieval runs

`benchmarks/milestone-8-system-local.json`: **11/11 integrated scenarios**, existing pinned Qwen2.5 1.5B Q4_K_M/llama.cpp b12977, three accepted grounded AKE selections and one actual creative ALR generation. Definition/constant/role queries took 2,146/1,201/1,440 ms; creative ALR 1,548 ms. Arithmetic `(2+3)*4` returned 20 in 6 ms; exact fraction, unknown knowledge, confirmed owner recall, offline current/unsupported information and explicit cloud rejection stayed on their expected engines. Cloud calls, provider calls and external fetch attempts were zero. Synthetic owner/gates and original knowledge seed were used; no Android or physical installation proof.

`benchmarks/milestone-8-system-speech.json`: actual synthetic captured PCM → **Vosk → integrated runtime/AIC/ALE → Piper**, result **12**, **11,914.8486 ms**, **26,624 output PCM bytes**, two real local speech jobs, zero cloud calls. Capture buffers passed through actual controller cleanup. Output was a measured sink, not physical speaker/earbuds; input was generated corpus audio, not a physical microphone. Actual worker models/hashes are checked by the existing evaluation code. Final speech engine, voice identity/emotion and native audio remain open.

`benchmarks/milestone-8-system-web.json`: six public queries, **seven HTTP 200** responses across Wikipedia/Crossref/Wikidata, **two actual Qwen generations/accepted selections**, cloud calls zero. Final reference/comparison had answered evidence; academic/numerical were **partial**; current-academic was partial/insufficient evidence; weather was unavailable. AIC's outer answered status means displayable content, not complete evidence. Query times were 5,545/3,055/2,232/3,413/3,439/1 ms. These are small public, explicitly synthetic-approved queries with provider/network variability, not genuine owner query consent or general search coverage. Earlier trial results differ; the retained JSON is the final run.

M7's 38 behavioral/adaptive groups are rerun in the full suite. The new composed AMI→AAI→ABE test confirms a preference affects expression, deletion removes that effect, safety remains serious and ALE stays numerically exact. M7 actual Qwen bounded-choice evidence remains historical; M8 does not pretend all behavior fixtures are fresh neural conversations.

## Provisioning/lifecycle fixtures

The actual Studio builder and byte validator generated all three packages with canonical AIM and explicitly unverified development ownership/not-authorized phone status. Bytes: Basic **39,644**, 0.02 **39,868**, 0.3 **39,864**; AIM bytes **2,424 /2,634 /2,633**. Ten tiny synthetic PCM resources each; no complete real voice pack. Legacy packages without AIM still pass; altered/rehashed AIM is rejected by existing tests.

Transfer/commit/reconnect/rollback fixtures in the preserved 35 self-checks and new runtime tests cover architecture behavior. No physical NeuralSpine receipt or authenticated BLE retrieval exists in this evidence. All four memory gates individually deny access when false. Configuration revisions preserve external AMI; correction/deletion changes cached recall; miswired/changed owners cannot retrieve old facts. Missing/incompatible/low-storage resources reject without permission expansion. AKE existing tests retain interrupted/corrupt/cancelled update rollback; the new universal resource planner does not perform native disk installation.

Tools are synthetic registered operations. Permission revocation and epoch change while confirming prevent execution. Context change after dispatch returns indeterminate with no private receipt. Same request repeats once; changed context requires reconciliation. An explicitly registered Basic readiness tool preempts pending inference and returns `smartphone_disconnected`, without pretending a contact was notified. Native permissions/receipts/priority and restart journaling require physical/native tests.

## Investigated failures and limits

Initial direct deterministic SDK export exposed extensionless imports unsupported by Node's TS source loader. Explicit `.ts` imports corrected portability without altering command behavior. Strict compilation, existing arithmetic and full regressions passed afterwards.

Final lifecycle review also caught an initial-refresh audio cancellation: a host-supplied speech cancellation callback could cancel the first legitimate dispatch. Cleanup is now requested only for an existing stamped context or explicit lifecycle change, with a regression verifying the first request does not stop itself. No native playback success is inferred from this fixture.

Chromium twice timed out during initial module boot under concurrent validation, showing an empty interactive document and no runtime exception. Request timing/failed-module diagnostics were added. A temporary extended bootstrap deadline was removed; **all original 15-second assertions remain**. The final rerun booted in 3,172 ms and passed all 11 checks. The intermittent earlier bootstrap cause is not conclusively resolved; retain it as harness/startup reliability risk, not a fabricated product fix. No functional assertion was relaxed. Sandbox-restricted native/process/loopback checks used authorized elevated local execution where required.

No proof of comprehensive semantic prompt-injection resistance, subjective behavioral/voice quality, real owner/phone authorization, encrypted native storage, durable native resource installation, Android performance, physical audio/IR/sensors/calls or production cloud success follows from these results. See security and blockers reports.

## Reproduce locally

From `C:\Users\kizzc\malvin-ai` in PowerShell, with existing cached artifacts/local containers:

```powershell
npm run test:system
npm run test:studio
npm run test:mss
node scripts/check-behavior-types.mjs
node scripts/generate-aisdk-manifest.mjs --check
node scripts/audit-aisdk-boundary.mjs
node scripts/check-milestone-8-backend.mjs
node scripts/test-local-spindle-cloud.mjs
node scripts/evaluate-system-local.mjs
node scripts/evaluate-system-speech.mjs
node scripts/evaluate-system-web.mjs --model
node scripts/test-intelligence-preview.mjs
npm run build
git diff --check
```

Evaluation scripts verify cached pins, use free loopback ports (8192 local Qwen;8191 AWI/Qwen;5188 Chromium), stop only their own children and write M8 evidence/ignored logs. Do not run competing instances or kill existing services to obtain ports. No automatic download, container recreation, migrations or deployment occurs. Backend runner targets only `malvin-db-final`; the compiler is read from an installed toolchain without smartphone writes. Reruns may have different model/network timings and partial results; inspect reports rather than treating HTTP 200 as factual correctness.
