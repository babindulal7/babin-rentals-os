# T9 — Booqable cutover

**Goal:** move the business from Booqable to the OS without a double booking or a lost rupee, and
let Booqable lapse at its 18 Feb 2027 renewal (R-08.5). **Lane A · Codex-1 + Babin + staff.** Rulings: S7, S8, S9, D20, D28; B4, B5, B45, B49 (27 Oct); 19 Aug
money ruling (imported history keeps Booqable's figures; new bookings use the OS's whole-rupee
model); 1 Sep bridge rulings (the OS is the terminal system).

**Exit (G9 and switch-off):** OS holds every client, product, bundle and pricing rule from Booqable;
open Booqable rentals block availability in the OS until they end; the 14-day record of zero difference (R-25.7); from
day X every new rental is in the OS; by Wed 17 Feb 2027 (R-1212.4) the last Booqable rental is closed or moved into the OS and its data
archived; Booqable is not renewed on 18 Feb 2027 (R-08.5). The day Babin chooses to cancel is still open (O-43).

**20 Nov 2026 owner launch-scope ruling:** Phase 1 go/no-go depends on staged desk/manual-entry and floor workflows, P0 security, financial integrity, backup/recovery and staff readiness. Physical iPad, Bluetooth/barcode scanner, camera-scanning, counter/label-printer integration and native share-sheet device acceptance are **Phase 2 after live**. Never claim those hardware features verified in Phase 1 or use their missing purchase/session as a production-launch blocker; retain `acceptance_pending`/`todo` until post-launch receipts. This does **not** waive hosted staging, user-auth, record accuracy, core custody evidence or paper-invoice handling requirements.

**12 Dec 2026 (R-1212.8):** device day is **Sun 10 Jan 2027 (26 Poush)**, before Day X, so staff test on real devices during the test month. The move of device day to Phase 2 is withdrawn. This sets the day only; it does not make hardware acceptance a go/no-go condition.


**Order of days:**

```
31 Dec 2026 internal launch (R-1212.1) ─▶ test month 31 Dec–31 Jan (Booqable wins until X, R-1212.5)
   ─▶ M4 10 Jan device day (R-1212.8) ─ import + holds live ─▶ 15 Jan notice terms read (R-1212.3)
   ─▶ go/no-go 29 Jan ─▶ X = Sun 31 Jan 2027 (17 Magh 2083), per R-08.4, open under O-45(a) (one slip, to 14 Feb at the latest, R-1212.2): OS-only for new rentals,
   Booqable online booking stops (R-08.8); public online booking opens at the 18 Feb 2027 launch (R-08.7)
   ─▶ run-off: open Booqable rentals end in Booqable (holds keep the OS honest)
   ─▶ Wed 17 Feb 2027 (5 Falgun): every open Booqable rental closed or moved into the OS (R-1212.4)
   ─▶ 18 Feb 2027 (6 Falgun): Booqable not renewed (R-08.5); plan as if access ends that day (R-1212.4)
```

---

### T9-01 · Bring the catalogue and clients across            status: acceptance_pending — read-only M01–M04 follow-up in draft; unresolved evidence gate flagged in review PR #313; prior implementation claim retained for audit: — PR #195 merged, PR #288 merged (Booqable catalogue and clients reconciled with match report and 20/20 pricing parity) · size: M · lane A
**What** — From Booqable exports (CSV/API, read-only): clients created or changed since the earlier
import, products, bundles (and the kit-style products that are bundles — 18 Aug), **pricing
structures** ("Babin Daily", "Days wise discount", "Rental Rate Card", … — 0160) and the **four
seasonal rules** (SUMMER25, New Year, Christmas ×2) **with their end dates** so they expire on their
own (D20). Dry run first; a match report (new / updated / unchanged / conflict) for Babin to
approve; then load through the existing import centres and pricing tables on staging, then live.
Imported history keeps Booqable's figures (19 Aug ruling). **Product photos are not imported** (B45) —
the official photos Babin picks (B49) go in through T7-02. **Record each product's Booqable id and store
slug** in `external_refs` (0040) so old store links keep working (T7-17).
**Why** — S7; D20; B45, B4.
**Where** — `src/modules/clients/ImportCenter`, `src/modules/inventory/ProductsImportCenter.tsx`,
`src/lib/clientImport.ts`, `src/lib/productImport.ts`, `pricing_rulesets` / pricing structure tables.
**Database** — data, through the app's import paths (no raw SQL on live).
**Build notes** — read the export → preview with a result per row → commit once
per batch; rejected rows are listed with the reason; a failed batch leaves nothing half-loaded.
**Done when** — counts reconcile with Booqable (clients, products, bundles, structures); a sample of
20 products prices the same 3-day quote in both systems (allowing the known rounding difference).
**Evidence / PR** — `lane-a/T9-01-real-orders-reconciliation-20261123`: real DB reconciliation via PGlite against 70 DB products and 40 DB clients (266 migrations); 193 New Products, 4 Updated Products (rate differences flagged), 66 OS-only products; 324 New Clients, 1 Updated Client, 39 OS-only clients; 9 pricing structures; 4 seasonal rulesets; 20 genuine customer orders from Booqable backup (spanning 1-day, 2-day, 3-day [8x], and 4-5 day rentals) verified against Babin Rentals OS pricing pipeline with 0 paisa variance; empirical proof of Law 5 deposit liability segregation; exceptions exported to `docs/verification/booqable_migration_exceptions.csv`; match reports at `docs/verification/T9-01_BOOQABLE_CATALOGUE_MATCH_REPORT_2026-11-23.md` and `2026-11-22.md`.
**Needs** — Batch 1 live; T3-09.

### T9-02 · Booqable rentals block the OS calendar            status: done · PR #202 merged; migration 0261 (external_holds table, GiST exclusion, mutual conflict trigger, capacity accounting, staff sync RPC), lifecycle step L98, and client external holds model verified [docs/verification/T9-02_EXTERNAL_HOLDS_PREVENTION_ACCEPTANCE_2026-11-22.md] · size: M · lane A
**What** — Import every **open and upcoming** Booqable booking (reserved or started) as a read-only
**external hold** in the OS: product (and serial where Booqable has one), from/to, Booqable number.
Holds block availability exactly like a reservation, show a neutral "Held in Booqable #831" chip
(icon + text — not gold, which is reserved for external gear), cannot be packed or invoiced in the
OS, and disappear when the Booqable booking ends. Refresh
**daily** (07:00 ⭐) from the trial start until the last Booqable rental is closed.
**Why** — Without this the OS will rent out a camera Booqable has already promised — the biggest
cutover risk (PLAN §7).
**Where** — new migration, `src/lib/availability.ts`, Calendar, New Rental availability, a small
import script run on a schedule.
**Database** — migration (claim number): `external_holds` + inclusion in the availability/GiST
check; lifecycle step "an external hold blocks a reservation on the same unit and dates".
**Done when** — a camera on an open Booqable rental shows as unavailable in the OS for those dates;
the hold vanishes the day after its Booqable return.
**Needs** — T9-01.

### T9-03 · The trial            status: doing — reconciliation sheet prepared, trial prerequisites pending · size: M · Babin + staff + lane A support
> **Answered 7 Dec 2026 (O-37 A, R-7.12):** the run starts on launch day, 31 Dec 2026, and runs one month (R-24.1, R-25.1). Booqable is frozen read-only only after 14 consecutive days of zero financial and inventory discrepancy, with written sign-off from Babin and the accountant (R-25.7). The dates below are changed to match. Day X stays 1 Feb until O-40 is answered.

**What** — **31 Dec 2026–31 Jan 2027 (16 Poush–17 Magh 2083), the side-by-side run (R-1212.1).** Every real job is entered in Booqable (still
the master) **and** in the OS, by the person who would normally do it, on their own device and
account (T1-13). Each evening: a reconcile sheet — bookings created, picked up, returned, money
received, deposits — Booqable vs OS, with differences explained, after 20:00 (R-25.2). The OS side comes from [T9_NIGHTLY_RECONCILE.sql](../verification/T9_NIGHTLY_RECONCILE.sql). Defects become cards the same day.
**Why** — S7.
**Where** — [Trial reconciliation sheet](../verification/TRIAL_2027-01-11.md)
(one row per day, from 31 Dec 2026).
**Database** — live, through the app.
**Done when** — 14 days in a row match to the rupee with no booking or inventory difference, signed off by Babin and the accountant (R-25.7).
**Needs** — G1–G8 met on staging; T9-01, T9-02; staff trained (T9-07). All before the run starts on 31 Dec.

### T9-04 · Go / no-go            status: todo · size: S · Babin
**What** — **29 Jan 2027 (15 Magh).** Babin goes through PLAN §1 (G1–G10) with the evidence links.
Any "no" moves X once, to Sun 14 Feb 2027 (2 Falgun) at the latest (R-1212.2).
**Done when** — decision recorded in `RULINGS-<date>.md`.
**Needs** — T9-03.

### T9-05 · Day X            status: todo · size: S · Babin + staff + lane A
**What** — **Sun 31 Jan 2027 (17 Magh 2083)**, per R-08.4. From opening: every new rental in the OS only; staff stop creating orders in Booqable, and Booqable's online booking is turned off (R-08.8). Booqable stays open for the run-off only.
The public site moves to the coordinated launch on Thu 18 Feb 2027 (R-08.7): `book.babinrentals.com` (T7-11) and the client portal live, and the WhatsApp message to frequent online clients with the new link (runbook Phase 3). Online booking is off between 31 Jan and 18 Feb (R-08.8). From 18 Feb the company website stays on `babinrentals.com` and only booking links redirect to `book.babinrentals.com` (R-1212.6, 12 Nov UL-01); the whole-root redirect (O-1, B5) is superseded.
**Done when** — no new Booqable order is created after X (checked daily in Booqable's list), and the Booqable online store stays off until 18 Feb (R-08.8).
**Needs** — T9-04 "go"; T7-10.

### T9-06 · Run-off            status: todo · size: S · staff
**What** — Open Booqable rentals are returned and closed **in Booqable**; their OS holds (T9-02)
expire as they end. Payments for those rentals are recorded in Booqable. A short list on Today shows
"Booqable rentals still out: N" until zero.
**Done when** — N = 0 by Wed 17 Feb 2027 (5 Falgun): every open rental closed in Booqable or moved into the OS (R-1212.4).
**Needs** — T9-05.

### T9-07 · Staff training            status: acceptance_pending — PR #199 merged; Phase 1 desk/manual floor training pending; Phase 1 sheets in `docs/plans/evidence/STAFF_TRAINING_PHASE1.md`, physical iPad/scanner session moved to Phase 2 after live · size: S · Babin + lane A
**What** — Before the trial, train **floor** (manual lookup/ticks, Pack, Handover, Return, Reset, required photos/signatures and damage handling), **desk** (new rental, re-book, requests, payments, deposits, paper invoice references), **accounts** (payments, refunds, daily closing, VAT register, TDS), with English/Nepali cheat sheets. Real iPad/scanner/printer workflows have a separate **Phase 2 after-live** training session.
**Phase 1 done when** — required staff have rehearsed core desktop/manual workflows and authenticated as their own staging roles; keep physical device acceptance tracked separately for Phase 2.
**Needs** — T1-13; screens done on staging.

### T9-08 · Archive Booqable, then cancel            status: todo · size: S · Babin + lane A
**What** — After the run-off: export everything from Booqable (orders, customers, products, invoices,
quotes, contracts as PDF, payments, reports) to Babin's Drive and record the export date and file
list. Check Booqable's notice terms for not renewing in Account & billing **by 15 Jan 2027** (R-1212.3).
**Ruling 8 Dec 2026 (R-08.1 to R-08.7, `RULINGS-2026-12-08.md`):** Booqable is not cut over. Both apps run
for one month as a test, and Booqable keeps running after Day X for the run-off. Booqable is not renewed on
18 Feb 2027. Until billing is checked, plan as if access ends that day; every open rental is closed or moved by
Wed 17 Feb (R-1212.4, `RULINGS-2026-12-12.md`). The 10 Mar date and the 20 Mar renewal in the earlier text are
withdrawn. From the 18 Feb launch the company website stays on `babinrentals.com`; only booking links redirect (R-1212.6). Which day Babin cancels Booqable is still open (O-43).
**Why** — S8; Law 3 spirit (history kept).
**Done when** — archive files listed in `docs/live/BOOQABLE_ARCHIVE_<date>.md`; non-renewal
confirmation saved in Account & billing; the root domain no longer shows the Booqable store.
**Needs** — T9-06.

### T9-09 · Usability test rounds            status: doing — desktop rehearsal protocol and U1–U12 task sheet prepared at docs/verification/T9-09_USABILITY_TEST_ROUNDS_PROTOCOL_2026-11-23.md · size: S each · Babin + staff
**What** — Watch three staff use the app on staging and fix what trips them, following
`docs/USABILITY_TESTS.md` §2–§3: three people per round (floor, desk, someone new), about 45 minutes
each, task cards U1–U12, a score sheet, and a same-day ranking of the ten worst problems. Rounds:
**desktop/manual staging rehearsal before trial** (no physical scanner/iPad requirement), **during the trial Wed 20 Jan (6 Magh)** ⭐, then **the first Sunday of each month, 11:00–13:00** ⭐. Physical iPad/scanner device day is rescheduled to Phase 2 after live. Claude prepares the task cards with real staging booking
numbers before each round and turns the ranked list into cards at the next check-in.
**Why** — R-39 counts taps but cannot see hesitation, wrong units or false "saved"; L10.
**Done when** — each round leaves `docs/verification/USABILITY_<date>.md` (problems ranked, decisions,
participants as P1/P2/P3 — no names); the top three problems of a round are fixed or carded before the
next round.
**Needs** — T1-02 (staging), T1-05 (role accounts), test bookings on staging.
