# Owner approval packets, 23 December 2026

A is done: approved by Babin and merged on 23 December 2026 as `361f85db`. The rest has not been done. Each packet needs its own yes from Babin. Order: A, B, C, D, E, then F.

## A. Merge PR #704 (audit fixes) into the trial line

- **Exact commit:** `98cb220d8b021db6d56f1f3e0b499b2b9a8f7c02`, into `rc19/security-remediation-20261222`. Not `main`.
- **Evidence:** Mac CI, Windows smoke and Windows PostgreSQL 17 passed on this commit. An independent review found no regression and no blocker.
- **Review threads:** all 7 security threads were checked. 6 are fixed and closed. 1 stays open: part of it (typing a held deposit on a case) is fixed only in packet C (0367), and any staff member can still propose how a case ends, which the app itself needs.
- **Known gaps left:** a direct API call can still write a bill, its discount or VAT, or lower a damage charge before deciding it. 0367 closes these. Do not run the trial on #704 alone.
- **Undo:** revert the merge commit. No database is touched by the merge.
- **Recommendation:** approve.

## B. Merge PR #706 (Record Deposit)

- **Exact commit:** `f87400f9daa25f67fcf260beb3b674fad82faccf`. After A it is pointed at the trial line and the three CI checks run again. Merge only the commit they pass on.
- **Evidence:** the three CI checks passed on this commit; an independent review could not store a deposit twice, take or refund too much, or move rental money.
- **Undo:** revert the merge commit.
- **Recommendation:** approve after A and a green re-run.

## C. Push and later merge the launch-blockers branch

- **Branch:** `claude/launch-blockers-20261223`. Babin approved the push and the PR. It holds O-108, O-110, O-111, O-114, the 0367 guards, the Booqable comparison and the migration plan.
- **Evidence needed before merge:** all three CI checks on its exact commit. An independent review is done; the five faults it found are fixed and tested.
- **Undo:** revert the merge commit.

## D. Apply the migrations to staging

- **What:** the sequence in `MIGRATION_SEQUENCE_AND_ROLLBACK_2026-12-23.md`, database first, then the app.
- **Before:** a fresh staging backup that passes `check:dump`; a repeat rehearsal that includes 0363 to 0367; Babin's answer on 0302 (public QR lookup). 0327 fails without 0302, so it should be included.
- **Cannot be undone by a file:** 0311 cancels older duplicate Booqable holds; 0355 to 0358 have no undo file. The way back is the backup.
- **Stop rule:** stop at the first error. Do not skip a file.

## E. Full restore test of the real backup

- **What:** run the fixed drill on Babin's computer against a local Supabase, never against staging or live.
- **Why:** the method is proven on a local database (0 errors, everything matches). The real backup has only had its rows restored, not its access rules.

## F. Live

Not ready to be approved. It needs A to E, a pass of the script below on staging, a fresh live backup, and confirmation that live should hold 0 bookings, 0 clients and 204 products.

---

# Rental day test script (staging, then real devices)

Run it after packet D. Use a test client. Use one phone (375 px), one tablet and one computer. Write pass or fail beside each step, with a screenshot of any failure.

| # | Who | Do | Expect |
|---|---|---|---|
| 1 | Coordinator | New Rental: one camera, 2 days, deposit Rs 5,000. Confirm | Booked; a Draft bill |
| 2 | Coordinator | Try to book the same camera for the same days | Refused as a clash |
| 3 | Coordinator | Record Payment, Cash, full amount | Bill gets a number; message shows that number |
| 4 | Coordinator | Record Deposit, Cash, Rs 5,000 | Held Rs 5,000; receipt downloads; bill unchanged |
| 5 | Warehouse, phone | Pack, then hand over with ID and signature | On Rent; no money shown anywhere |
| 6 | Coordinator | Extend rental by 1 day | First bill unchanged; a second Draft bill for the day |
| 7 | Warehouse, phone | Turn off the internet, open the rental, turn it back on | Stays signed in and returns to the page |
| 8 | Warehouse, phone | Return the camera; Reset with a failed check | Returned; camera cannot be booked |
| 9 | Owner | Refund the deposit | Refused; shows what is owed |
| 10 | Coordinator | Record Payment for the second bill | Second number; nothing owed |
| 11 | Owner | Refund the deposit, Cash | Held 0; bills unchanged |
| 12 | Manager | Clear Failed Check, with a reason | Camera can be booked again |
| 13 | Owner | Daily Closing: count the drawer, sign | Right date; deposit in and out on their own lines; variance Rs 0 |
| 14 | Coordinator | Close the rental | Closed |
| 15 | Accounts | Compare the two bills and payments with Booqable | Same totals, or the difference is written down |
