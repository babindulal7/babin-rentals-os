# DUET-05 — Financial verification

Agent A, 21 Dec 2026, candidate `claude/duet-a-release-20261221`, disposable PGlite with synthetic data. Gate log of the 18/18 run. Agent B recomputed 120 seeded invoices independently (its file); that is B's evidence, not repeated here.

| Item | Result | Evidence |
|---|---|---|
| Rental pricing and duration | Pass (structural) | OS-03 differential, 19 Dec: TS engine `calculatePricingPipeline` vs database `create_booking` + `create_invoice` on 7 bookings matched to the rupee (plain gear, manual 10%, lone 40%, 7.5% odd rounding, crew with overtime and delivery, 0% VAT, 15%+15% stack refused). Floor bookings of tiered products are now refused (O-88 (b), L156); porting the tier engine is pre-launch work. |
| Item and bundle discounts | Pass | financial-integrity "Membership 20 + Women DoP 5 => NPR 8,475 with VAT", "multiple discount rows produce one correctly totaled invoice", "database refuses a 30% stacked discount" |
| Membership discounts | Pass | lifecycle L132 (Rs 700 member discount kept on the Draft after crew is added, 0316) |
| VAT | Pass | "standalone 30% manual and pinned zero VAT => NPR 7,000", "null legacy VAT retains historical 13%", "zero-VAT quote survives invoice creation", "money-blind direct booking INSERT cannot select zero VAT"; L155 VAT Rs 195 on a Rs 1,500 fee |
| Refundable deposits | Pass | deposits are separate tables and never invoice lines (handover deposit gate D1, T2-03 lifecycle); the cancellation fee path (0329) touches invoice lines only, never deposits or payments |
| Partial payments, outstanding | Pass | "overpayment rejected by booking-only payment ceiling"; lifecycle W15/W16/T3-14 (Draft at Confirm, numbered on full payment) |
| Refunds and credit notes | Pass | lifecycle T7-07 (wallet refund mints a reversal row, Law 4); L149 (credit notes only through `void_invoice`) |
| Late fees | **Information only, as ruled** | late fees reach the invoice only through a deposit application; `late_fee_findings` has no writer. O-66 answered 20 Dec (option c, as built, for the 31 Dec launch; revisit with the VAT accountant before 31 Jan 2027). |
| Damage charges | Pass for the decline path | lifecycle 0303 step (approval or decline changes the finding; a decline sends the charge back); damage at reset opens an unpriced case (T2-15) |
| Cancellation charges | Pass (new) | L155: fee billed as one Services line with 13% VAT, discount 0, Draft stays Draft; zero fee leaves the Draft alone; an issued invoice must be voided first; Warehouse refused. Financial-integrity "operational cancellation preserves financial records" (4 cases). |
| Invoice generation | Pass | L149, T3-14, financial-integrity totals |
| Quotation and pro forma PDFs | Pass (unit level) | pro forma takes no number and stays out of the VAT register (lifecycle T3-27); quotation PDF lines and money summary (#644's code, identical on main) covered by `quotationPdf` and `generatePdf` unit tests in the suite. Not rendered in a browser here. |
| Payment reconciliation | Pass (structural) | T7-07 reconciliation flags; T7-15 payment link amount computed by the server, replay idempotent |
| Duplicate transaction protection | Pass | `client_uuid` idempotency on payments and links (T7-15 replay), counter sales, bulk edits; 0327 payment checks use `cancelled_at` (L153) |
| Historical records | Pass | Law 4/5 backstops: payments immutable, corrections are reversal rows; issued invoice fields server-only (0323) |
| Unknown amounts never shown as zero | Partly | #679 (cockpit figures measured or marked unavailable) is on the trial branch, not in this candidate. On main the cockpit still risks showing a failed read as 0 (OS-BUG-04). |

## Not proven

- PostgreSQL 17 run of the same checks (DUET-07).
- Amounts on real migrated Booqable data (DUET-09).
- O-66 revisit before 31 Jan 2027; O-88 (a) port before launch.
