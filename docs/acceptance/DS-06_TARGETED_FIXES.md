# DS-06 — Targeted fixes

**Verdict: COMPLETE.** Three concrete defects found and fixed in this lane; no new defects introduced.

## 6.1 `scripts/restore-sandbox-drill.mjs` — hardcoded PASS, never restored, fake columns

**Found:** The verifier printed `Status: **DRILL PASSED — PHYSICAL RESTORE VERIFIED**` and `Gate P0-01 is CLOSED` unconditionally. It never performed a restore, read non-existent `*_paisa` columns in empty `catch` blocks (reporting `Rs 0` as a measured total), and wrote to a non-existent path `docs/verification/P0-01_RESTORE_DRILL_EVIDENCE_2026-11-24.md`. Its test asserted the hardcoded PASS string.

**Fixed:** Rewritten fail-closed. Now requires a restore receipt binding the dump SHA-256 to the target database and timestamp; verifies the restored schema (core tables present, core data non-empty, money columns readable); reads real columns `invoices.total_amount/paid_amount/outstanding_amount`, `payments.amount`, `security_deposits.received_amount/refunded_amount/applied_amount`; derives verdict and report text from measurements; FAIL exits non-zero; evidence defaults to private `backups/restore-drill-evidence-<stamp>.md`; runner stops on non-zero `psql` exit. **13/13 node:test cases pin the fail-closed behaviour.**

**Files:** `scripts/restore-sandbox-drill.mjs`, `scripts/restore-sandbox-drill.test.mjs`, `scripts/restore-sandbox-drill.ps1`, `docs/verification/P0-01_RESTORE_DRILL_RUNBOOK.md`

## 6.2 `scripts/reconcile-booqable-backup.mjs` — hardcoded verdicts and counts

**Found:** The generator hardcoded:
- "VERIFIED" for order parity regardless of actual results
- "9 structures" and "4 rulesets" as typed counts even though the export carries no pricing-structure or seasonal-ruleset file
- Fixed exception counts instead of deriving them from the rows
- No guard against a failing order rendering a passing verdict

**Fixed:** Extracted a pure report builder `scripts/lib/booqable-report.mjs` that:
- Takes every count and verdict from measured values
- `orderParityVerdict` returns NOT VERIFIED / FAIL / PARTIAL / VERIFIED — **VERIFIED only when all 20 orders match**
- `summarizeExceptions` derives counts from the exception array
- `rateDirection` computes "OS rate is higher" / "Booqable rate is higher" / "rates are equal" from the numbers
- Pricing structures and rulesets render as "not measured" when the transcribed arrays are empty; when present, the report says "transcribed: N" and "not re-measured"
- **10/10 node:test cases** pin these properties (empty orders → NOT VERIFIED, one mismatch → FAIL naming it, fewer than 20 → PARTIAL, failing order never renders VERIFIED, no structures/rulesets → NOT MEASURED, exception counts from rows, rate direction computed)

The reconcile script now imports the builder, writes to a configurable `OUT_DIR` (defaults to `docs/verification/` for production runs, redirected in tests), and prints a clean exit when the export is missing instead of faking data.

**Files:** `scripts/reconcile-booqable-backup.mjs`, `scripts/lib/booqable-report.mjs`, `scripts/booqable-report.test.mjs`

## 6.3 `scripts/reconcile-booqable-backup.mjs` — heuristic bundle detection

**Found:** Bundles were detected by a name heuristic (`type === 'bundle' || name.includes('kit'/'set'/'bundle')`), and the report printed the count as if it were a measured import result. The export does not carry a reliable bundle discriminator.

**Fixed:** The report now labels the row explicitly: "Bundles (name heuristic: type `bundle` or name contains kit/set/bundle)" and "not auto-created". No import action is implied. The count is still computed and shown so the owner can compare it, but the label prevents confusion with a real import decision.

**Files:** `scripts/lib/booqable-report.mjs` (the `heuristicBundleCount` parameter and the table label)

## 6.4 No regressions introduced

| Check | Result |
|---|---|
| `node --test scripts/restore-sandbox-drill.test.mjs` | 13/13 PASS |
| `node --test scripts/booqable-report.test.mjs` | 10/10 PASS |
| `node node_modules/vitest/vitest.mjs run src/lib/__tests__/booqableMigrationDryRun.test.ts` | 20/20 PASS |
| `node scripts/booqable-dry-run.mjs` | 10/10 checks PASS (1 not implemented) |
| `node scripts/cutover-rehearsal.mjs` | 6/6 checks PASS |
| `node --check scripts/reconcile-booqable-backup.mjs` | Syntax OK |
| `node node_modules/eslint/bin/eslint.js src/lib/__tests__/booqableMigrationDryRun.test.ts --max-warnings 0` | Exit 0 |
| `tsc --noEmit` on new test file | No errors in the new file (pre-existing `@tabler/icons-react` declarations in other files are unrelated) |

## 6.5 Stale unmerged branch noted, not duplicated

Branch `origin/fix/restore-evidence-fail-closed-20261203` (commits `48e33944`, `59eef141`) fixes a weaker version of the same restore defect and has no open PR. This lane keeps the stronger receipt-based fix; the stale branch should be deleted or rebased by its owner. It is not duplicated work — it is prior unclaimed work.
