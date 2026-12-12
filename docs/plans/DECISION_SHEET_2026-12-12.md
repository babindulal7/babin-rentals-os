# Decision sheet, 12 Dec 2026 (Stage 2.1)

Every question that is still open in `docs/OPEN_DECISIONS.md` and matters before Booqable is
switched off. Pick one letter per question. ⭐ is the recommended pick and what the app does today,
so "all ⭐" changes no code. Answers go into a new `RULINGS-2026-12-xx.md`.

Already answered elsewhere and not asked again: O-4 to O-22 and O-28 to O-33 (rulings of 2, 18, 19,
20, 24 and 25 Nov, and 11 Dec), consumables (B14, Option A), and the 12 Dec launch dates and
Settings rulings (R-1212.1 to 15).

---

## Before the internal launch (31 Dec)

**Q1. Old files with no record (17 Oct, storage).** Some photos and documents in storage have no
matching record in the app, so the app cannot tell which client or role may see them.
- **A ⭐** List them, move them to a locked folder only the Owner can open, and check them by hand later.
- B Write a matching rule that links each old file back to its record, then open them as normal.
- C Delete nothing and leave them where they are (they stay unreachable from the app).

**Q2. Reason when blocking a client.** The app already asks for at least 10 characters; the
database still allows an empty reason.
- **A ⭐** Reason required, also in the database.
- B Reason optional.

**Q3. Reason when deactivating a client.** Today the app asks only for a confirmation.
- **A ⭐** Reason required (10 characters or more), like blocking.
- B Confirmation only, reason optional.

**Q4. Record Payment buttons (T3-15).** Today: seven one-tap buttons (Bank transfer, Cash, Fonepay,
eSewa, Khalti, Card, Cheque).
- **A ⭐** Keep the seven, so every receipt says exactly where the money came in.
- B Cut to four (Cash, Bank transfer, Fonepay, eSewa/Khalti) and ask the wallet on a second tap;
  Card and Cheque go under "Other".

## Floor operations (O-23 to O-27)

**Q5. The five floor questions from 10 Nov.** Each has a ⭐ default that matches today's app:
- O-23 Reusable cases: no case list kept per booking, no case count shown.
- O-24 Sub-items (cables, batteries in a kit): keep today's split between tracked items and checklist items.
- O-25 Testing bay: a note only; where the gear is does not change.
- O-26 Reset checklist: one checklist for all categories, no per-category templates yet.
- O-27 Future availability rule of 24 Oct: do not change.

- **A ⭐** Keep all five defaults for launch; look again after the test month.
- B I want to change one or more (say which).

## Money and staff (can wait until after 31 Dec, needed before 18 Feb)

**Q6. Changing a client's membership plan mid-term.**
- **A ⭐** The new plan starts a new term from the day of the change (today's behaviour).
- B The client keeps the original join date and renewal date.
- C Staff choose each time.

**Q7. Renewing a lapsed membership.** Today the app refuses it.
- **A ⭐** Owner or Manager renews it: the plan fee is charged again and a new term starts on the renewal day.
- B Treat it as a new sign-up with a fresh join date and fee, any staff with the membership permission.
- C Not needed before launch.

**Q8. Crew overtime (Crew timesheet).** Today the page shows "Estimated pay" = hours × day rate ÷ 8
and pays by the day on Crew Assist.
- **A ⭐** Pay by the day only. No overtime pay; the timesheet only flags days over 8 hours.
- B Overtime after 8 hours, paid per hour at day rate ÷ 8.
- C Overtime after 10 hours, paid per hour at day rate ÷ 8.
- D Overtime after 8 hours, paid per hour at 1.5 × day rate ÷ 8.

**Q9. Bank and cash balance for the Cash Flow report.** No balance is recorded, so the report shows
"Not tracked yet".
- **A ⭐** Leave it until after the test month.
- B Add a monthly opening balance that Owner or Accounts types in by hand.

**Q10. Earnings per item (Asset ROI report).** How to split a booking line's money across the
units that served it.
- **A ⭐** Leave it until Stage 6; the report keeps saying "Not tracked yet".
- B Split the line value equally across the units on it.
- C Split by each unit's day rate.

---

**Fast answer:** "All ⭐" takes A for every question.
