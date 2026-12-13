# Role smoke sheet — staging (Stage 2.4)

**Card:** T1-11 · **Plan:** FINISH_PLAN step 2.4 (staging), step 3.9 (live, 30 Dec)
**Who:** Babin + 2 staff. One person per role row; a person may run more than one role.
**Where:** staging first. On live (30 Dec) use real staff accounts and create only the one test quote in row O-4.
**Done when:** every row of all 9 roles is ticked with no blocker.

How to fill it in:
- Sign in as the role, do each line, tick ✓ or write ✗ and one word on what went wrong.
- "Must not see" lines pass when the thing is **missing**.
- Check the money lines on a phone (375 px) and on the counter PC.
- Write the date, time and your initials at the foot of each role.
- Any ✗ is a blocker until Babin says otherwise. Send the ✗ lines to Claude.

Names used below: test client **C-9901**, test booking **BK-SMOKE-TEST-01** (made in row O-4).

---

## 1. Owner

| # | Do this | Expect | ✓ / ✗ |
|---|---|---|---|
| O-1 | Sign in, open **Today** | Jobs for today; money cards show `Rs` with lakh grouping (Rs 1,85,000) | |
| O-2 | Open **Settings ▸ General** | Business name, phone, VAT number, owner WhatsApp, description all visible | |
| O-3 | Open **Settings ▸ Branches** | Branch list with address, phone and email | |
| O-4 | **New Rental** for C-9901, 1 camera, tomorrow → day after, **Confirm** | Booking number appears; day count is 1; dates help line shows the Settings rental-day start | |
| O-5 | Open BK-SMOKE-TEST-01 ▸ **Edit**, change the project name, **Save** | Saves; new name shows (needs 0288 on staging) | |
| O-6 | Open **Tools ▸ Audit Log** | The O-4 booking and O-5 edit are listed | |
| O-7 | Open **Tools ▸ Numbering** | Sequences visible | |

Date / time / initials: ____________

## 2. Admin

| # | Do this | Expect | ✓ / ✗ |
|---|---|---|---|
| A-1 | Sign in, open **Today** | Same as Owner, money visible | |
| A-2 | Open **Settings ▸ General** and **Branches** | Both open; branch contact details visible | |
| A-3 | Open **Settings ▸ People & Access** | Opens; can assign roles up to Manager; cannot grant or remove Admin (AD2) | |
| A-4 | Open **Tools ▸ Numbering** | View only, no edit buttons | |

Date / time / initials: ____________

## 3. Manager

| # | Do this | Expect | ✓ / ✗ |
|---|---|---|---|
| M-1 | Sign in, open **Rentals** | All bookings for own branch | |
| M-2 | Open **Finance ▸ Dashboard** | Opens with money | |
| M-3 | Open **Settings ▸ General**, **Branches**, **People & Access** | All open as view only | |
| M-4 | Open BK-SMOKE-TEST-01 ▸ **Edit**, change the return date by one day, **Save** | Saves; day count and price update | |

Date / time / initials: ____________

## 4. Coordinator

| # | Do this | Expect | ✓ / ✗ |
|---|---|---|---|
| C-1 | Sign in, open **Rentals** | Bookings for own branch only | |
| C-2 | Open BK-SMOKE-TEST-01 ▸ **Edit**, change the project name, **Save** | Saves (needs 0288 on staging) | |
| C-3 | Open **Finance ▸ Payments** | Opens | |
| C-4 | Must not see: **Finance ▸ Dashboard** in the menu | Missing; direct link shows "Restricted" | |
| C-5 | Open **Settings ▸ General** | Business name and phone visible, view only | |
| C-6 | Must not see: **Settings ▸ Branches**, **People & Access** | Missing from the Settings strip | |

Date / time / initials: ____________

## 5. Accounts

| # | Do this | Expect | ✓ / ✗ |
|---|---|---|---|
| AC-1 | Sign in, open **Finance ▸ Dashboard** | Opens with money | |
| AC-2 | Open **Finance ▸ Invoices**, open one invoice | Branch address, phone and email print on it | |
| AC-3 | Open **Tools ▸ Numbering** | View only | |
| AC-4 | Must not see: **Tools ▸ Audit Log** | Missing (R-1212.14) | |
| AC-5 | Must not see: **New Rental** | Missing | |

Date / time / initials: ____________

## 6. Warehouse (money-blind)

| # | Do this | Expect | ✓ / ✗ |
|---|---|---|---|
| W-1 | Sign in, open **Today** | Jobs only; **no `Rs` anywhere** on the page | |
| W-2 | Open BK-SMOKE-TEST-01 | Items and dates; no price, total, discount or deposit amount | |
| W-3 | **Operations ▸ Pack** BK-SMOKE-TEST-01, scan the camera, finish | Stage becomes Packed | |
| W-4 | Open **Inventory ▸ More ▸ Warehouses** | Warehouse page opens | |
| W-5 | Must not see: **Finance** (any tab), **Settings ▸ General** | Missing | |

Date / time / initials: ____________

## 7. Technician (money-blind)

| # | Do this | Expect | ✓ / ✗ |
|---|---|---|---|
| T-1 | Sign in, open **Today** | Jobs only; no `Rs` anywhere | |
| T-2 | Open **Inventory ▸ Maintenance** | Opens, can log a check | |
| T-3 | Must not see: **New Rental**, **Finance** | Missing | |

Date / time / initials: ____________

## 8. Driver (money-blind)

| # | Do this | Expect | ✓ / ✗ |
|---|---|---|---|
| D-1 | Sign in on a phone | Own assigned trips only (D1); no `Rs` anywhere | |
| D-2 | Open an assigned, open trip | Items, destination, receiver name, phone and address; no price; no edit buttons (D2, D3) | |
| D-3 | Must not see: **Inventory**, **Finance**, **Settings**, other drivers' trips | Missing | |

Date / time / initials: ____________

## 9. Client (portal)

| # | Do this | Expect | ✓ / ✗ |
|---|---|---|---|
| P-1 | Sign in as C-9901 on the booking site | Own bookings only | |
| P-2 | Open BK-SMOKE-TEST-01 | Own items, dates and invoice; nothing from other clients | |
| P-3 | Try `/today` or `/rentals` in the address bar | Sent back to the portal; no staff page opens | |

Date / time / initials: ____________

---

## Clean-up (Owner, last)

| # | Do this | Expect | ✓ / ✗ |
|---|---|---|---|
| X-1 | Cancel BK-SMOKE-TEST-01 with the reason "Smoke test, not a real booking" | Stage becomes Cancelled; the reason is in the Audit Log; nothing deleted (Law 3) | |

Sheet result: ☐ All clear  ☐ Blockers sent to Claude — Date / initials: ____________
