# Booqable bridge root causes — 22 December 2026

Proof for each defect this audit reproduced, what the source of truth says, how far the defect reaches, and the accounting caveats. Register IDs match `BRIDGE_2026-12-22_AUDIT_REGISTER.md`. All reproductions use synthetic data on local PGlite or in-memory fixtures.

## RC-1 (F-07) — Booqable hold sync loses lines — FIXED_LOCALLY

**Where.** `public.sync_external_holds(jsonb)`, last defined in `supabase/migrations/0311_*`. It upserts on `(booqable_order_id, product_id, coalesce(asset_id, nil))` where the hold is live.

**Reproduction (before the fix).** One batch with two lines of the same bulk product in one order (qty 2 and qty 1), plus one row with `end_date = start_date`:

```
{"n":2,"held":2,"free":1,"emptyN":1,"emptyRow":[{"e":true,"status":"active"}],"missingN":0}
```

Two lines in, one live hold of qty 2 out: the second line overwrote the first, so one unit read as free while Booqable has all three out. The empty-period row was stored as an active hold.

**Root cause.** The batch is applied row by row against a unique key that cannot hold two rows for one order and product. Nothing checked that the key was unique inside the batch, that required fields were present, or that the period was positive.

**Fix (O-93, ruled 22 Dec).** Migration `0329_external_hold_sync_sums_bulk_lines.sql` adds `external_holds.booqable_line_ids text[]` and rewrites the function:
- rows of one batch with one sync key are **summed into one hold** that keeps each Booqable line ID (qty 1 + qty 2 holds 3);
- to prevent double counting, such a group is refused when a row has no line ID or a line ID repeats, and when the rows' periods or statuses differ (one hold has one period);
- a missing order ID, order number, product or date, or an end at or before the start, is refused with the row index.

Every refusal is SQLSTATE 22023 and comes before any write, so a refused batch writes nothing. A single row needs no line ID, so 0311 callers keep working. A re-sync of the same lines replaces the hold and does not double it.

**Proof.** Lifecycle Step L155: green with the rewritten 0329 (131/131, run alone on 22 Dec); with 0329 moved aside, L155 fails (130/131, first version). The full same-run result is in the readiness report.

**Scope.** Any Booqable order with two lines of one bulk product. The sync caller must send each line's Booqable line ID (O-93). Serialised items are keyed by unit, hold qty 1, and a unit twice in one order is refused.

**Caveat.** The caller that builds this batch is not in `main` (the old API sync was removed). Whoever writes the next caller must send `booqable_line_id` on every row.

## RC-2 (F-08) — Nightly reconcile counts refunds as payments — FIXED_LOCALLY

**Where.** `docs/verification/T9_NIGHTLY_RECONCILE.sql`, the Payment branch, which selected every `status = 'Received'` payment.

**Reproduction.** One open invoice, an Advance Payment of 700 and a Refund of 250 on the same day: Payment TOTAL 950. The app's `paymentsInPeriod` (`src/lib/queries/finance.ts`) counts only `Advance Payment` (FI-03: a refund is not a receipt) and shows 700.

**Root cause.** The SQL filtered on status only. A Refund is stored as its own positive `Received` row with `payment_type = 'Refund'`.

**Fix.** The Payment branch keeps `payment_type = 'Advance Payment'`; a new Refund branch shows each refund as its own negative line, and Refund is in the TOTAL list.

**Proof.** Lifecycle Step L156: green on this branch; against `main`'s SQL it fails "Payment total is money taken only — expected 700, got 950".

**Scope.** Every nightly reconcile run during the T9 cutover trial. No stored figure is affected; this is a report.

**Caveat.** Security Deposit rows were already excluded and stay excluded (Law: deposits are liabilities).

## RC-3 (F-09) — Backup reconcile report always said VERIFIED — FIXED_LOCALLY

**Where.** `scripts/reconcile-booqable-backup.mjs`.

**Reproduction.** Three new tests in `scripts/reconcile-booqable-backup.test.mjs` with synthetic orders: one order differing → the report still said VERIFIED; counts printed as fixed 4 / 7 / 64 / 78 whatever the data; an unreadable Booqable price ("n/a") produced NaN. Against `main`: tests 3, 4 and 5 fail.

**Root cause.** The verdict and the exception counts were typed text, not computed.

**Fix.** Verdict from the run ("VERIFIED. All N orders match" or "NOT VERIFIED. X of N orders differ"); counts from the exception list; an unreadable price is its own exception; rate wording says which side is higher.

**Proof.** 5/5 tests green on this branch.

## RC-4 (F-01, F-02) — Due above total minus paid on #1674 and #1476 — UNVERIFIED

**Source-of-truth comparison.** Bridge `Orders` (Booqable data copied by the bridge), read 03:47 NPT:

| Order | Status | Total (Rs) | Paid (Rs) | Due (Rs) | Total − paid | Delta |
|---|---|---|---|---|---|---|
| #1674 | reserved | 11,526.00 | 0.00 | 22,726.00 | 11,526.00 | **+11,200.00** (1,120,000 paisa) |
| #1476 | draft | 15,029.00 | 0.00 | 40,029.00 | 15,029.00 | **+25,000.00** (2,500,000 paisa) |

Currency NPR; amounts in rupees with 2 decimals; paisa = rupees × 100.

**What is known.** The repository's own backup reconcile records that Booqable order totals have, on past orders, included held security deposits (order #108: Rs 35,250 deposit + Rs 55,500 rental = Rs 90,750; #55: Rs 500 + Rs 1,000 = Rs 1,500). That makes a deposit in Booqable's due a **likely** explanation for both deltas.

**What is not known.** The Booqable order's deposit, collateral, adjustment and payment-allocation fields. The bridge does not copy them, and there is no Booqable API access here. The waterfall therefore stops at: total 11,526 − paid 0 = 11,526; Booqable due 22,726; **unexplained +11,200**.

**Rule kept.** No due was recomputed or reset. The exception scanner reports the delta as `DUE_NOT_TOTAL_MINUS_PAID` with status UNVERIFIED, never as an error to correct.

## RC-5 (F-10 to F-13, F-16) — Stale lines and plannings, and a false OK — UNVERIFIED in the bridge, rules proven locally

**Evidence.** Plannings refresh pauses on its time budget mid-window (03:43:12); stage tab partly filled (9,876 of 14,871); a staging tab repeats IDs (20,000 rows, 13,809 unique); the Dashboard still says OK.

**Root cause.** Not provable without the Apps Script source. The pattern fits: (a) a time-budget stop with no resumable checkpoint inside the window, (b) a pagination stop condition that re-reads pages or caps at 20,000, and (c) an overall status computed from Orders alone.

**Rules written and tested** (`scripts/booqable-sheet-bridge/bridge-invariants.mjs`, reference code, not deployed):
- `mergePage` keys by ID, newer `updated_at` wins, archived rows kept → replaying a page is idempotent.
- `nextCheckpoint` advances only when the window completed with zero errors.
- `publishEligibility` refuses a stage that lacks its header, has blank or duplicate IDs, has fewer unique IDs than the source count, has an incomplete window, or has a line or planning pointing at a missing order or product.
- `equipmentState` returns UNAVAILABLE or STALE before it ever returns NO_EQUIPMENT.
- `overallSyncState` is OK only when every source is fresh and complete.

## RC-6 (F-14) — Office reports stuck on 23 Nov — BLOCKED

The office report workbook's report tabs all show BS 2083 Mangsir 7 and a last Orders sync of 2026-11-23 21:57:47. The bridge Orders tab is current. The report job's code, trigger and failure history are in Apps Script, which is not reachable. The app already has tested Kathmandu calendar-day and 06:00 rental-day bounds (`src/lib/operationalDay.ts`, `src/lib/queries/dayBounds.ts`, tests in `src/lib/__tests__/operationalDay.test.ts` and `rentalDays.test.ts`) for the bridge maintainer to match.

**Report semantics the fix must keep apart:** (a) bookings accepted today (by created time, Kathmandu calendar day); (b) dispatches and returns today (actual custody events, 06:00 rental day); (c) dated receipts net of refunds today. Booking value is not recognised rental revenue, and lifetime paid on an order is not today's collections.

## Accounting caveats

- Booqable stays the authority until the approved cutover. Nothing here changes a Booqable or workbook figure.
- Deposits: the app treats them as liabilities. Whether Booqable's due includes a deposit is O-89.
- VAT/TDS: not verified; no 13% was added to any amount (O-95).
- Outstanding: the netted figure hides overpayments; both figures are reported (O-91).
