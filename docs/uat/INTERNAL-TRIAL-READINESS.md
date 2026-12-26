# INTERNAL-TRIAL-READINESS — Dec 31, 2026 Internal Trial Gate Report

**Task:** `UAT-01` — Internal Trial Acceptance Preparation  
**Prepared:** 2026-12-25 (Kathmandu, NPT · 6 days to Dec 31 internal launch)  
**Overall Preparation Status:** **UAT PACKAGE READY — EXECUTION PENDING VERIFIED RC24 CANDIDATE**  
**Production Release / Cutover Status:** **HOLD** *(Booqable remains master & tax ledger until Day X, 2027-01-31)*  
**Compliance Statement:** Zero application code modified. Zero interference with RC24 CI or `DB-READINESS-01` backups. Zero hosted database or Booqable mutations. Synthetic data only.

---

## 1. Executive Summary

All UAT preparation artifacts for the **December 31, 2026 internal trial** are complete and ready to execute the moment the verified **RC24** candidate is delivered and deployed to isolated staging (`klhmsrunqrdxjudyhnkm`):

1. **`UAT-MASTER-CHECKLIST.md`** — 78 structured end-to-end test cases + §2.8 exact rupee check + synthetic `SYN-*` dataset + daily opening/shift-handover/closing checklists + EN/NE bug-report template.
2. **`ROLE-ACCEPTANCE-MATRIX.md`** — All 9 system roles (+ Anonymous), Law 6 financial visibility matrix, `nav.ts` route guards, approval ladder (`0330` / `0331`), per-role scripts, and **8 code/doc discrepancies flagged**.
3. **`REAL-DEVICE-TEST-PLAN.md`** — Exact `src/lib/breakpoints.ts` matrix (`360/375/390`, `800/820/1194`, `1280/1440/1920`), touch floors (`≥56px`/`≥44px`), network/offline fail-closed tests, and 8-point Krug screen check.
4. **`STAFF-TRAINING-PLAN.md`** — Audit of all 7 existing training/SOP docs, updated 3-track training schedule (Dec 26–30), updated EN/NE printable quick cards reflecting Dec 20–23 rulings, attendance sign-off log.
5. **`INTERNAL-TRIAL-READINESS.md`** — This gate report, RC24 entry criteria, missing acceptance criteria, owner decisions required, and rollback plan.

---

## 2. Current Verified Repository Baseline (as of 2026-12-25)

*Measured strictly from repository files on `main` (`36784b1cb`); no fresh CI/gates run in this read-only prep task so RC24 CI is not disturbed.*

| Area | Current State | Source |
|---|---|---|
| **RC24 Candidate** | **Not yet present in this repo** (latest acceptance checklists are `RC-13`, `RC-14`, `RC-16`) | `git log`, `docs/release/`, `docs/acceptance/` |
| **Latest Structural Completion** | Backend `119/119 (100%)` · DB-only routes `60/74` · DB enforcement `9/9` · Permissions `90/90` · Lifecycle `130/130 (100%)` · Overall `≈ 96%` *(recorded 2026-12-23)* | `PROGRESS.md` (`npm run completion`) |
| **Latest Recorded Gates** | `9,229 / 9,229` unit & coverage tests PASS · `330 / 330` PGlite migrations PASS · `18 / 18` gates PASS *(2026-12-23)* | `PROGRESS.md` |
| **Migrations Pending Apply (`N-5`)** | Next free number **`0332`**. Migrations **`0321–0331`** (incl. `0325` collateral scope, `0328` floor cost/ID guards, `0329` backend security hardening, `0330` Owner-only reversal/deposit release, `0331` Manager approvals standard default) are **written, NOT applied** to staging or live | `docs/plans/MIGRATION_LEDGER.md` |
| **DB Backup & Recovery (`DB-READINESS-01`)** | **PASS / CLOSED** on `2026-12-25` — fresh encrypted backup (`2026-12-24T22-51-38Z`) mirrored to `D:` & `C:`, isolated PG17 restore drill verified, scheduled task `BabinRentals-DB-Backup-6H` registered | `docs/db-readiness/DB-READINESS-01.md` |
| **Staging Drift Baseline** | Previously missing `0296–0304`, `0306–0319` (`damage_findings_v.declined_at`, `settings.revision`) and holding un-reconciled `0322` | `docs/verification/P0_TRIAL_REPAIR_2026-12-20.md` |
| **Production Launch / Cutover** | **HOLD** — Booqable remains authoritative master & tax ledger | `docs/CURRENT_STATE.md`, `R-1212.5` |

---

## 3. RC24 Entry Gate Checklist (Must Clear Before UAT Starts)

| # | Entry Gate | Owner | Status |
|---|---|---|---|
| **G-RC24-1** | Verified **RC24** commit SHA posted with green `Standard CI` / `npm run gates` (`18/18` PASS on exact SHA) | Release / CI | `WAITING ON RC24` |
| **G-RC24-2** | RC24 deployed to staging review URL (or confirmed local build targeting `klhmsrunqrdxjudyhnkm`) | Release / Owner | `WAITING ON RC24` |
| **G-RC24-3** | Staging DB migration reconciliation completed (backup first per `N-5`, apply approved sequence through `0331`, reload PostgREST schema cache) | Owner | `PENDING` |
| **G-RC24-4** | Hosted Supabase Auth password minimum updated to **8 characters** (with 4 classes `lower_upper_letters_digits_symbols`, no periodic expiry, per `DEC-UAT2-8` / `R-1225.8` / `supabase/config.toml`, superseding `DOC-OD-12`) in dashboard — `config.toml` only governs local stack | Owner | `PENDING` |
| **G-RC24-5** | Edge Function `ALLOWED_ORIGINS` secret configured and `client-unsubscribe` deployed before frontend (`R-1220.8`, `R-1220.10`) | Owner | `PENDING` |
| **G-RC24-6** | All 9 synthetic staging role accounts provisioned (`uat-<role>@babinrentals.test`) + synthetic `SYN-*` dataset loaded | Owner / UAT Lead | `PENDING` |
| **G-RC24-7** | Current open Booqable holds refreshed (`T9-02`) before real parallel-run bookings start on Dec 31 | Owner / Desk | `PENDING` |
| **G-RC24-8** | Confirm `DB-READINESS-01` backup files and scheduled task untouched | Owner | `READY` |

---

## 4. Missing Acceptance Criteria (Cannot Pass Until Verified on RC24 + Staging)

| # | Gap / Missing Evidence | Impact | Required Proof to Close |
|---|---|---|---|
| **MAC-1** | **Hosted Supabase Auth / PostgREST / Storage / Realtime acceptance** | High | Execute `UAT-MASTER-CHECKLIST.md` Suites A–E against live staging (`klhmsrunqrdxjudyhnkm`), not mock mode |
| **MAC-2** | **Real-browser & physical-device evidence** | High | Complete `REAL-DEVICE-TEST-PLAN.md` on iPhone 17 Pro (`390px`), Android (`360px`), M4 iPad Pro (`1194px`), Counter PC (`1280/1920px`) |
| **MAC-3** | **Today cockpit live metrics (`OS-BUG-03` follow-up)** | High | `P0_TRIAL_REPAIR_2026-12-20.md` §5 flagged hardcoded figures in `roleTasks.ts` for Coordinator/Accounts/Owner/Manager/Warehouse — verify RC24 displays **real DB figures or honest "Unavailable"** |
| **MAC-4** | **`OS-BUG-01` (Confirm & Next sticky footer) & `OS-BUG-02` (Quick Create Client idempotency) live capture** | High | Verify on RC24 staging with real network latency and double-tap tests |
| **MAC-5** | **Case-insensitive / trimmed duplicate serial test** | Medium | Verify whether `" uat-fx6-001 "` is rejected or normalized alongside exact duplicate `UAT-FX6-001` (`UAT-D03`) |
| **MAC-6** | **Hosted `0301` concurrent pickup race probe** | Medium | Verify Windows PG17 `BABIN_PICKUP_RACE_LOCAL=1` receipt matches RC24 HEAD (see `FINAL_RELEASE_CHECKLIST_2026-12-16.md` FINAL-03) |
| **MAC-7** | **Staff training sign-offs (all 9 seats incl. night shift & Driver)** | High | Complete `STAFF-TRAINING-PLAN.md` §6 (`0/9` completed today) |
| **MAC-8** | **Authoritative Booqable export & opening balance control totals** | High (for Day X) | Required for `T9-01` / `T9-03` reconciliation (`#653` / `#546`) |
| **MAC-9** | **Multi-user `aal2` / two-step MFA enforcement acceptance** | Medium | Verify whether `twoStepAuthRequired` remains intentionally Off for Dec 31 or when Owner arms Phase B (`T1-17`) |
| **MAC-10** | **Hosted Nepali activation (`T6`) & Email DNS deliverability (`T5`)** | Low for Phase 1 / High for Feb 18 | Confirm English-only UI for Dec 31 internal launch (`STAFF_TRAINING_PHASE1.md`) |

---

## 5. Owner Decisions & Clarifications Required Before Dec 31 Trial

| # | Decision / Question | Context & Sources | Impact on Trial |
|---|---|---|---|
| **DEC-1** | **Should `Admin` and `Manager` be able to record payments (`payment.record`)?** | `PERMISSIONS.md` §4.6 says `C+ · Accounts`; `src/lib/rbac.ts:730` (`canRecordPayment`) admits **Owner · Coordinator · Accounts only** | Blocks Manager/Admin desk backup if unintended |
| **DEC-2** | **Handover payment gate: soft-warn release OR Accounts/Manager clearance?** | `PERMISSIONS.md` §6.1 says *"Any staff — warning shown, release allowed"*; `COUNTER_DUAL_ENTRY_TRIAL_RUNBOOK.md` (24 Nov) says Warehouse cannot self-certify unpaid handovers | Defines morning 6 AM Warehouse SOP |
| **DEC-3** | **Keep `payment.reverse` & `deposit.release` Owner-only (`0330` / `R-1220.5`) for Dec 31?** | Currently narrowed to **Owner only** until approval limits are configured (`O-86` / `OS-035`). Owner must sign off every reversal and deposit refund during trial unless limits are set | Operational bottleneck check for Babin |
| **DEC-4** | **`O-87` — Cancellation fee billing** | `cancelRental` writes fee in reason text only (no invoice line / VAT / ledger row). Options: Draft invoice line (⭐), separate invoice, or manual for trial (`OPEN_DECISIONS.md`) | Affects parallel-run Booqable invoice matching |
| **DEC-5** | **`O-88` — Floor-staff bookings ignoring tiered pricing** | Money-blind `create_booking` uses `daily_rate × days`, ignoring pricing structures (`0160`/`0168`). Options: block tiered products for floor (⭐ for trial), port engine, or flag for re-quote | Prevents wrong-price bookings by Warehouse |
| **DEC-6** | **Verify `DB-READINESS-01` vs `PROGRESS.md` row count wording** | `docs/db-readiness/DB-READINESS-01.md` states `187 public tables (1,103 total rows)` while `PROGRESS.md` 2026-12-25 entry states `0/0 clients/bookings/payments` | Confirm expected pre-trial empty transaction tables vs populated catalogue/seed before launch |
| **DEC-7** | **Confirm `O-85` provisional thresholds** | Expense `Rs 25,000`, Purchase `Rs 50,000`, Maintenance `Rs 25,000`, Damage/Write-off `Rs 25,000` (`R-1220.4`) | Locks Manager vs Owner escalation during trial |
| **DEC-8** | **Authorize staging migration apply batch & `N-5` order** | Confirm exact approved migration list (`0293–0331`) + `0302` stays held out (`O-59`) + `0291` skipped on live (`O-60`) | Required to unblock Gate `G-RC24-3` |
| **DEC-9** | **Confirm `twoStepAuthRequired` (`T1-17`) timing** | Currently Off (`R-1220.13`); confirm Off for Dec 31 internal launch or specify arm date | Avoids locking out trial staff |

---

## 6. Risk Register & Rollback / Stop-the-Line Protocol

| Risk | Likelihood | Impact | Mitigation / Fallback |
|---|---|---|---|
| **RC24 arrives late / after Dec 28** | Medium | High (compresses UAT + training) | Prioritize Suite A, Law 6 checks (Suite E/Role Matrix), §2.8 money check, and `UAT-D01..D06` first; defer `P2` items to Jan list |
| **Double booking between Booqable & OS** | Medium | **Critical (P0)** | `T9-02` daily holds refresh (`07:00 NPT`) + **Booqable remains master** until Day X (`R-1212.5`) |
| **Money figure leaks to floor role** | Low | **Critical (P0)** | Immediate stop-the-line for affected screen; keep floor on Booqable printouts until fixed + re-verified on staging |
| **Staging schema lag causes false UAT failures** | High (if unapplied) | High | Gate `G-RC24-3` blocks UAT start until migration ledger matches RC24 and PostgREST reloads schema |
| **Staff revert to shared logins** | Medium | Medium | Enforce named accounts + 4-digit PIN switch (`O-18`) during Track 1–3 training sign-off |

### Emergency Stop-the-Line & Rollback Rule
1. **If any P0 defect occurs during the Dec 31 internal trial:** immediately pause OS entry for that workflow, notify Babin **within 30 minutes**, and continue all client operations in **Booqable** (zero downtime for clients!).
2. **Database rollback (`N-5`):** never run `supabase db reset` or ad-hoc destructive DDL on production. Use the verified `DB-READINESS-01` backups and standalone `supabase/rollbacks/*_revert.sql` scripts only with explicit Owner approval.
3. **Recovery target:** `DB-READINESS-01` verified isolated PG17 restore well inside the 60-minute RTO.

---

## 7. Trial & Cutover Timeline Alignment (`R-1212.1–8`, `R-25.7`)

```mermaid
flowchart LR
    A["2026-12-25<br/>UAT-01 Prep Done"] --> B["2026-12-26..30<br/>RC24 UAT & Staff Training"]
    B --> C["2026-12-31<br/>Internal Launch<br/>(Parallel Run Starts)"]
    C --> D["2027-01-01..29<br/>Dual Entry + 20:00 NPT Recon<br/>(14-Day Zero-Variance Streak)"]
    D --> E["2027-01-10<br/>Device Day (R-1212.8)"]
    D --> F["2027-01-15<br/>Booqable Notice Check"]
    F --> G["2027-01-29<br/>Go / No-Go Decision"]
    G --> H["2027-01-31<br/>Day X (OS-Only New Rentals)<br/>(Max slip: 2027-02-14)"]
    H --> I["2027-02-17..18<br/>Booqable Closeout & Non-Renewal<br/>+ Public Launch"]
```

---

## 8. Formal Trial Readiness Sign-Off

| Role | Name / Initials | Decision (`READY` / `HOLD` / `NO-GO`) | Date (NPT) | Notes |
|---|---|---|---|---|
| **UAT Preparation (`UAT-01`)** | `Antigravity` | **PREPARED** *(execution pending RC24)* | `2026-12-25` | 5 deliverables in `docs/uat/` |
| **Release / CI (`RC24`)** | `________________` | `PENDING RC24` | `____-__-__` | Exact SHA + `18/18` green |
| **Accounts Lead** | `________________` | `PENDING` | `____-__-__` | §2.8 math + tax/deposit rules |
| **Owner (`Babin Dulal`)** | `________________` | `HOLD / PENDING` | `____-__-__` | Authorize Dec 31 internal launch |
