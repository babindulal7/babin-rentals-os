# BR-08 — Booqable bridge readiness report — 22 December 2026

**Verdict: NOT READY for a live rollout.** The app-side repairs are fixed and tested locally. The Sheets bridge repairs are written as tested reference rules only, because the live Apps Script source is not reachable. Booqable stays the authority (parallel trial).

## Exact commit verified

- Repository: `babindulal7/babin-rentals-os`, branch `claude/booqable-bridge-audit-59nd3i`, pull request #687.
- Starting point: `origin/main` 343798ce; Phase 1 commit e9d713b4; BR-01/BR-02 commit 5a34b8ed.
- Commit the gates ran on: **a3c0e7e4** (all code, migration and test changes). The final commit on top of it adds only this report, `PROGRESS.md` and the working-note references; `npm run lint:progress` and `npm run test:bridge` were re-run on it.
- Combined check (scratch copy, not pushed): `origin/main` + PR #685 (fd87b5ed) + this branch. Two text conflicts (`docs/plans/MIGRATION_LEDGER.md`, `src/lib/__tests__/stagingInventory20261121.test.ts`); resolved by keeping both migration rows, "next free 0330", and a count of 328 files.

## Gates

`npm run gates` on a3c0e7e4, 22 Dec 2026 ~05:40 NPT: **18 of 18 PASS, exit 0.**

| Gate | Result |
|---|---|
| Typecheck | PASS |
| Lint source | PASS |
| Local API verification safety guards | PASS |
| Unit tests and coverage (offline mock backend) | PASS, 9,124/9,124 in 871 files |
| Migrations build from scratch (check:pglite) | PASS, 327/327 applied, 0 failed |
| Migration planner fail-closed and selftests | PASS |
| Booking and invoice financial integrity | PASS |
| Authenticated security and branch-Reset regressions | PASS |
| Lifecycle (check:lifecycle) | PASS, 132/132 green, 0 known-red |
| Record sections, equipment lifecycle and membership RPC contracts | PASS |
| Verified partial serial and quantity Return reservations | PASS |
| PROGRESS.md carries Completion and Remaining | PASS |
| Completion receipt integrity | PASS |
| Page shell design invariants | PASS |
| Staff UI contains no developer notes | PASS |
| Contrast (WCAG AA, light + dark) | PASS |
| No fixture imports in production code | PASS |
| Production bundle | PASS |

check:pglite and check:lifecycle were green in the same run, so the O-93 version of **0335 is Verified on PGlite** (R-35). Not applied anywhere (N-5).

Also: `npm run test:bridge` 27/27 (not part of the 18 gates).

**Combined state** (scratch copy of `origin/main` + PR #685 + this branch, not pushed): check:pglite **328/328 applied, 0 failed**; check:lifecycle **132/132 green**; staging inventory test 2/2 with the count set to 328. So 0328 and 0335 apply together. Whichever PR merges second must take the two-row ledger and the 328 count.

## Source and destination counts (read-only, 22 Dec ~05:10 NPT)

| Dataset | Booqable count | Staged | Published | Unique IDs / FK check | State |
|---|---:|---:|---:|---|---|
| Orders | 1,689 | — | 1,689 | not re-run | OK (synced 04:43:51 NPT) |
| Rental lines | 47,298 | 47,299 rows in `_Rental_Lines_Stage` (incl. header) | 47,298 | not re-run on the new publish | OK, but window cutoff 2026-12-21T13:39:10Z (9.1 h lag) |
| Rental plannings | 14,925 | 14,926 rows in `_Rental_Plannings_Stage` (incl. header) | 14,925 | not re-run | OK, same window |
| Legacy import stages | — | 19,502 lines · 5,511 plannings | — | — | Legacy; still read by the monitor (F-32) |
| Office reports | — | — | last run 2026-11-23 22:01 NPT | — | STOPPED (F-33) |
| Data_Health | — | — | 19 Dec 13:42 | — | STALE |

Lines include order, cart and document lines (F-31); an equipment sum must use order lines only.

## Money (read-only, NPR, whole paisa)

| Measure | Value | State |
|---|---:|---|
| Booqable outstanding, accepted orders, netted | Rs 3,121,814.89 | Matches Finance_Check |
| Owed only (credits not netted) | Rs 3,123,331.79 | Computed per run (O-91) |
| Client credits on three overpaid stopped orders | Rs 1,516.90 | UNVERIFIED |
| Held on seven cancelled, paid orders | Rs 96,345.00 | UNVERIFIED (O-90) |
| Unexplained gaps #1674 + #1476 | Rs 36,200.00 | UNVERIFIED (likely unpaid deposits, O-89) |
| Cancelled #713 due shown | Rs 12,147.50 | UNVERIFIED (O-90) |
| VAT, TDS, dated receipts, refunds | — | BLOCKED (not in the bridge) |

## Every unresolved discrepancy

1. #1674 and #1476 gaps — need the deposit fields (F-34).
2. Seven cancelled, paid orders and #713 — need payment and refund records, then your settlement decision per order (O-90 table).
3. Three overpaid stopped orders — refund, write-off or credit, your call.
4. Office reports stopped on 23 Nov — need the office script's Triggers and Executions.
5. Monitor false block / false OK — needs the script (F-32).
6. Line window lag 9.1 h shown as OK (F-27).
7. Five active or paid orders with no client ID — a person attaches the right client in Booqable.
8. VAT and TDS — documents fetch and the TDS source (O-95).
9. Duplicate-ID and FK checks on the 22 Dec publish were not re-run (F-10, F-11).

## Before a live rollout, Babin's yes or hands are needed for

| Item | What is needed |
|---|---|
| Apps Script source | Copy of the bridge and office scripts, plus Triggers and Executions (read-only) |
| 0335 on staging | Your yes to follow `BRIDGE_2026-12-22_STAGING_0329.md`; live is a later, separate yes |
| O-97 | Freshness limit per dataset |
| TDS | Which accounting system or file holds TDS |
| standalone.html | Set to Restricted (steps in `BRIDGE_2026-12-22_PRIVACY.md`) |
| Booqable data | Deposit and payment fields for the bridge, or read access for this audit |
| O-90 | A settlement decision for each cancelled order |

No merge, deployment, migration, sharing change, trigger change or live financial change was made.
