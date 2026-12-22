# BR-03 — Order-level discrepancy register — 22 December 2026

**Evidence.** Bridge workbook `Orders` tab, read read-only with the Google Sheets connector at **22 Dec 2026 ~05:10 NPT**. `Sync_Status` showed the Orders sync OK at **04:43:51 NPT**, 1,689 orders, "2 financial balance exceptions". Values were the same as the Phase 1 read at 03:47 NPT.

**Units.** Every amount is **NPR, whole paisa** (1 rupee = 100 paisa), parsed by `toPaisa()` in `scripts/booqable-sheet-bridge/bridge-invariants.mjs`, which refuses a value with more than 2 decimals rather than rounding it. The register itself is built by `discrepancyRegister()` in the same file and tested on synthetic shapes with the same amounts in `bridge-phase2.test.mjs`.

**Rules used.**
- One row per order. **Nothing is netted across orders or clients.** Receivables and credits are summed in separate columns; a credit never reduces another order's receivable.
- *Gross receivable* = a positive due on a non-cancelled order. *Client credit* = a negative due on a non-cancelled order (paid above total).
- *Held on cancelled* = money paid on a cancelled order. Booqable writes **due = −paid on a cancelled order even when total > paid** (#968, #1293, #1557), so the cancelled due ignores the total. Whether that money was refunded, kept as a cancellation charge or kept as a credit is **not in the bridge**: O-90.
- *Deposit*, *refund* and *cancellation charge* columns are **unknown (—)**, not zero. The `Orders` tab carries total, paid and due only. Old Booqable totals included a held deposit (#108 in the Phase 1 read: 35,250 deposit + 55,500 rental = 90,750), so a deposit is the likely but **unproven** cause of the #1674 and #1476 gaps.
- Nothing here was corrected. No payment, refund, credit or ledger row was written anywhere.

## Register

| Order | Status | Total (paisa) | Paid (paisa) | Due (paisa) | Gross receivable | Client credit | Held on cancelled | Gap: due − (total − paid) | Deposit | Refund | Cancel charge | Category | Status |
|---|---|---:|---:|---:|---:|---:|---:|---:|---|---|---|---|---|
| #1674 | reserved | 1,152,600 | 0 | 2,272,600 | 2,272,600 | 0 | 0 | **+1,120,000** | — | — | — | DUE_NOT_TOTAL_MINUS_PAID | UNVERIFIED (O-89) |
| #1476 | draft | 1,502,900 | 0 | 4,002,900 | 4,002,900 | 0 | 0 | **+2,500,000** | — | — | — | DUE_NOT_TOTAL_MINUS_PAID | UNVERIFIED (O-89) |
| #713 | canceled | 1,214,750 | 0 | 1,214,750 | 0 | 0 | 0 | n/a | — | — | — | CANCELED_WITH_DUE | UNVERIFIED (O-90) |
| #44 | canceled | 7,000,000 | 7,000,000 | −7,000,000 | 0 | 0 | 7,000,000 | n/a | — | — | — | CANCELED_BUT_PAID | UNVERIFIED (O-90) |
| #154 | canceled | 1,200,000 | 1,200,000 | −1,200,000 | 0 | 0 | 1,200,000 | n/a | — | — | — | CANCELED_BUT_PAID | UNVERIFIED (O-90) |
| #968 | canceled | 850,000 | 100,000 | −100,000 | 0 | 0 | 100,000 | n/a | — | — | — | CANCELED_BUT_PAID | UNVERIFIED (O-90) |
| #1293 | canceled | 850,000 | 500,000 | −500,000 | 0 | 0 | 500,000 | n/a | — | — | — | CANCELED_BUT_PAID | UNVERIFIED (O-90) |
| #1338 | canceled | 508,500 | 508,500 | −508,500 | 0 | 0 | 508,500 | n/a | — | — | — | CANCELED_BUT_PAID | UNVERIFIED (O-90) |
| #1557 | canceled | 150,000 | 100,000 | −100,000 | 0 | 0 | 100,000 | n/a | — | — | — | CANCELED_BUT_PAID | UNVERIFIED (O-90) |
| #1624 | canceled | 226,000 | 226,000 | −226,000 | 0 | 0 | 226,000 | n/a | — | — | — | CANCELED_BUT_PAID | UNVERIFIED (O-90) |
| #192 | stopped | 5,748,310 | 5,750,000 | −1,690 | 0 | 1,690 | 0 | 0 | — | — | — | OVERPAID | UNVERIFIED (netting: O-91) |
| #616 | stopped | 100,000 | 200,000 | −100,000 | 0 | 100,000 | 0 | 0 | — | — | — | OVERPAID | UNVERIFIED (netting: O-91) |
| #1636 | stopped | 1,850,000 | 1,900,000 | −50,000 | 0 | 50,000 | 0 | 0 | — | — | — | OVERPAID | UNVERIFIED (netting: O-91) |

## Sums over these 13 orders (kept separate, never netted)

| Measure | Paisa | Rupees |
|---|---:|---:|
| Gross receivable on the two gap orders | 6,275,500 | 62,755.00 |
| of which unexplained gap | 3,620,000 | 36,200.00 |
| Client credit on the three overpaid stopped orders | 151,690 | 1,516.90 |
| Held on the seven cancelled, paid orders | 9,634,500 | 96,345.00 |
| Cancelled #713 due shown, not counted as receivable | 1,214,750 | 12,147.50 |

The Booqable outstanding of **Rs 3,121,814.89** (accepted orders, netted) equals owed-only **Rs 3,123,331.79** minus the Rs 1,516.90 of credits above. The netted total matching Booqable does not prove the per-order balances; this register is that proof, as far as the bridge data goes.

## Per order, what is and is not known

- **#1674** (reserved, 22–23 Dec): the gap of Rs 11,200 is **UNVERIFIED**. Rs 11,200 is close to the shape of a held deposit, but no deposit field is in the bridge. Missing evidence: the Booqable order's deposit/collateral, adjustment and payment lines. **BLOCKED** on Booqable read access (no connector; the API token is N-8).
- **#1476** (draft, no dates): gap Rs 25,000, same evidence missing. A draft counts in `Sync_Status` exceptions but not in accepted outstanding.
- **#713** (cancelled, never paid): due equals the full total. Either a cancellation charge Booqable keeps open, or a stale due. **UNVERIFIED**, O-90.
- **Seven cancelled, paid orders**: Rs 96,345 held. Refunded, kept as charge, or kept as credit is **UNVERIFIED**, O-90. Three of them (#968, #1293, #1557) were paid less than the total, so "due = −paid" means Booqable treats the whole paid amount as owed back, not total − paid.
- **Three overpaid stopped orders**: credits of Rs 16.90, Rs 1,000 and Rs 500. Whether they are a rounding write-off (#192), a held deposit, or a real credit to return is **UNVERIFIED**; whether the outstanding total nets them is O-91. They are not offset against any other order.

## Not covered and why

- **Deposits, refunds, cancellation charges, VAT/TDS lines, dated receipts**: not in the bridge `Orders` tab. **BLOCKED** until Booqable order lines (or a read-only export of them) are available.
- **All 1,689 orders**: the full scan in Phase 1 (`orderExceptions()`) found these 13 as the only money findings; it was not re-run row by row in Phase 2 because the Orders sync and the two exception counts were unchanged.

---

## Owner answers applied (22 Dec 2026, R-1222.5)

### O-89 — held deposits on #1674 and #1476 (approved: investigate, add deposit field support, change no balance)

**What Booqable has.** Booqable's order record carries `deposit_in_cents`, `deposit_paid_in_cents`, `deposit_held_in_cents`, `deposit_to_refund_in_cents`, `deposit_refunded_in_cents`, `deposit_type` and `deposit_value`, beside `grand_total_with_tax_in_cents`, `paid_in_cents` and `to_be_paid_in_cents` (Booqable's public order field list, read 22 Dec). The bridge `Orders` tab carries none of the deposit fields, and `API_Field_Map` has no `orders` entry at all.

**Deposit support added locally.** `discrepancyRegister()` now reads `deposit` and `depositPaid` when a row has them. When the unpaid deposit (deposit − deposit paid) exactly fills the gap, the row moves that amount out of the gross receivable into `deposit_unpaid_paisa` and is marked `DUE_INCLUDES_UNPAID_DEPOSIT / MATCHES_DEPOSIT_FIELD`. A deposit is a liability, never rental revenue, so it is never added to the receivable. When the fields are absent, or do not match the gap exactly, the gap stays and the row stays `UNVERIFIED`. Nothing is inferred. Tests: `bridge-phase2.test.mjs`, "O-89 deposit fills the gap" and "O-89 no deposit fields or a mismatched deposit".

**Bridge change to make (not deployed).** In the Apps Script orders fetch, add five `Orders` columns after `Due`: `Deposit`, `Deposit paid`, `Deposit held`, `Deposit to refund`, `Deposit refunded`, each the matching `*_in_cents` field divided by 100 (NPR, two decimals, never rounded further). Feed `Deposit` and `Deposit paid` to the register. Add the five names to `API_Field_Map` under a new `orders` entry. This is a read-only addition; no balance changes.

**Status.** #1674 (gap Rs 11,200) and #1476 (gap Rs 25,000): **UNVERIFIED**, likely an unpaid deposit counted in Due. They become verified on the first sync that carries the deposit fields, or from a redacted Booqable export of the two orders. No balance was changed.

### O-90 — seven cancelled, paid orders and #713 (approved: investigation only)

**Transaction evidence: BLOCKED.** The bridge holds one cumulative `Paid` per order and no payment, refund or credit rows (no such tab in the workbook, and no Booqable read access from here). So the table below gives the order-level facts only. Each settlement is a **recommendation for Babin**; nothing was refunded, transferred, waived or recognised.

**How the recommendation is formed.** The cancellation policy you approved on 2 Nov 2026 (Option A, `RULINGS-2026-11-02-OWNER.md`) is used only as a guide: free more than 48 hours before start; within the final 24 hours, one rental day's charge for a 1–2 day booking. Two caveats on every row:
- The bridge has no cancellation time. `Updated` is the last edit, used as an **upper bound** only.
- Whether Option A applies to orders cancelled before 2 Nov, and to orders managed in Booqable rather than the OS, is your call. It is listed as a sub-question of O-90.

| Order | Booked dates (UTC) | Rental days | Total / paid / Booqable due | Last edit vs start | Option A guide | Recommended settlement (not done) |
|---|---|---:|---|---|---|---|
| **#44** | 25 Feb → 2 Mar | 5 | 70,000 / 70,000 / −70,000 | edited 29 Mar, after the start: cancel time unknown | before the policy existed | Check the bank and cash records for a refund paid outside Booqable. If one exists, record it in Booqable as a refund. If none, treat Rs 70,000 as money owed to the client until you decide refund or credit. Largest item; do first. |
| #154 | 25 Mar → 26 Mar | 1 | 12,000 / 12,000 / −12,000 | ≤ 18.5 h before start | before the policy; would be final 24 h → one day's charge | Your call: keep as a cancellation charge (one day ≈ the whole booking) or refund. |
| #713 | 25 Jul → 26 Jul | 1 | 12,147.50 / 0 / 12,147.50 | ≤ 22.3 h before start | before the policy; would be final 24 h | Do not chase. Booqable shows the full total still due on a cancelled, unpaid order. Recommend you confirm it as not owed, then close it in Booqable, so it stops showing a due. |
| #968 | 25 Nov → 27 Nov | 2 | 8,500 / 1,000 / −1,000 | ≥ 15 days before start | free (more than 48 h) | Refund or credit Rs 1,000. |
| #1293 | 7 Dec 12:00 → 8 Dec 06:00 | 1 | 8,500 / 5,000 / −5,000 | ≤ 4.6 h before start | final 24 h → one day's charge | Keep Rs 5,000 if one day's pre-VAT charge plus VAT is at least that. The day rate is not in the bridge; check the order before deciding. |
| #1338 | 14 Dec → 15 Dec | 1 | 5,085 / 5,085 / −5,085 | ≤ 16 h before start | final 24 h → one day's charge | Keep Rs 5,085 as the cancellation charge (5,085 is 4,500 plus 13% VAT, consistent with one day; confirm the rate). |
| #1557 | 12 Dec → 13 Dec | 1 | 1,500 / 1,000 / −1,000 | ≤ 2.3 h before start | final 24 h → one day's charge | Keep Rs 1,000. Whether to ask for the remaining Rs 500 is your call. |
| #1624 | 13 Dec → 14 Dec | 1 | 2,260 / 2,260 / −2,260 | ≤ 3.5 h before start | final 24 h → one day's charge | Keep Rs 2,260 (2,000 plus 13% VAT, one day). |

**Pattern found.** Booqable writes due = −paid on every cancelled order that has a payment, whatever the total, and due = total on the one cancelled order with no payment (#713). Either way, the cancelled due does not show what is owed. Each row needs your decision before it is settled in Booqable. Under R-24.8, a kept cancellation charge is a taxable service at 13% VAT, so a VAT invoice question follows each "keep".

### O-91 — gross receivables separate from client credits (approved)

`discrepancyRegister()` and `netOutstanding()` compute gross receivable, client credit, held-on-cancelled and unpaid deposit separately on every run from the current `Orders` rows. No amount in this document is hardcoded into the code. The sums table above is a dated read (22 Dec, ~05:10 NPT).

### O-92 — refunds as separate entries (approved)

Already the rule: lifecycle L159 and the T9 reconcile SQL show each refund as its own negative line (RC-2). The bridge has no refund rows to separate; that arrives with the payment data in O-90.
