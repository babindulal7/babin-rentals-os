# Booqable bridge reconciliation results — 22 December 2026

Live figures were read read-only from the bridge and office workbooks on **2026-12-22 03:45–03:50 NPT**. The 21 Dec figures are kept as dated history. No figure below was written anywhere live. Order numbers only; no client details.

## 1. Lines and plannings: counts and integrity

| Measure | Rental line items | Rental plannings |
|---|---|---|
| Source count (Booqable) | not readable (B-2) | not readable (B-2) |
| Stage target the bridge reports | 47,298 | 14,871 (21 Dec: 14,925) |
| Fetched in latest attempt | 21 Dec: 29,472 of 47,298 | 21 Dec: 0 of 14,925; 22 Dec 03:43: paused on time budget at window 2026-06-16T23:12:28Z |
| Staged rows now | 47,298 (`_Rental_Lines_Stage`, no header row) | 9,876 filled of 14,871 (`_Rental_Plannings_Stage`, partial) |
| Published rows | 47,065 | 14,861 |
| Unique IDs in published | 47,065 (0 duplicates) | 14,861 (0 duplicates) |
| Rows with blank Order ID | 31,557: documents 31,348 (charge 30,750, section 450, proration 147, deposit charge 1) and carts 209 — expected, not order lines | 11 |
| Order references that miss an order | 0 of 15,508 order-owned lines | 0 |
| Orders with no order-owned line | 14 | — |
| State | **STALE** (last success 2026-12-21 06:28:40) | **STALE** |
| Publish eligible under the new rules | No (stage has no header; window incomplete) | No (window incomplete; staged < source) |

Other staging tabs, for scale: `_Rental_Lines_Live_Backup` 47,021; `_Rental_Plannings_Live_Backup` 14,851; `_Lines_Import_Stage` 19,502 and `_Plannings_Import_Stage` 5,511 (13 Oct); `BSSV4_RAW_LINES` 7,500; `BSSV2_STG_LINES` 20,000 rows with only **13,809 unique IDs** (3,664 IDs repeated; one ID 8 times); `BSSV2_STG_PLANNINGS` empty.

## 2. Money invariants across 1,689 orders

Orders by status: stopped 1,208 · cancelled 431 · draft 28 · reserved 14 · started 4 · new 4 (source "Booqable (draft)", no order number).

| Check | Result |
|---|---|
| Currency other than NPR | 0 |
| Amount with more than 2 decimals or unreadable | 0 |
| Duplicate order ID | 0 |
| Due ≠ total − paid, non-cancelled | **2**: #1674 (+11,200.00), #1476 (+25,000.00) |
| Due ≠ total − paid, cancelled | 377, all following Booqable's rule due = −paid on a cancelled order (paid 0 on 370 of them) |
| Cancelled with money paid | 7 orders, Rs 96,345 |
| Cancelled with a positive due | 1 (#713, Rs 12,147.50) |
| Overpaid (negative due), stopped | 3: #192 −16.90, #616 −1,000.00, #1636 −500.00 |
| Stopped with a positive due | 114 orders, Rs 2,502,260.79 |
| Draft or new with a positive due | 31 orders, Rs 1,237,999.50 (excluded from outstanding, as Booqable does) |

**Outstanding.**

| Figure | Rs |
|---|---|
| Reserved | 594,226.00 |
| Started | 26,845.00 |
| Stopped (netted, includes the three negatives) | 2,500,743.89 |
| **Netted outstanding** | **3,121,814.89** — equals Booqable and `Finance_Check` (PASS) |
| Owed-only outstanding (negatives left out) | 3,123,331.79 |
| Offset hidden by netting | 1,516.90 |

21 Dec history: aggregate outstanding Rs 3,121,814.89 matched; #1674 delta +11,200 was the one exception named; the second was not named.

## 3. Client joins

| Source | Count | Filter |
|---|---|---|
| Bridge Dashboard "missing customer IDs" | 102 | every order with a blank client ID |
| — of which cancelled, paid 0, due 0 | 97 | |
| — of which draft (#1492 due 20,800; #1579 due 6,000) | 2 | |
| — of which new | 3 | |
| Office `Monitor_Dashboard` "order missing customer" | 97 | cancelled / zero balance only |
| Office `Monitor_Dashboard` "active order missing customer" | 5 | draft + new |
| Office `CRM_Data_Quality` | 100 | 18 Dec snapshot of 1,657 orders (stale) |

**102 = 97 + 5.** Same snapshot, different filters. Reconciled. No client link was invented.

## 4. Report semantics

| Report | State at 03:50 NPT |
|---|---|
| Office `Report_Daily_BS`, weekly, monthly, overview | Stuck on BS 2083 Mangsir 7 (2026-11-23 06:00 → 11-24 06:00 NPT); last Orders sync shown 2026-11-23 21:57:47 |
| Office `Report_VAT_Audit` | "Tax records: NOT INTEGRATED"; "Not verified" |
| Bridge Dashboard "PAID ON THIS WEEK'S ORDERS" | Lifetime paid on orders created this week, not this week's receipts |
| Dated receipts net of refunds | Not available in the bridge (no dated payment rows) — UNVERIFIED |
| VAT / TDS | UNVERIFIED (no invoice tax lines) |

## 5. Test output (this branch, 2026-12-22 NPT)

**Full local gates, `npm run gates`: 18 of 18 PASS, exit 0.**

```
  PASS  Typecheck  81.4s
  PASS  Lint source  32.9s
  PASS  Local API verification safety guards  0.6s
  PASS  Unit tests and coverage, one pass (offline mock backend)  496.1s
  PASS  Migrations build from scratch  7.6s
  PASS  Migration planner fail-closed and regression selftests  0.6s
  PASS  Booking and invoice financial integrity  7.5s
  PASS  Authenticated security and branch-Reset regressions  71.6s
  PASS  Lifecycle  12.2s
  PASS  Record sections, equipment lifecycle and membership RPC contracts  7.2s
  PASS  Verified partial serial and quantity Return reservations  7.5s
  PASS  PROGRESS.md carries Completion and Remaining  0.2s
  PASS  Completion receipt integrity  0.1s
  PASS  Page shell design invariants  0.3s
  PASS  Staff UI contains no developer notes  3.0s
  PASS  Contrast (WCAG AA, light + dark)  0.2s
  PASS  No fixture imports in production code  0.3s
  PASS  Production bundle  21.9s
EXIT 0
```

Unit tests: 871 files, 9,124 tests passed. Lifecycle: 132/132 green, 0 known-red, 0 failed, including:

```
  ok   L155  Booqable hold sync (0329): two lines of one bulk product in one order, an empty period and a row missing its product are refused, nothing is written, and a single summed line still holds
```

The block above is the Phase 1 output on e9d713b. After the O-93 rewrite (22 Dec), L155 asserts that matching lines with distinct line IDs are summed into one hold of qty 3 that keeps both IDs, that a re-sync does not double it, and that lines without IDs, a repeated ID, different periods, an empty period and a missing product are refused with nothing written. Run alone: `node scripts/e2e-lifecycle.mjs --only L155` → 131/131. The full-gate output for the final commit is in `BRIDGE_2026-12-22_READINESS_REPORT.md`.

```
  ok   L156  T9 nightly reconcile SQL: a Refund row is its own negative line, kept out of the Payment total (FI-03, as the app does)
```

check:pglite and check:lifecycle were green in the same run, so migration 0329 is **Verified** on local PGlite (R-35). It is not applied anywhere (N-5).

**Focused tests (not part of the gates):**

```
node --test scripts/booqable-sheet-bridge/bridge-invariants.test.mjs   # tests 13, pass 13, fail 0
node --test scripts/reconcile-booqable-backup.test.mjs                 # tests 5, pass 5, fail 0
```

**Before the fixes (proof the tests catch the defects):**

- L155 with 0329 moved aside: 130/131, L155 FAIL; repro output `{"n":2,"held":2,"free":1,"emptyN":1,"emptyRow":[{"e":true,"status":"active"}],"missingN":0}`.
- L156 against `main`'s SQL: FAIL "Payment total is money taken only — expected 700, got 950".
- Reconcile tests against `main`'s script: tests 3, 4, 5 FAIL; 1, 2 pass.
