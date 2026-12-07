# Where things stand — 6 December 2026 (plain English)

> **Corrected 7 December.** The first version of this page listed 13 "decisions waiting on you".
> Most of them were already answered in your rulings of 20 and 24 November, or the work was already
> done. I took them from the plan's decision table (`PLAN.md` §4.2), which is out of date, instead of
> from the newest rulings. This version checks every item against `docs/OPEN_DECISIONS.md`, the
> `RULINGS-*.md` files and the task cards.

## Short version

- The app's code is in good shape. Every automatic check passes today (details below).
- The app is **not live yet**. Nothing has been changed on the live database.
- Most of the building is done by the three build agents on your computer (Codex-1, Gemini, Codex-2).
  I check their work, run the checks, and tell you what needs you.
- **Only six small product questions are open** (listed below). Everything else I earlier called
  "open" was already answered.

## What I checked on 6 December (all passed)

| Check | What it means | Result |
|---|---|---|
| Code type-check | Finds broken code before it runs | Passed, 0 errors |
| Unit tests | 8,330 automatic tests of the app's rules | Passed, all 8,330 |
| Database build | Rebuilds the whole database from scratch | Passed, 275 of 275 steps |
| Booking flow test | Tests a full rental from booking to close inside a real database engine | Passed, 102 of 102 |

Not checked: real phones, the scanner, the printer, the live Supabase project, and real staff
logins. Those need people and devices, so they are still open.

## Questions that are really waiting on you

None of these blocks the launch. The app keeps its current behaviour until you answer.

| ID | Question, in plain words | What the app does now | Source |
|---|---|---|---|
| O-21 | Payment buttons: keep the seven (Bank transfer, Cash, Fonepay, eSewa, Khalti, Card, Cheque) or cut to four? | Keeps seven, because eSewa and Khalti are different wallets and Card and Cheque are real receipts | `docs/OPEN_DECISIONS.md` §21 |
| O-23 to O-27 | Five small workshop questions: how cases and containers are labelled, which sub-items are counted one by one, where the testing bay is saved, QC checklists per category, and whether the "future availability" rule changes | Keeps today's behaviour for all five | `docs/OPEN_DECISIONS.md` §22 |

## Waiting on your accountant, not on you

Your business decisions on tax are made. What remains is outside sign-off on the legal side
(`docs/OPEN_DECISIONS.md`: "external statutory tax certification"):

- The 1.5% and 15% payout withholding (TDS) rates: legal basis.
- Paper IRD invoices as the official tax invoice, with the app's documents as supporting copies.
- How bills marked "non-VAT" appear in VAT returns.
- Corrections to an issued invoice.

I found no written accountant reply in the repository. The "30 November" date came from the older
checklist, so I cannot say it is overdue. Ask the accountant if you have not heard.

## Already answered — nothing needed from you

| Topic | Your answer | Where |
|---|---|---|
| Crew payout tax (O-5) | 1.5% for internal staff, 15% for freelance or outside crew | `RULINGS-2026-11-20.md` S5 |
| When the VAT invoice is issued (O-17) | Paper IRD invoice written at final return settlement; running rentals get a non-tax confirmation PDF | `RULINGS-2026-11-24.md` R-24.2 |
| Elite membership (O-20) | Invite-only; yearly fee waived at Rs 5,00,000 spend (the ruling does not state the fee amount) | R-24.5 |
| Delivery fees (O-15, O-30) | Van or 4-wheeler: Rs 2,000 inside Ring Road, Rs 3,000 outside Ring Road in the valley; scooter Rs 150 inside, Rs 250 outside; outside the valley quoted per trip. Your remaining step: enter the amounts in Settings | R-24.7 |
| Cancellation fees (O-10, O-13) | Tiered by notice, taken from the rental total before VAT; 13% VAT on the fee | `RULINGS-2026-11-02-OWNER.md`, R-24.8 |
| Security deposits | Default per product, waivable for trusted clients with a recorded reason | R-24.4 |
| Printer and scanner (O-16) | Deferred until after go-live | `docs/OPEN_DECISIONS.md` (20 Nov) |
| Membership plan table (O-9) | Loaded; card T8-01 is done | `docs/plans/T8_MEMBERSHIP_CREW.md` |
| Staging project | Exists; card T1-02 is done | `docs/plans/T1_RELEASE.md` |

## Housekeeping I did not do

- `PLAN.md` §4.2 still shows O-5, O-15, O-16, O-17 and O-20 as open. They are answered. I have not
  refreshed that table or checked every other row.
- `docs/plans/BABIN_ACTIONS.md` has not been refreshed since early November, so some unticked items
  there (for example "approve a second Supabase project" and "send the membership plan table") are
  already done. I have not re-checked the rest.

## What I did not do, and why

- **Did not build a new feature card.** The cards still marked `todo` are your owner tasks and
  device tests, which the build agents cannot finish for you.
- **Did not run the coverage report.** It is listed as "not verified" by the project's counter.
- **Did not touch the live database.**

## Next step

Answer the six small questions above when convenient. The bigger decision is how and when to bring in
the new look from the UI/UX skin, which needs your answer first.
