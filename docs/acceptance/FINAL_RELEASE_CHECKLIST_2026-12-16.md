# Babin Rentals OS — Final Release Acceptance Checklist & Handoff

**Date:** 16 December 2026 (Kathmandu)  
**Consolidated Candidate:** Draft PR #658 (`integration/r02-trial-candidate-20261216`)  
**Release Status:** **HOLD ACTIVE** — No merge to `main`, no live/staging DDL, no production deployment without explicit owner go/no-go.

---

## 1. Consolidated Release Checklist

| Track | Scope & Evidence | Status |
|---|---|---|
| **FINAL-01 CI Optimization** | `.github/workflows/ci.yml` narrowed PR & main `Upload coverage` artifacts to `.coverage-result.json` + `coverage/coverage-summary.json` (`retention-days: 3`) while preserving full `npm run test:coverage` execution and thresholds; local runner retains full `coverage/` + `artifacts/coverage-runs/`. `babin-rentals-os/actions/artifacts` has `total_count: 0`; account-wide cache is 10.3 GB (`7` caches). | **Code Ready** (account quota reset/billing requires owner) |
| **FINAL-02 UI/UX Skin** | Universal adjustable `DataTable` + `useTablePreferences.ts` (72–640 px pointer/keyboard resize, `compact`/`standard`/`comfortable` density, mandatory-column-safe visibility, reset, PII-free `localStorage`). `tableId` wired into `DataTableShell` for `RentalsList`, `Inventory`, `Clients`, `Payments`, and `Expenses`. Collapsible `Sidebar` verified (`challenger.m1.stress.test.tsx`). | **Unit/Contrast Verified** (live multi-viewport Playwright screenshots pending local Playwright/hosted runner) |
| **FINAL-03 Real PG17** | Mac mini has no `initdb`/`pg_ctl`/`psql`/`postgres` installed; `BABIN-WIN-01` is online (Windows X64). `0301` race probe previously passed 4/4 on Windows PG17 (`#642`). | **Blocked on PG17 Host** (requires Windows/PG17 run on `#658` HEAD) |
| **FINAL-04 Security Re-Audit** | Audited `0293–0303`: repaired `0298` (`(value #>> '{}')::boolean`, JWT caller role, `auth_can_view_money()` before booking lookup/state disclosure, `token_hash`/`requester_auth_uid`/`created_by`, `0271` revoke preserved, `paymentHoldEnabled` registered in `0293`/`settingsStore`/`settingsRegistry`); omitted conflicting `0299` so `main`'s `20261125150654_cancellation_branch_boundary.sql` (34/34 PASS) stays intact; repaired `0300` (`evidence_references` join, valid `audit_events` enums, atomic `max_accesses` redemption, role+branch scope). Added 9 PGlite security tests in `scripts/test-phase3-security.mjs`. | **PGlite Verified (9/9 + 304/304)** (hosted JWT/Storage signed-URL acceptance still required) |
| **FINAL-05 Open PR Triage** | Audited all 8 separate open PRs (see §2) and 14 consolidated PRs (`#655`, `#656`, `#653`, `#652`, `#651`, `#650`, `#648`, `#647`, `#646`, `#644`, `#643`, `#642`, `#636`, `#634`). | **Complete** |
| **FINAL-06 Booqable Recon** | Integrated `#653` reconciliation engine (`16/16`), opening-receivable dry run (`3862099920b059de`, Rs 600.00 outstanding, Rs 5,000.00 deposit liability separate), and 100-booking PGlite simulation (`9/9`). See `docs/migration/BOOQABLE_SOURCE_INVENTORY.md` & `OWNER_MIGRATION_CHECKLIST.md`. | **Dry-Run Verified** (blocked on authoritative Booqable export & control totals) |
| **FINAL-07 Full Gates** | Exact-head verification on PR #658: all 19+ automated local gates green. | **Local Gates Green** |

---

## 2. Classification of the 8 Separate Open PRs

| PR | Head | Files | Classification | Rationale & Action |
|---|---|---|---|---|
| **#649** | `b9c90839` | 5 | **Safe to defer** | Fleet intelligence pilot killswitch & drawer wiring; not required for internal counter trial. |
| **#645** | `396cf535` | 1 | **Documentation only** | Single-file `docs/acceptance/NEMOTRON-SECURITY-VERIFICATION.md` report. |
| **#640** | `843c05df` | 100 | **Requires repair / superseded** | `CONFLICTING` with `main`; mixes security evidence with 99 other files (`#645` holds the clean report; `#658` holds repaired `0298`/`0300`). |
| **#639** | `e37ed160` | 16 | **Already incorporated (partial) / Safe to defer** | `restore-sandbox-drill.*` already on `main`/`#658`; `cutover-rehearsal.mjs` & runbooks belong to Stage 3 cutover rehearsal. |
| **#637** | `a17422fd` | 1 | **Documentation only** | Marks `0295` applied to staging and live in `MIGRATION_LEDGER.md` (owner to verify against live ledger before merge). |
| **#633** | `da004c16` | 2 | **Safe to defer (cutover-gated)** | `live-sample-catalogue-cleanup.sql` — execute only on owner-authorized Stage 3.2 cutover before Booqable import. |
| **#574** | `e9bd72b7` | 26 | **Safe to defer** | Centralized sticker print history & staff queue; separate from trial-critical direct QR/URL printing (`#646`). |
| **#569** | `534d5569` | 58 | **Already incorporated** | T11/T12 cards, prompts, and Skin comparison docs were already carried into `main`/`#658` via `#656`. |

---

## 3. Staff Training Instructions (Internal Trial)

1. **Counter Loop (Coordinator / Manager / Accounts / Warehouse):**
   - **Quote → Booking:** Select client (or create with verified phone), verify dates & branch, add serialized/quantity gear (`AddItemPanel`), confirm itemized PDF quote totals match screen.
   - **Approvals:** Damage charges (`0303`) or Owner-routed extensions stay `Pending Approval` if declined with reason until a corrected charge is approved.
   - **Pack → Handover → Return → Reset:** Scan/pick units once (`0301` prevents double-pickup); capture damage photos + signature/refusal on return; money-blind roles (`Warehouse`, `Technician`, `Driver`) never see prices/balances.
   - **Payments & Close:** Record cash/bank payments against issued invoices; deposits stay liabilities (never reduce Outstanding); complete Daily Close (`Accounts`/`Manager`/`Owner`/`Admin`).
2. **Parallel Trial Rule:** Booqable remains the authoritative booking/financial ledger during the 31 Dec – 30 Jan parallel trial. Staff log any OS discrepancy daily at **20:00 NPT** (booking ref + expected vs actual, no client PII in chat).

---

## 4. Rollback & Emergency Fallback Procedures

1. **Live Authority Fallback:** If any stock collision, money discrepancy, or critical screen failure occurs during trial or cutover, **halt OS authority immediately** and continue all bookings/invoicing in **Booqable**.
2. **Database Rollback (N-5):** Never run `supabase db reset` or ad-hoc DDL on production. Before any staging/live migration apply, capture a full `pg_dump` backup (`OWNER_PRODUCTION_BACKUP_CHECKLIST.md`) with SHA-256 checksum and off-device copy, and verify `npm run check:dump` + `npm run test:restore-drill` (`restore-sandbox-drill.mjs`).
3. **Migration Hold:** Migrations `0293–0294`, `0296–0298`, `0300–0303` are verified in PGlite (`304/304`) and **NOT APPLIED** to staging or production. Apply only in numeric order after backup and explicit owner sign-off.

---

## 5. Remaining Blockers & Owner Decisions Required

1. **GitHub Billing / Artifact & Playwright Quota:** Clear/resolve account-level billing & artifact storage limit so `Upload coverage` and `Playwright disposable cloud auth` can execute.
2. **Authoritative Booqable Financial Export:** Provide real Booqable export + accountant opening-receivable/deposit control totals (`#653` / `#546`).
3. **PostgreSQL 17 & Multi-Device Browser Run:** Authorize running `BABIN_PICKUP_RACE_LOCAL=1` on `BABIN-WIN-01` (PG17) and physical iPad/phone walkthroughs.
4. **Go / No-Go & N-5 Apply:** Explicit owner approval required before merging `#658`, applying `0293–0303` to staging/live, or lifting the release **HOLD**.
