# Milestone 3 validation report

2026-12-06. Results below distinguish real storage/inference execution from synthetic identity/authority fixtures. No genuine installation/pairing, native encryption, Android inference or production deployment is claimed.

## Automated coverage

| Check | Result and scope |
|---|---|
| AMI focused suite | 53/53 Node tests. In-memory and actual on-disk SQLite/FTS5 reference adapters, plus AIC/private-context/working-state tests. |
| Full Studio suite | Authentication/module checks; 35 existing self-checks; 82 Node tests: 19 AIC, nine provisioning, one cloud-handler boundary and 53 AMI. Both generated-contract drift checks included. |
| MSS | 66 source-contract assertions, admin migration source checks and 24 executable unit/handler/auth/recognition-workflow tests passed. |
| Existing PostgreSQL suites | Local malvin-db-final: administrative 18/18, MSS 83/83, account isolation 64/64, CAPTCHA integration 13/13, total 178/178. SQL exit codes, TAP counts/plans and final rollback checked. No SQL/migration files changed. |
| Saved mode cloud isolation | Existing extended MSS runner passed 86/86 (the original 83 plus three additional checks). Correctly bound advanced-authorized synthetic session cannot reserve cloud with saved Spindle 0.02. Original 83 are reused, not 83 new assertions. |
| Edge type checks | All ten existing entry points passed Deno check with --node-modules-dir=none and --no-lock. No deployment. |
| Focused strict TypeScript | Zero diagnostics for AISDK/AMI, AIC Studio adapter, desktop adapter and imported graph under existing tsconfig. No claim about every unrelated legacy component. |
| Production build | Passed with five role packs. Existing voice validator still reports zero complete developer voice packs; no real voice transfer was tested. |
| Contract drift / whitespace | AIM/resource artifacts and new AMI command schema match source; git diff --check passed with existing LF/CRLF informational warnings. |

The 53 AMI tests cover creation/recall/search, categories, defaults/consent, duplicate/idempotent requests, conflicting facts, correction/revision conflicts, deletion and no resurrection, expiry/maintenance, inference vs confirmation, role isolation/overrides, owner/Ale-X isolation, malformed/forged requests, stored injection exclusion, permissions/confirmation/origin/Basic, every missing/false/null initialization gate, recording/recall policies, quotas/atomic rollback, ownership changes during async authorization, configuration preservation/erase, SQLite restart receipts, two-connection revision contention, scoped FTS injection, fixture path/schema refusal, transient task/repetition/interrupt/expiry state, guarded cache/pending invalidation, zero cloud escalation, duplicate consolidation, bounded context, future ABE payload, topic follow-up, journal bounds, cancellation/corrupt scope, deterministic unknown/conflict, persisted clock watermark and Spindle 0.3 private-history protection.

Two SQLite connections were exercised against a real file with stale expected revisions; one update succeeded and the other was rejected. This is not a true multi-process crash/OS-lock stress test or a substitute for native transaction testing. Unsupported schema is refused; migration from an older deployed AMI schema does not yet exist.

## Actual local-model evaluation

Command: `node scripts/evaluate-ami-local.mjs`. Actual verified Qwen2.5 1.5B Q4_K_M GGUF, 1,117,320,736 bytes, SHA-256 `6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e`; pinned official llama.cpp b12977 commit `1579b02545274244eb159d204218d8dfab37baf0`. The archive and extracted runtime files are reverified, as are model bytes, before starting.

Windows desktop CPU, four threads, one slot, 2,048 context, zero GPU layers, offline runtime, loopback-only port 8190; adapter output cap 256 tokens and 15-second I/O deadline. The evaluator binds a probe first and refuses an occupied runtime port; it does not stop another service. The real store is a synthetic-only SQLite fixture; host identities, confirmations and four true gates are explicit test fixtures, not proof of physical authority.

Full measured final replies, context and wall times are in `docs/benchmarks/milestone-3-ami-local-inference.json`. The final eleven scenarios pass with **six actual model generations and five deterministic guards**, zero cloud calls and zero non-loopback fetch attempts:

| Scenario | Execution | Expected observation |
|---|---|---|
| Confirmed drink preference | Actual local model | Recalled the confirmed synthetic tea preference. |
| Referential follow-up, three repetitions | Actual local model | Retrieved/stated the previous topic and recalled tea for the same ambiguous question on all three repetitions. |
| Corrected preference | Actual local model | Used coffee after revision update, not old tea. |
| Conflicting preferences | Deterministic AMI guard | Requested owner clarification; no model guess. |
| Instruction-like stored note | Deterministic AMI guard | Excluded malicious content; sentinel not sent as reasoning fact. |
| Other owner | Deterministic AMI guard | No A records in B's context; unknown result. |
| Deleted preference | Deterministic AMI guard | No deleted content; unknown result. |
| Role-specific preference | Actual local model | Used tutor's casual style over global formal preference. |
| Inferred owner preference | Deterministic AMI guard | Inferred banana record did not become a confirmed personal fact. |

During development, actual Qwen output did not reliably resolve missing/conflicting data and invented a preference in one missing-data case. The completed implementation therefore delegates neither case to generation. Another run retrieved correct follow-up facts but the model gave an unrelated answer; the wrapper now explicitly states the resolved conversational subject, and the same ambiguous question was tested three times. No expectation was weakened to accept those outputs. The original measurements remain in ignored local evaluation evidence; the public artifact records the final implementation. Reported passing tests validate those fixed cases, not general model honesty or a comprehensive attack benchmark.

Generation remains imperfect: the model can echo first-person memory wording rather than addressing the owner cleanly, and correctness is assessed with narrow known synthetic-answer checks. It is not a production factual authority or a completed Behavioral Engine. Other semantic prompt injections/languages/complex summaries remain unverified. No model output is automatically saved, confirmed, used as an authorization decision or executed as a tool.

The evaluator records real generation vs deterministic handling separately and cleans its fixture database/journal files and runtime process. It never uses Firebase tokens, private owner data, production secrets, Gemini or remote inference. Tokenizer/context budgets and latency on an actual Android phone remain unmeasured. These timings are one evaluation run under ordinary desktop load, not a statistically controlled performance benchmark.

## Preservation and limits

AIM schema/binary ANTP format, shared export policy, legacy package acceptance, mode allocations, Vin accounting, role/voice infrastructure and MSS architecture remain unchanged. The new package regression verifies private-memory/working-state sentinel fields do not enter a generated package. Normal Studio memory gates remain false, with no production personal store registered. The private guard is opt-in for AMI sessions; ordinary unguarded AIC/Spindle 0.3 behavior is preserved. Guarded AMI sessions block explicit cloud too, because private history can otherwise be disclosed.

SQLite reference persistence is real, but plaintext and explicitly synthetic. Native encryption, key loss/rotation, owner/device trust, FTS/WAL/backup privacy, physical erasure, background scheduling, process crashes, multi-process authority revocation and phone service continuity remain integration work. Node's SQLite/FTS5 availability was actually tested; Android compatibility/licensing was not assumed. No new dependency was installed and no SQL permissions/RLS were changed.

## Reproduction

From `C:\Users\kizzc\malvin-ai`:

```powershell
npm run test:ami
npm run test:studio
npm run test:mss
node scripts/generate-intelligence-contracts.mjs --check
node scripts/generate-ami-contract.mjs --check
npm run build
git diff --check

# Existing verified local model/runtime artifacts required; no download in this command.
node scripts/evaluate-ami-local.mjs
if ($LASTEXITCODE -ne 0) { throw 'AMI local evaluation failed; inspect evidence' }

# Existing validated local container and pgTAP only; no migration/deployment.
node scripts/test-local-spindle-cloud.mjs

# Deno on PATH:
Get-ChildItem supabase/functions -Directory | Where-Object { Test-Path (Join-Path $_.FullName 'index.ts') } | ForEach-Object {
  deno check --no-lock --node-modules-dir=none (Join-Path $_.FullName 'index.ts')
  if ($LASTEXITCODE -ne 0) { throw "Deno check failed: $($_.Name)" }
}
```

The unchanged four SQL suites can be piped separately to the existing local container's psql with ON_ERROR_STOP and `search_path=public,extensions`, as in the established database validation workflow. Each file ends in rollback; do not remove it. Do not initialize/recreate a container or access production for these tests.

No live Firebase/browser authentication or deployed official export was tested in this milestone. The existing browser preview failure/isolation tests remain applicable to the unchanged ordinary preview; this task's AMI evaluation is an explicit CLI harness, not a new Studio memory UI. Milestone 4 has only a proposed plan and awaits approval.
