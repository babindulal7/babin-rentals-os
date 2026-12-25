# Booqable bridge audit handoff — 22 December 2026

## Where the work is

- **Repository:** `babindulal7/babin-rentals-os` (the Sheets bridge's own Apps Script source was not reachable; these documents live here as the repository-native equivalent of the bridge's `docs/bridge/`).
- **Branch:** `claude/booqable-bridge-audit-59nd3i`
- **Starting SHA:** `343798c` (`origin/main` when the work began).
- **Final SHA:** the head of this branch's pull request.
- **Nothing merged, deployed, applied or published.**

## Changed paths

| Path | Change |
|---|---|
| `supabase/migrations/0329_external_hold_sync_sums_bulk_lines.sql` | New. RC-1 fix (R-1222.1), rewritten for O-93 (R-1222.5): sums matching bulk lines, keeps each line ID in the new `booqable_line_ids` column. |
| `scripts/e2e-lifecycle.mjs` | Steps L158 (RC-1) and L159 (RC-2). |
| `docs/verification/T9_NIGHTLY_RECONCILE.sql` | RC-2 fix (R-1222.2). |
| `scripts/reconcile-booqable-backup.mjs`, `.test.mjs` | RC-3 fix and three tests (R-1222.3). |
| `scripts/booqable-sheet-bridge/bridge-invariants.mjs`, `.test.mjs` | New reference rules and 13 tests for the Sheets bridge: exception scan, outstanding netting, publish eligibility, idempotent page merge, checkpoint, equipment state, overall sync state. Not deployed; the live Apps Script is untouched. |
| `src/lib/__tests__/stagingInventory20261121.test.ts` | Migration count 326 → 327 and 0335 listed, as every new migration does. |
| `docs/plans/MIGRATION_LEDGER.md` | 0335 claimed; next free 0330 (0328 is held by open PR #685). |
| `docs/OPEN_DECISIONS.md` §30, `PLAN.md` §4.2 | O-89 to O-96. |
| `RULINGS-2026-12-22.md` | R-1222.1 to R-1222.3 (engineering). |
| `docs/bridge/BRIDGE_2026-12-22_*.md` | The six audit documents. |
| `PROGRESS.md` | Session entry. |

## Commands

```
npm ci
npm run gates                                             # 18 of 18 PASS, exit 0
node scripts/e2e-lifecycle.mjs --only L158                # 131/131 green
node scripts/e2e-lifecycle.mjs --only L159                # 132/132 green
node --test scripts/booqable-sheet-bridge/bridge-invariants.test.mjs   # 13/13
node --test scripts/reconcile-booqable-backup.test.mjs                 # 5/5
```

Exact output: `BRIDGE_2026-12-22_RECONCILIATION_RESULTS.md` §5.

## Evidence

- Findings: `BRIDGE_2026-12-22_AUDIT_REGISTER.md`
- Proof and caveats: `BRIDGE_2026-12-22_ROOT_CAUSES.md`
- Counts and invariants: `BRIDGE_2026-12-22_RECONCILIATION_RESULTS.md`
- Blockers and approvals: `BRIDGE_2026-12-22_REMAINING_BLOCKERS.md`
- Workbook reads were made with the Google Sheets connector, read-only, 2026-12-22 03:45–03:50 NPT. No copy of the workbook data is committed.

## Rollback

| Change | Rollback |
|---|---|
| 0335 (if ever applied) | Re-run the 0311 body of `sync_external_holds`, then drop `external_holds.booqable_line_ids` (steps in `BRIDGE_2026-12-22_STAGING_0329.md`). |
| T9 reconcile SQL | Remove the `payment_type = 'Advance Payment'` filter and the Refund branch. |
| Reconcile script | `git revert` the commit's changes to the two script files. |
| Everything on this branch | Close the pull request; nothing outside the branch changed. |

## Next safe step

1. Babin reviews the pull request. O-89 to O-96 were answered on 22 Dec (R-1222.5); O-97 (freshness limits) is open.
2. Share the Apps Script project read-only (B-1) so the stale-refresh and report-stall causes can be proven and `bridge-invariants.mjs` applied to the real code.
3. Provide a redacted Booqable export of #1674 and #1476 (B-2) to explain the two deltas.
4. Apply 0335 on staging first, after a backup, when Babin approves (N-5).
