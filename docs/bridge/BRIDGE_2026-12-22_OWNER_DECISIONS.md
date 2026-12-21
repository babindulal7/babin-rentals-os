# Booqable bridge — owner decisions O-89 to O-96 (BR-01)

Prepared 22 Dec 2026 for Babin. **None of these is approved.** Each row keeps its ⭐ default (nothing changes) until Babin answers. The question text is copied exactly from `docs/OPEN_DECISIONS.md` §28; evidence comes from the read-only workbook read of 22 Dec 2026 03:45–03:50 NPT (`BRIDGE_2026-12-22_RECONCILIATION_RESULTS.md`). No client names or phone numbers appear here.

Answer by number and letter, for example "O-89 b, O-91 a".

---

## O-89 (BQB-1) — due above total minus paid

**Exact question:** Orders #1674 and #1476 show a due above total minus paid (+Rs 11,200 and +Rs 25,000). Does Booqable's due include a held security deposit or another charge that is not in the order total? Needs the source order's deposit and adjustment fields.

**Evidence:** #1674 reserved, total 11,526, paid 0, due 22,726 (+11,200). #1476 draft, total 15,029, paid 0, due 40,029 (+25,000). These two are the "2 financial balance exceptions" in Sync_Status. In older Booqable exports a held deposit was added to the order total (#108: 35,250 deposit + 55,500 rental = 90,750), so a deposit is the likely cause, but the bridge does not carry the deposit field, so it is **UNVERIFIED**.

**Options:**
- a. Read the two orders' deposit and adjustment fields in Booqable yourself and tell me the amounts. I record them as evidence; nothing changes.
- b. Give the bridge read-only access to the Booqable deposit field so every order's due can be split into rental and deposit (needs BR-04 access).
- c. Leave as an open exception until cutover.

**Recommended:** a now, then b. Two orders are quick to read by hand; b stops the same question coming back.

**Consequence:** until answered, both orders stay flagged and the outstanding total still includes their full Booqable due. If the gap is a deposit, the OS must hold it as a liability, not as money owed for rental (Law: deposits never touch Rental Total or Outstanding).

---

## O-90 (BQB-2) — cancelled orders holding money

**Exact question:** Seven cancelled orders hold payments (Rs 96,345 in all), and one cancelled order (#713) still shows its full total as due. Is a refund owed, was it made outside Booqable, or is the money kept as a fee?

**Evidence:** cancelled with paid > 0: #44 Rs 70,000; #154 Rs 12,000; #968 Rs 1,000; #1293 Rs 5,000; #1338 Rs 5,085; #1557 Rs 1,000; #1624 Rs 2,260. Each shows due = minus paid (Booqable treats it as money owed back). #713 cancelled, due Rs 12,147.50 = its full total.

**Options (per order):**
- a. Refund owed to the client — stays a client credit until paid back.
- b. Refunded outside Booqable — needs the refund record entered by you in Booqable.
- c. Kept as a cancellation charge — needs a cancellation charge line in Booqable so it reads as income, not credit.
- d. Moved to another booking of the same client — needs the transfer recorded in Booqable.

**Recommended:** go through the seven with your records; #44 (Rs 70,000) first. For #713, confirm it is not owed (a cancelled order should not carry a due) and clear it in Booqable.

**Consequence:** until answered these Rs 96,345 are shown as client credits, never as revenue, and #713's Rs 12,147.50 stays inside "outstanding" though nothing may be collectable.

---

## O-91 (BQB-3) — netting overpaid orders

**Exact question:** Should the outstanding total net overpaid orders against money owed? Today three overpaid orders (Rs 1,516.90) lower the total.

**Evidence:** completed (stopped) orders #192 −Rs 16.90, #616 −Rs 1,000, #1636 −Rs 500. Booqable's outstanding Rs 3,121,814.89 is the netted figure; owed-only is Rs 3,123,331.79.

**Options:**
- a. Report owed-only as outstanding, and list overpayments separately as client credits. One client's credit never lowers another client's debt.
- b. Keep Booqable's netted figure.
- c. Net only within the same client.

**Recommended:** a. It matches the rule in your Phase 2 brief ("never silently offset one customer's debt with another customer's credit").

**Consequence:** with a, the headline outstanding rises by Rs 1,516.90 and a separate "client credits" figure appears. With b, the office report keeps matching Booqable exactly.

---

## O-92 (BQB-4) — refunds in the nightly reconcile

**Exact question:** The nightly reconcile now shows a refund as its own negative line and keeps it out of the Payment total, as the app does (FI-03). Confirm.

**Evidence:** before the fix, an Advance Rs 700 and a Refund Rs 250 showed Payment Rs 950 (lifecycle Step L156 on main: "expected 700, got 950").

**Options:** a. Confirm as built. b. Show Payment as net of refunds (Rs 450) on one line.

**Recommended:** a. It matches the app's existing rule that a refund is not a receipt.

**Consequence:** none on live data; only the verification SQL's output changes.

---

## O-93 (BQB-5) — two lines of one bulk product

**Exact question (as first asked):** When a Booqable order has two lines of one bulk product, the hold sync refuses the batch unless the caller sends one summed line. Confirm the caller sums them.

**Evidence:** before 0329, two lines (qty 2 and qty 1) of one product stored qty 1 — the second overwrote the first (repro in Step L155: held 2, free 1).

**Answered 22 Dec (Babin):** "Approved. Aggregate quantities for matching bulk items while preserving original order-line identities, rental periods and audit history. Prevent double counting." (R-1222.5)

**What was built:** 0329 now sums matching lines into one hold and keeps each Booqable line ID in `external_holds.booqable_line_ids`. Double counting is prevented by refusing a group without distinct line IDs; rental periods are preserved by refusing to merge lines with different periods; audit history is the existing 0311 supersede trail, unchanged. Tested locally (L155). Nothing is applied until you approve staging (BR-07).

---

## O-94 (BQB-6) — client tab readable by link

**Exact question:** The bridge workbook notes a client tab that anyone with the link can read. Should that link be closed? This is the owner's action in Google Sheets.

**Evidence:** CRM_Data_Quality lists `bridge_customers_secure_public_link`. The sharing settings themselves are checked under BR-06.

**Options:** a. Close link sharing; share with named people only. b. Keep the link but move client contact columns to a separate restricted file. c. Keep as is.

**Recommended:** a. Client phone numbers and emails should not be readable by anyone who has a link.

**Consequence:** anyone who opens the workbook by link (staff phones, a bookmark) will need to be added by name.

---

## O-95 (BQB-7) — VAT, TDS and invoice tax

**Exact question:** VAT, TDS and invoice tax stay unverified until Booqable invoice and tax lines are in the bridge. Should the bridge fetch them?

**Evidence:** Report_VAT_Audit says invoice tax integration and dated payments are unavailable.

**Options:** a. Yes, add Booqable invoices and tax lines to the bridge (needs BR-04 access). b. No, take VAT and TDS from the accountant's records instead. c. Leave unverified until the OS takes over invoicing.

**Recommended:** a if the bridge runs past January; otherwise c.

**Consequence:** until then every VAT or TDS figure in the office reports is marked not verified, and nothing adds 13% to a tax-inclusive amount.

---

## O-96 (BQB-8) — report labels

**Exact question:** Report labels: the dashboard tile "paid on this week's orders" is lifetime paid on orders created this week, not collections; the missing-client counts (97 and 102) use different filters. Rename the tiles to say so?

**Evidence:** 102 = 97 cancelled zero-value + 2 drafts (#1492, #1579) + 3 new orders; the Monitor shows 97 and lists the 5 separately. Reconciled.

**Options:** a. Rename both tiles to say what they count. b. Change the tiles to count dated receipts (needs payment dates, BR-04). c. Leave as is.

**Recommended:** a now, b once payment dates are available.

**Consequence:** a is a label edit in the live workbook, which is yours to make or approve.

## O-97 (BQB-9) — freshness limits (added in Phase 2, BR-05)

- **Question:** how old may each bridge dataset be before its status turns STALE?
- **Evidence:** 22 Dec ~05:10 NPT, `Data_Health` was 2½ days old and the daily office report 4 weeks old while the Dashboard said OK. The prepared rule (`datasetFreshness()`) needs one number per dataset.
- **Options:** (a) one limit for all, e.g. 6 hours; (b) per dataset: Orders 1 h, line items and plannings 6 h, Data_Health 6 h, daily office report 26 h; (c) no age limit, status by run only (today's behaviour).
- **Recommended:** (b), because the daily report runs once a day and a sync runs every few hours. **Not approved; the numbers are examples only.**
- **Consequence:** with (a) or (b), the Dashboard will show NOT HEALTHY until the office report refresh is fixed.
