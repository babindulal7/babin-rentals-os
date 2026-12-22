# RC-16: nine-role acceptance checklist

Run on the isolated staging project only (see `RC-16-STAGING-REQUIREMENTS.md`). Each role is signed in as its own test account. Record each result with its evidence (a screenshot at deviceScaleFactor 2, or the network response) in issue #676. A check is **passed** only when the observed result matches the expected result below.

Booqable remains authoritative during the trial. Nothing in this checklist moves a live record.

## Shared checks (every staff role)

- [ ] Sign-in works, and the role's home route loads (`src/lib/rbac.ts`, `getRoleHomeRoute`).
- [ ] No page shows the word "customer". Clients are "clients".
- [ ] A refused write shows an inline error. A successful write shows a toast. No "saved" toast appears for a refused write.
- [ ] Each role's list views load without a console error.

## Role by role

| # | Role | Expected to see | Expected not to see | Expected to be able to do | Negative check |
|---|---|---|---|---|---|
| 1 | **Owner** | All modules, all money, unmasked ID numbers and documents | Nothing restricted | Everything, including the Owner-only list (PERMISSIONS §6.2) | Owner-only action performed and logged in the audit trail |
| 2 | **Admin** | All modules, all money, unmasked ID numbers and documents | Owner-only actions (refused with a clear message) | Records client ID documents (O-72); credit override | An Owner-only action is refused, with the refusal in the UI |
| 3 | **Manager** | All money; ID numbers and documents; store credit | Owner-only actions | Store credit (O-73); credit override (R-1219.15); approves damage charges up to the Manager threshold | Records a payment; voiding an invoice without a reason is refused (S1-3) |
| 4 | **Coordinator** | Booking desk: bookings, clients, outstanding balances, credit limit; ID document (O-75) | Store credit (O-73: Manager and above only); the floor (`FLOOR` excludes Coordinator) | Creates clients; records client ID documents (O-72); sets the approved credit limit (R-1219.15) | Store-credit change refused; a floor move refused |
| 5 | **Accounts** | Money: invoices, payments, closings; client ID document (O-75) | Client ID recording (refused, O-72) | Approves a daily closing (`canApproveDailyClosing`) | Cannot record a client ID document |
| 6 | **Warehouse** | Floor: packing, handover, return, equipment; no money | Any money figure, cost or amount (Law 6); ID document (masked at most); purchase cost field (O-71) | Floor movements; maintenance job logging | A purchase request sent with cost 0; ID recording refused (O-72); a money figure absent from every page (Law 6) |
| 7 | **Technician** | Floor and maintenance work; no money | Any money figure; ID document | Prep, cleaning, maintenance | ID recording refused; no cost field on maintenance (LogMaintenanceModal) |
| 8 | **Driver** | Trips and delivery legs; no money | Any money figure; ID document | Delivery confirmation (rider-link tokens, body-only) | No money on any trip page |
| 9 | **Client** (portal) | Own client row, own bookings, own booking lines, own message and reminder rows. Amounts on own rows: **pending Babin's confirmation of O-69** | Any other client's rows; the staff directory (0148); base message and reminder tables (0319); internal columns (error text, finding id, email log id, recipient fields) | Reads own rows only | (a) A second client's rows return zero. (b) A Deactivated portal identity sees nothing (0330). (c) A staff account with the client's email sees no client rows (0330). (d) The payment page accepts the token from the fragment only; `?token=` shows "out of date" |

## Cross-role negative checks (run once, as a set)

- [ ] Warehouse cannot see any money figure on the bookings, handover, and inventory pages.
- [ ] Coordinator cannot change store credit, but can change the approved credit limit (R-1219.15).
- [ ] No role can record a payment for a booking outside its branch (branch-scoped RLS).
- [ ] An expired or already-paid payment link shows the correct state and no receipt for another booking.

## Evidence to record

For each row: role, test account (not the password), date and time, SHA, the check number, the observed result, and a screenshot or response reference. Any failure is logged as a defect in the decision register, with the role and check number.
