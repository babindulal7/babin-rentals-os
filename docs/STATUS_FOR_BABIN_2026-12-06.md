# Where things stand — 6 December 2026 (plain English)

## Short version

- The app's code is in good shape. Every automatic check passes today (details below).
- The app is **not live yet**. Nothing has been changed on the live database, and nothing has been
  pushed to GitHub. Both need your go-ahead.
- Most of the building is done by the three build agents on your computer (Codex-1, Gemini, Codex-2).
  I check their work, run the checks, and tell you what needs you.
- **A few things are overdue on your side**, mainly the accountant questions (due 30 November).

## What I checked today (all passed)

| Check | What it means | Result |
|---|---|---|
| Code type-check | Finds broken code before it runs | Passed, 0 errors |
| Unit tests | 8,330 automatic tests of the app's rules | Passed, all 8,330 |
| Database build | Rebuilds the whole database from scratch | Passed, 275 of 275 steps |
| Booking flow test | Tests a full rental from booking to close inside a real database engine | Passed, 102 of 102 |

Not checked today: real phones, the scanner, the printer, the live Supabase project, and real staff
logins. Those need people and devices, so they are still open.

## Decisions I could not make for you

I did not invent answers. Where a default is in use, the app uses it until you choose.

| # | Question, in plain words | Safe choice in use now | Your choice, if you want to change it |
|---|---|---|---|
| 1 | **Accountant, overdue (was due 30 Nov):** what tax rate applies to payments to crew? | App shows "rate not set" | Send the rate, or ask the accountant again |
| 2 | **Accountant:** do we need to send bills electronically to the tax office (IRD)? | Not automated yet | Yes or no |
| 3 | **Accountant:** how should bills marked "non-VAT" appear in the VAT report? | Separate "Non-VAT bills" section | Confirm or change |
| 4 | **Accountant:** if a paid invoice changes later (extra days, damage), do we issue a second invoice or a credit note? | App blocks the change and says why | Pick one |
| 5 | **Accountant:** can the tax invoice wait until the client has paid in full? | Invoice number given only at full payment | Yes or no (this can change when the invoice is numbered) |
| 6 | Membership plan table (the list of plans and prices) | Plans stay empty until you send them | Send the table |
| 7 | Membership "Elite": is the fee a fixed amount or agreed per client? | Agreed per client; the app asks for the fee each time | Give a fixed fee, or keep per client |
| 8 | Rental agreement wording | Current template wording | Send your final text |
| 9 | Cancellation fee base | Rental total before VAT | Confirm or change |
| 10 | Delivery charges (Ring Road zones and vehicle type) | Draft amounts are recorded but not entered | Enter real amounts in Settings after a test run |
| 11 | Label printer and Bluetooth scanner models | Shortlist to be sent by Claude | Pick one of each and buy |
| 12 | Payment buttons: seven labels or four? | Seven (Bank transfer, Cash, Fonepay, eSewa, Khalti, Card, Cheque) | Keep seven or cut to four |
| 13 | Workshop items: which are tracked one by one, and how are cases labelled? (5 small questions) | Keep today's behaviour | Answer when you can; they affect only the workshop screens |

**Tidy-up, not a question:** the plan's decisions table still says the "who may type delivery grid
amounts" question is open. Your 18 Nov answer (Manager and Owner) is recorded in the decisions file.
I have not changed the plan table; it needs your OK.

## Things only you can do (from your checklist)

Still unticked on `docs/plans/BABIN_ACTIONS.md`:

- Send: membership plan table, staff roster (name, role, shift, phone model), sub-rent partner list,
  rental agreement text.
- Approve the cost of a second Supabase project for staging.
- Create: Cloudflare account; email-service account; Google Analytics 4 and Meta Pixel IDs.
- Live database: take a fresh backup, then approve each "live batch" I or the agents prepare. I will
  not apply any change to the live database.
- Tick off the first two Week-1 items if they are done: "apply the 31 Oct package" and "apply the red
  checks patch". Today's type-check is green, which suggests the patch is already in.

## What I did not do, and why

- **Did not push to GitHub or open a pull request.** The project's rule for this kind of session
  (ruled 26 Oct) is read-only on GitHub. Work is delivered as files for you to review. Your changes
  are uncommitted on the branch `claude/coding-help-nontechnical-g7l9ie`.
- **Did not build a new feature card.** The next unblocked cards belong to the build agents' lanes
  and most depend on the answers above or on staging. Starting one here would duplicate their work.
- **Did not run the coverage report.** It is listed as "not verified" by the counter.

## Next step I would take

Once you answer items 1–5 (or confirm the accountant has replied), the next card is to make the
accountant's answers real in the app. Until then, the safe defaults above keep the app working.
