# Staging smoke test, one row per role (plan step 2.4)

**Where:** staging (`klhmsrunqrdxjudyhnkm`), on the counter PC and one phone.
**Who:** Babin plus 2 staff. One person signs in as each role.
**When:** before the 31 Dec staff training, early enough to fix what fails.
**Done when:** every role's row reads PASS, or each FAIL has an FB- number on the floor bug list
(`docs/verification/FLOOR_BUG_LIST_2027-01.md`).

Staging has at least one active user for every role (checked 13 Dec 2026):
Owner, Admin, Manager, Coordinator, Warehouse, Technician, Accounts, Driver, Client.

Rules for the test:
- Use test clients and test bookings only. Cancel every test booking at the end with the reason `Smoke test`.
- Nothing is deleted. Cancelling is the way to undo.
- Write the time and your initials next to each PASS or FAIL.
- If a step fails, take a screenshot, write what you expected and what you saw, then go on to the next step.

---

## 1. Owner

| # | Do this | Expect | PASS / FAIL |
|---|---|---|---|
| O1 | Sign in. Open Today. | Jobs and money cards load. Amounts show as `Rs 1,85,000`. | |
| O2 | New Rental: test client, 1 camera, pickup tomorrow, return in 3 days. Save as quote. | Saves with a booking number. Availability shows the camera as free. | |
| O3 | Confirm the booking, then edit it: change the item qty or a note. Save. | The edit saves. (This was broken on live until 13 Dec.) | |
| O4 | On the same booking, try to change the rental-day start time. | Refused with a clear message. The start time is fixed once confirmed. | |
| O5 | Clients: block a test client with the reason left empty. Then with a short reason. | Empty reason refused. Reason accepted. Unblock afterwards. | |
| O6 | Clients: deactivate a test client with a 5-letter reason, then a 10+ letter reason. | Under 10 letters refused. 10+ accepted. Reactivate afterwards. | |
| O7 | Settings: open General, Financial, People & Access, Branches. | All open. Branch phone and address visible. | |
| O8 | Cancel the test booking with the reason `Smoke test`. | Status Cancelled; audit shows who and why. | |

## 2. Admin

| # | Do this | Expect | PASS / FAIL |
|---|---|---|---|
| A1 | Sign in. Open Settings ▸ Branches. | Opens. Branch contact details visible. | |
| A2 | Settings ▸ People & Access: try to make a user Owner. | Not offered. Admin can manage users up to Manager only. | |
| A3 | Tools ▸ Numbering. | Can read the counters. Cannot edit them. | |

## 3. Manager

| # | Do this | Expect | PASS / FAIL |
|---|---|---|---|
| M1 | Sign in. Open Settings. | Can read, cannot save any change. | |
| M2 | Settings ▸ Branches. | Branch directory opens. | |
| M3 | Tools ▸ Numbering. | Can read the counters, cannot edit them. | |
| M4 | Run Pack on a test booking: tick every item. | Pack completes. | |

## 4. Coordinator

| # | Do this | Expect | PASS / FAIL |
|---|---|---|---|
| C1 | Sign in. New Rental for a test client. Save and confirm. | Works. Booking money and client balance visible. | |
| C2 | Record an advance payment on it. | Saves. Payment buttons show the 7 methods. | |
| C3 | Open Reports or Finance dashboard. | Purchase cost, ROI, utilisation % and P&L are not shown. | |
| C4 | Try to open Pack, Handover, Return or Reset. | Not available to this role. | |
| C5 | Settings ▸ General. | Can read, cannot save. Settings ▸ Branches is not offered. | |

## 5. Warehouse (no money at all)

| # | Do this | Expect | PASS / FAIL |
|---|---|---|---|
| W1 | Sign in. Open Today, Rentals, one booking. Search the page (Ctrl+F) for `Rs`, `NPR`, `रु`. | Zero matches. No prices, totals, rates or discounts anywhere. | |
| W2 | Pack a test booking: tick each item. | Pack completes. Buttons are large enough on the phone. | |
| W3 | Handover: the gate shows payment. | Reads "Payment required" with no amount. | |
| W4 | Return: mark one item Damaged, add a photo and a note. | Saves. No cost or deduction field shows. | |
| W5 | Type `/settings` in the address bar. | Settings does not open (Stage 1.4, #608). | |
| W6 | New Rental for a walk-in client. | Allowed, but no discount line and no money section. | |

## 6. Technician

| # | Do this | Expect | PASS / FAIL |
|---|---|---|---|
| T1 | Sign in. Run Reset on a returned test booking. | Reset completes. | |
| T2 | Open Inventory ▸ Maintenance and add a job note. | Saves. | |
| T3 | Search the page for `Rs`. | Zero matches. | |

## 7. Accounts

| # | Do this | Expect | PASS / FAIL |
|---|---|---|---|
| AC1 | Sign in. Open Finance dashboard. | Invoiced, collected, outstanding and deposits held load. Deposits sit apart from income. | |
| AC2 | Record a payment on a test booking. | Saves. | |
| AC3 | Try to reverse a payment. | Not allowed for Accounts. | |
| AC4 | Try Pack or an edit to a booking. | Not available. | |
| AC5 | Print or preview an invoice. | Branch address and phone print in the header. | |

## 8. Driver

| # | Do this | Expect | PASS / FAIL |
|---|---|---|---|
| D1 | Sign in on the phone. | Only own assigned trips show. | |
| D2 | Open an assigned, open trip. | Items, destination, receiver name and phone show. No money, no edit buttons. | |
| D3 | Add a fuel expense. | Saves as own expense. | |

## 9. Booqable double-booking check (Owner, only if staging has a Booqable hold)

| # | Do this | Expect | PASS / FAIL |
|---|---|---|---|
| B1 | Find a unit that shows as held by a Booqable order. | The hold shows on the unit or the calendar. If none exists, write N/A. | |
| B2 | Make an OS booking that picks that same unit for the held dates. | Refused: "already held by Booqable order". (0291, checked in the database on 13 Dec.) | |

---

## Sign-off

| Role | Tester | Date and time (NPT) | Result |
|---|---|---|---|
| Owner | | | |
| Admin | | | |
| Manager | | | |
| Coordinator | | | |
| Warehouse | | | |
| Technician | | | |
| Accounts | | | |
| Driver | | | |
| Booqable check | | | |

When every row is PASS, add one line to `PROGRESS.md`:
`YYYY-MM-DD HH:MM NPT — Stage 2.4 staging smoke test PASSED by [initials], all 8 staff roles + Booqable check.`

The longer runbook with DevTools and network checks stays in `docs/live/SMOKE_TEST.md` (T1-11).
