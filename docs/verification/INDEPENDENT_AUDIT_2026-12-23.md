# Independent audit, 23 December 2026

Code audited: trial line `rc19/security-remediation-20261222` (`78ae07e6`) plus PR #702 (`f1fd1f4a`). Fixes: branch `claude/independent-audit-20261223`.

**Verdict: NO-GO for 31 December as things stand.** The code is in much better shape after these fixes, but §3 lists blockers that code alone cannot clear.

**How it was tested:** a local Supabase stack (PostgreSQL 17, real sign-ins, the real API), the production build in Chromium, and PGlite. Not tested: the hosted staging or live app, Edge Functions, real devices, macOS or Windows browsers. No connected database was changed.

## 1. Confirmed and fixed

| ID | Severity | Before | After |
|---|---|---|---|
| AUD-001 | Critical | With 0300 applied, the invoice list, the VAT report, recording a payment, the quotation PDF and the accountant pack were refused (403) for every role | All load for the roles that may see money; a payment records |
| AUD-009a | Critical | Two payments at the same moment: one was not counted, so Rs 700 showed owed instead of Rs 400 | Both count, and a bill is never paid twice (0361) |
| AUD-009b | High | A signed-in session could change an invoice balance, status, date or client outside the payment, issue and void actions | Refused (0360) |
| AUD-003 | High | Live and staging have drifted from the tested build | 0358 brings a copy of each to the tested build; not applied |
| AUD-002 | High | A booking could be cancelled by editing the row, naming anyone; the audit log blamed the wrong person | Cancelling goes through its own action; the log names the signed-in person |
| AUD-008 | High | Reservations, Booqable holds and confirmed rental lines could be edited or removed directly, by Warehouse too | Refused (0360) |
| AUD-009c | High | Lost reply on Extend: retrying could add the days twice | One extension per attempt (browser test: 2 requests, 1 day) |
| AUD-005 | Medium | Any staff member, Driver included, could undo a purchase or damage decision a senior made | Only a role that could make the decision (0359) |
| AUD-006 | Medium | Screens that never worked: extend and add consumable from a booking, create document, create repair job, sub-rental, pro forma, fast return, rebook, client merge, search | They work or give a clear message |
| AUD-007 | Medium | On a page with its own More menu, the menu was unreachable, hiding Cancel, Extend and others | Opens (7 role and size combinations) |
| AUD-004 | Medium | A signed agreement was never listed among its booking's documents | Listed |
| AUD-009d | Medium | A client's balance counted void bills and drafts of cancelled rentals | Excluded (0361) |
| AUD-010 | Medium | App reopened without a connection: a signed-in person was sent to the sign-in page and stayed there after the connection returned | Back on their page when the connection returns |

### Found by the Copilot review of this branch, and fixed

Copilot raised 19 points on `0a046f64`. All 19 were checked against the code and hold. Several were in this audit's own fixes, so the first version of the branch was not as complete as this report said. The retry fixes were also run twice each against the local API.

| Severity | Before | After |
|---|---|---|
| High | Two advances taken at the same moment, before a bill existed, could together pass the rental's total | The rental is locked first; the second is refused (PostgreSQL 17 test) |
| High | A draft bill's totals, client or rental, and new amounts on a damage case, could still be written directly | Refused (0360) |
| High | A line added directly could slip in while a rental was being confirmed, with no stock held or no charge on the bill | Refused, except the sub-rental form (0360) |
| High | The pro forma PDF printed amounts 100 times too small; a duplicated rental did the same to its rates | Correct amounts |
| Medium | A person who signed out could be signed back in by a request still on its way | Any such request is dropped |
| Medium | A Manager could reject a purchase the Owner had approved; the damage approval tier missed five of the amounts | The Owner's decision stands; every amount counts |
| Medium | Prices a Coordinator typed into a Warehouse draft became visible to Warehouse | The draft is hidden once someone else edits it |
| Medium | Starting a return and signing off a stock check opened the retry key instead of the saved record; retrying a pro forma failed (found while fixing the points above) | The saved record is used; a retry returns the first pro forma |
| Medium | A retry with a different extension choice silently kept the first one; retried documents, repair jobs and sub-rentals reported a new number instead of the saved one | Refused with a message; the saved number is reported |
| Medium | Extending was blocked by bookings on different days added together, and on rentals with only services or sub-rentals | Counts what is needed at one moment; services and sub-rentals hold no stock |
| Low | A stage time in the future was believed if the browser typed a certain source; sub-rental numbers restarted at 1 | Capped at now; numbering continues |

## 2. Confirmed, not fixed

These change a billing, deposit, permission or stock rule, or need a new form, so the freeze sends them to Babin.

| Severity | Finding |
|---|---|
| High | PAY-2: no screen records a cash deposit, yet closing a rental needs it (O-107). Answered and built after this audit: R-1223.2, 0362 |
| High | PAY-5: Daily Closing expects Rs 0 cash unless a bank account with channel "Cash" exists and is chosen; refunds and expenses are ignored (O-108) |
| High | Booqable: the nightly list misses 15 kinds of change, a hold on a named unit takes two units, a vanished hold keeps blocking, a stale feed still lets a booking confirm, and the match report says VERIFIED without comparing prices (O-109) |
| High | VAT-2, VAT-4: equipment added after full payment is never billed, and a date change leaves the bill as it was (O-110) |
| Medium | VAT-1, VAT-6, VAT-7, VAT-9, VAT-10: one-off items charged per extended day; two live bills on one rental; a lower price shown than billed; "Standard rate" ignored on Extend; the VAT register's taxable figure is before discount on 62 of 132 test rows (O-110) |
| Medium | PAY-9: the paid bill of a rental that later shrank never gets its number (O-110) |
| Medium | No screen can clear a QC defect, so the unit stays blocked (O-111) |
| Medium | An issued invoice's date can be typed; Daily Closing takes the expected cash from the caller and leaves no audit row (O-112) |
| Medium | RLS_READ-3: Warehouse and Technician cannot finish a handover |
| Medium | VAT-5: New Rental and Edit booking cannot save a sub-rental line (no return date is asked for). Adding it from the booking page works |
| Medium | BOOQABLE-7: an imported product can be reported as failed although it is in the catalogue |
| Low | Refusal messages reveal amounts; contact details are shared too widely; some buttons are always refused; PAY-6 voiding a Draft strands the rental; PAY-7 at-risk credit counted twice; client change after billing leaves the bill on the old client (O-113) |

Suspected but not reproduced: BOOKING-1 and PAY-11. Their scripts failed in set-up.

## 3. What blocks a launch

1. No verified restore: the 12 December drill restored data only, not access rules (launch plan §5, automatic NO-GO).
2. Staging and live lack dozens of migrations. Each needs a fresh backup and Babin's approval.
3. Booqable reconciliation cannot yet prove both systems agree, and it is the tax ledger during the parallel run.
4. The cash deposit and Daily Closing questions (O-107, O-108).
5. Nobody has run a full rental day on staging or on real devices.

## 4. What held up

48 mixed booking races without an over-promise or deadlock; deposit release Owner-only; payments recorded under the signed-in person; portal clients cannot change any cell; whole-rupee VAT rounding; counter sales safe against double taps; notes refuse honestly offline and store once after a lost reply; no crash, broken page or sideways scroll across the main pages for Owner and Warehouse at phone and desktop width.
