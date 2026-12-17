# Owner Migration Checklist — technical work vs owner decisions

**Lane:** DeepSeek Final Migration & Financial Reconciliation (DS-R01–DS-R07)
**Date:** 15 Dec 2026
**Branch:** `feat/deepseek-migration-reconciliation-20261215`
**Status:** technical dry-run evidence complete; **no live import, no production
write, no release HOLD lifted.**

This checklist deliberately separates two different kinds of "not done":

- **T-xx — technical work.** An engineer or agent can complete it with the
  repository, a disposable database and the approved export. No product ruling
  is needed.
- **O-xx — owner decision.** Only Babin (or the accountant he names) can answer
  it. An agent must not invent an answer, and a missing answer is a blocker, not
  a default.

A checked box in this document means **evidence exists in the repository**. It
does not mean issue #546 is complete, and it does not authorize cutover.

---

## A. Technical work completed in this lane

| ID | Work | Evidence | Status |
|---|---|---|---|
| T-A1 | Read-only reconciliation engine for the eight required defect classes | `src/lib/migrationReconciliation.ts`; `src/lib/__tests__/migrationReconciliation.test.ts` (16/16) | Done |
| T-A2 | Exact integer-paisa opening receivables, deposits kept as a separate liability | `computeOpeningReceivables`, `OpeningReceivableResult` | Done |
| T-A3 | Deterministic fingerprint over dataset + defects + balances | `fingerprint` field; CLI prints it | Done |
| T-A4 | 100-booking synthetic migration simulation on real Postgres | `scripts/migration-simulation.mjs`; 9/9 checks, 100 bookings | Done |
| T-A5 | Rerun, duplicate, interruption/rollback and illegal-transition proofs | Same simulation, 4 dedicated checks | Done |
| T-A6 | Owner-facing dry-run CLI | `scripts/reconcile-opening-receivables.mjs`; `npm run reconcile:opening-balances -- --demo` | Done |
| T-A7 | Six-tab source inventory and missing-financial-data gap register | `docs/migration/BOOQABLE_SOURCE_INVENTORY.md`; `docs/migration/source-inventory.json` | Done |
| T-A8 | Naming collision removed: cash-drawer `opening_balances` vs client receivables | All new identifiers use `Receivable`; acceptance doc §5 | Done |
| T-A9 | Four approved rate dispositions encoded as evidence, not policy | `APPROVED_RATE_DISPOSITIONS` | Done |

Commands that reproduce the evidence:

```bash
npx vitest run src/lib/__tests__/migrationReconciliation.test.ts
npm run test:migration-simulation
npm run reconcile:opening-balances -- --demo
npm run reconcile:opening-balances -- --demo --json .reconciliation-report.json
```

---

## B. Technical work still required before a real reconciliation

These do not need a product decision. They need a private environment, the
owner-produced export, and time.

| ID | Work | Why it blocks | Evidence required | Status |
|---|---|---|---|---|
| T-B1 | Produce the financial export contract (`Invoices`, `Invoice_Lines`, `Payments`, `Credit_Notes`, `Deposits`) plus a manifest with row counts and SHA-256 | The six-tab CSV contract has no money at all; without it only catalogue/reservation checks are possible | Files + manifest, produced under O-01 | Blocked on O-01 |
| T-B2 | Run the real export through `reconcile:opening-balances` in a private environment | Proves the real dataset, not the synthetic fixture | Report JSON + fingerprint, kept out of Git | Not started |
| T-B3 | Resolve every blocker and have the accountant disposition every review item | A blocker means a client, booking or rupee cannot be trusted | Defect list with disposition per row | Not started |
| T-B4 | Reconcile engine totals to the accountant's control totals | Two independent totals must agree before opening balances are accepted | Signed control-total sheet | Not started |
| T-B5 | Backup + restore drill on a disposable copy per `docs/archive/BACKUP_PROTOCOL.md` | N-5: Babin applies migrations; a restore must be proven first | Drill log with timestamps and row counts | Not started |
| T-B6 | Apply the migration plan to staging/local, never live from this lane | Database first (P2/P3/N-3) | `check:pglite` + `check:lifecycle` green, then Babin applies | Owner-controlled |
| T-B7 | Fix the confirmed project-type validation mismatch (`0144` table CHECK vs `0243` RPC list) with a new migration | A UI-valid `PROJECT_TYPES` value such as `Commercial / Advertisement` is refused by `create_booking`; it is a latent booking-creation defect on main | New migration + regression test; **not fixed in this lane** | Not started |
| T-B8 | UAT the migration screen across the five states, phone/tablet/desktop, and the §1 usability checks | Law 16: a screen that only looks finished is not done | `docs/USABILITY_TESTS.md` §1 sign-off | Not started |
| T-B9 | Independent acceptance of this lane's claims | Agent claims are not independent acceptance | Reviewer sign-off on the PR | Not started |
| T-B10 | Re-run every GitHub CI step locally and on the exact PR head | Separate pre-merge gate | Gate log in `PROGRESS.md` and PR checks | In progress |

T-B7 is reported, not repaired. Repairing it needs a migration number and a
product-visible list decision; this lane deliberately added no migration.

---

## C. Owner decisions required

Each row is a question only Babin (or his accountant) can answer. Recommended
defaults are suggestions, not rulings.

| ID | Decision | Why it blocks | Recommended default | Owner answer |
|---|---|---|---|---|
| O-01 | Produce and authorize the financial export: invoices, lines, payments, refunds, credit notes, deposits, tax, with a manifest and checksums | No real receivable can be computed from the six-tab contract | Authorize the columns in `BOOQABLE_SOURCE_INVENTORY.md` §4 | ☐ |
| O-02 | Historical scope: migrate only open/upcoming rentals, or all closed history too? | Changes volume, reconciliation effort and invoice numbering | Open + recent closed needed for client statements; archive the rest read-only | ☐ |
| O-03 | Opening date and cutover instant, in NPT | Opening balances are meaningless without an instant | A quiet Monday 06:00 NPT after a full backup, announced to staff | ☐ |
| O-04 | Treatment of overpaid balances / client advances | An overpayment is either an advance, a refund due, or a data error | Flag every overpaid row; refund or carry as advance by written instruction | ☐ |
| O-05 | Deposit liability treatment and refund policy | A deposit must never reduce Outstanding (Law 5) | Keep deposits as a separate liability; refund only after inspection and sign-off | ☐ |
| O-06 | Missing client contact data (78 email, 64 phone in the documented baseline) | Receipts, reminders and account recovery need contact data | Migrate the client without the missing field; collect it at first rental; never invent it | ☐ |
| O-07 | Historical VAT treatment (13%, inclusive vs exclusive, exempt rows) | The export may not carry tax lines; a wrong assumption changes totals | Require tax columns in O-01; do not infer VAT from a total | ☐ |
| O-08 | Late fees, damage charges and write-offs in historical balances | These can be the difference between an invoice total and what was paid | Include them as explicit invoice lines or credit notes; never as a silent adjustment | ☐ |
| O-09 | Confirm the four rate rulings remain as recorded | The catalogue rate changes, historical prices do not | Keep 14 Dec 2026 rulings: Blazar Great Joy Rs 5,000, BLAZAR MANTIS Rs 7,000, Meike Rs 4,000 (adopt Booqable); NiSi ATHENA Rs 9,000 (retain OS) | ☐ |
| O-10 | Accountant sign-off on reconciled totals and every discrepancy disposition | Engineering cannot certify a financial balance | Named accountant signs the control-total sheet | ☐ |
| O-11 | Cutover window and business freeze | Staff must not create bookings in two systems at once | Freeze bookings during export → dry run → apply → verify | ☐ |
| O-12 | Release HOLD authority | Only the owner can lift the go-live HOLD (issue #546) | Keep HOLD until T-B1…T-B10 and O-01…O-11 are closed | ☐ |

**Nothing in this lane answers O-01…O-12. No #546 checkbox is marked complete by
this document, and the release HOLD remains in force.**

---

## D. Release gate

The release remains **HOLD** until all of the following are true:

1. O-01…O-11 answered and recorded with a date.
2. T-B1…T-B10 complete, with the real report fingerprint and the accountant's
   control totals agreeing.
3. Every blocker has a written disposition; every review item is either accepted
   or corrected.
4. Backup and restore drill passed on a disposable copy.
5. Babin applies the migrations and verifies production, then explicitly lifts
   the HOLD (O-12).

Until then the correct statement is: **synthetic dry run passes; real migration
is blocked on data and owner decisions.**

---

## E. Sign-off

| Role | Name | Date | Signature / note |
|---|---|---|---|
| Owner | Babin | | |
| Accountant | | | |
| Technical reviewer | | | |

Owner decisions are recorded by date in the repository's ruling log. A verbal
answer is not a ruling until it is written down.
