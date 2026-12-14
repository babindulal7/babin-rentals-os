# DeepSeek acceptance — opening-balance reconciliation (DS-R01…DS-R07)

**Lane:** DeepSeek Final Migration & Financial Reconciliation
**Branch:** `feat/deepseek-migration-reconciliation-20261215`
**Base:** `main` @ `9a06308fc9da5d8f5e6d53b9b3af51e043ae2f20`
**Date:** 15 Dec 2026
**Status:** synthetic evidence complete · **real migration BLOCKED** · release **HOLD** unchanged

This document records what was built, what was proven, what was **not** proven,
and who has to decide what. It does not mark any issue #546 checkbox complete
and it does not lift the release HOLD.

---

## 1. Scope delivered

| Requirement | Delivered | Evidence |
|---|---|---|
| Audit Booqable source data | Six-tab inventory with exact headers, row identity, derivations, and an explicit gap register | `docs/migration/BOOQABLE_SOURCE_INVENTORY.md`, `docs/migration/source-inventory.json` |
| Extend the read-only validation engine | Eight required defect classes, duplicate/dangling mapping checks, stock cross-check, serial + quantity overlap sweeps | `src/lib/migrationReconciliation.ts` |
| Detect duplicate identities and SKUs | `DUPLICATE_EQUIPMENT_SKU`, `DUPLICATE_CLIENT_IDENTITY`, `DUPLICATE_SOURCE_ID`, duplicate SKU across products | same engine |
| Wrong quantities and pricing differences | Reservation quantity vs stock, line quantity vs reservation, invoice line total vs `qty × days × rate − discount`, approved-rate disposition table | same engine |
| Missing booking references | Invoices, payments, credit notes, deposits, reservations, and target refs pointing at absent bookings | `MISSING_BOOKING_REFERENCE`, `DANGLING_MAPPING` |
| Conflicting reservations | Per-serial and per-product overlap sweep over active reservations | `CONFLICTING_RESERVATION`, `SERIAL_ASSIGNMENT_UNVERIFIED` |
| Unmapped equipment | Source equipment with no target mapping, and invoice lines citing unknown items | `UNMAPPED_EQUIPMENT` |
| Invalid financial records | Negative amounts, non-integer paisa, total ≠ subtotal + tax, refund > paid, credit > total, deposit refunded > held, currency ≠ NPR | `INVALID_FINANCIAL_RECORD` |
| Integer-paisa opening balances | `computeOpeningReceivables`, exact paisa only, deposits kept as a separate liability | engine + CLI |
| Never invent a figure | Every absent dataset is reported missing, never zero; no rate is defaulted | engine validates structure first |
| Dry-run script | `npm run reconcile:opening-balances -- --demo` / `--input <json>` | `scripts/reconcile-opening-receivables.mjs` |
| ≥100-booking simulation | 100 bookings through real `create_booking` + `confirm_booking_atomic` on PGlite | `scripts/migration-simulation.mjs` |
| Rerun, duplicate, interruption, rollback | Four dedicated simulation checks | same |
| Owner checklist separated from technical work | T-A / T-B / O-01…O-12 tables | `docs/migration/OWNER_MIGRATION_CHECKLIST.md` |

### 1.1 The four owner rate rulings are evidence, not defaults

| Source product | Ruling (14 Dec 2026) | Applied to |
|---|---|---|
| Blazar Great Joy | Adopt Booqable Rs 5,000 | Catalogue rate only |
| BLAZAR MANTIS | Adopt Booqable Rs 7,000 | Catalogue rate only |
| Meike | Adopt Booqable Rs 4,000 | Catalogue rate only |
| NiSi ATHENA | Retain OS Rs 9,000 | Catalogue rate only |

The engine encodes these as `APPROVED_RATE_DISPOSITIONS` and reports a
`PRICING_DIFFERENCE` against them. **No historical booking or invoice price is
ever rewritten** — every comparison is read-only, and the simulation re-derives
its own prices from its own seed data.

---

## 2. What was proven (synthetic)

Run on 15 Dec 2026 in this worktree, disposable PGlite, no network, no hosted
database, no client data.

| Proof | Result |
|---|---|
| Engine unit suite (`npx vitest run src/lib/__tests__/migrationReconciliation.test.ts`) | **16 / 16 pass** |
| 100-booking simulation (`npm run test:migration-simulation`) | **9 / 9 checks pass** |
| Booking stages reached | Booked 72, Closed 10, On Rent 12, Returned 6 (100 total) |
| Scenario coverage | cancelled 10, closed 10, partial pickup/return (open) 2, outstanding (open invoice) 2, damaged (open case) 2, on rent 12, booked 62 |
| Rerun / duplicate / interruption / illegal transition | 4 / 4 refused or no-op as required |
| Issued-ledger reconciliation | 14 invoices, total 110,740 paisa, paid 102,830, outstanding 7,910 |
| Deposit liability separation | Outstanding unchanged at 3,955 paisa while 500,000 paisa deposit liability is held |
| Fractional amounts anywhere in the ledger | none |
| Demo dry run (`npm run reconcile:opening-balances -- --demo`) | 0 blockers, outstanding 60,000 paisa, deposit liability 500,000 paisa, fingerprint `3862099920b059de` |

The dry run is **synthetic**. It proves the engine, the arithmetic and the
report shape. It does not prove a single real client's balance.

### 2.1 Gate results (CI order, run locally)

| Gate | Result |
|---|---|
| `npm run typecheck` | pass |
| `npm run lint` | pass (0 warnings) |
| `npm run test:local-api-guards` | 6 / 6 pass |
| `npm test` | 8,320 / 8,320 pass, 832 files |
| `npm run check:pglite` | 295 / 295 migrations applied, 0 failed; all leak/RLS/definer gates pass |
| `npm run db:plan:selftest` | 12 + 5 checks pass |
| `npm run check:security` | pass (incl. 14/14 reset-branch groups, 34/34 cancellation boundary) |
| `npm run check:lifecycle` | 104 / 104 green |
| `npm run test:server-contracts` | 68 / 68 assertions |
| `npm run test:partial-return` | 58 / 58 assertions |
| `npm run lint:progress` | pass |
| `docs/scripts/test-receipt.mjs` | pass |
| `npm run lint:shell` | 1,029 files pass |
| `npm run lint:ui-copy` | pass (6 / 6 receipt tests) |
| `npm run check:contrast` | 97 / 97 pairs pass |
| `npm run check:fixtures` | pass, 1,002 files, 0 fixture imports |
| `npm run build` | pass |
| `npm run test:coverage` | 8,320 / 8,320 pass |
| `npm run completion` | exit 0, structural mean ≈ 96% |

---

## 3. What was **not** proven

1. **No real Booqable export was read.** The export directory is not part of
   this checkout, and committing real client data is prohibited.
2. **No financial history exists in the supported contract.** The six tabs carry
   no invoice, line, payment, credit note, deposit or tax data. Real opening
   receivables cannot be computed until the owner produces the contract in
   `BOOQABLE_SOURCE_INVENTORY.md` §4.
3. **No Booqable payments importer exists in the product.** Payment arithmetic is
   proven by `npm run check:lifecycle` and the simulation, not by a provider
   import.
4. **No hosted or staging reconciliation.** N-5 keeps this lane local.
5. **No browser/device acceptance.** GitHub-hosted runners are blocked by the
   account billing gate; the migration screen's five states and three widths
   remain T-B8.
6. **Partial pickup/return is representable but not yet hard-guarded by
   quantity.** The stricter guards live in unmerged PR #642 migration `0298`;
   the simulation models partial pickup with `handover_lines.state = 'Missing'`
   and says so.

---

## 4. Discrepancies and defects found

| ID | Finding | Severity | Disposition |
|---|---|---|---|
| D-1 | The six-tab CSV contract has **no money**: `Orders` is header-only and `Rental_Plannings` carries no rate, days, discount or tax | Blocker for any real balance | Owner action O-01; new contract specified in the inventory |
| D-2 | `public.opening_balances` already means **cash/bank drawer float** (`numeric(14,2)`, Owner-written, one row per account+date) | Naming trap | All new identifiers renamed `...Receivable...`; documented in inventory §5 |
| D-3 | `create_booking` (`0243`) validates `project_type` against a newer label list than the `0144` table CHECK; a UI-valid value such as `Commercial / Advertisement` is refused by the RPC | Latent booking-creation defect on main | Reported, **not repaired** (needs a migration number and a product-visible list decision); simulation uses the safe intersection `Documentary`; T-B7 |
| D-4 | `confirm_booking_atomic` must be stamped at “now”, not the booking window, or the first custody transition fails `occurred_at` ordering | Simulation-only trap | Documented in the simulation; no product change |
| D-5 | Confirm creates a Draft invoice (`0200`) and `create_invoice` refuses a second invoice per booking | Simulation-only trap | Simulation bills the existing Draft and issues it |

No stop-the-line defect was found in the shipped application by this lane. D-3
is the one real product defect; it is latent because the UI's own booking form
builds the payload from `PROJECT_TYPES` while the RPC's list differs.

---

## 5. Files delivered

| File | Kind |
|---|---|
| `src/lib/migrationReconciliation.ts` | new read-only engine |
| `src/lib/__tests__/migrationReconciliation.test.ts` | 16 tests |
| `scripts/reconcile-opening-receivables.mjs` | owner/CI dry-run CLI |
| `scripts/fixtures/opening-receivables-synthetic.json` | synthetic fixture (no client data) |
| `scripts/migration-simulation.mjs` | 100-booking PGlite simulation |
| `docs/migration/BOOQABLE_SOURCE_INVENTORY.md` | source inventory + gap register |
| `docs/migration/source-inventory.json` | machine-readable inventory |
| `docs/migration/OWNER_MIGRATION_CHECKLIST.md` | technical vs owner decisions |
| `docs/acceptance/DEEPSEEK-OPENING-BALANCE-RECONCILIATION.md` | this document |
| `package.json` | two new scripts: `test:migration-simulation`, `reconcile:opening-balances` |
| `PROGRESS.md` | session entry |

No migration was added. No production, staging or live database was touched. No
historical price was changed.

---

## 6. Release recommendation

**HOLD remains in force.** The correct statement is:

> The reconciliation engine, the dry-run report and a 100-booking simulation are
> proven on synthetic data. A real opening-balance reconciliation is blocked on a
> financial export that does not exist yet (O-01) and on owner decisions
> O-01…O-12.

Release requires all of: the financial export with manifest and checksums; a
real dry run with the accountant agreeing the control totals; every blocker
dispositioned; a backup and restore drill; Babin applying the migrations and
verifying production; and Babin explicitly lifting the HOLD (O-12).

---

## 7. Sign-off

| Role | Name | Date | Note |
|---|---|---|---|
| Lane author (DeepSeek) | agent | 15 Dec 2026 | Evidence above; no merge, no push to live, no HOLD change |
| Technical reviewer | | | |
| Owner | Babin | | Owner decisions O-01…O-12 |
| Accountant | | | Control totals and discrepancy dispositions |
