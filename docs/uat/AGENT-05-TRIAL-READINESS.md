# AGENT-05 — December 31 Operational & Trial Readiness Report

**Project:** Babin Rentals OS  
**Prepared:** 2026-12-25 (Kathmandu, NPT)  
**Author:** AGENT-05 (Staff Training, Operational Acceptance & Trial Readiness)  
**Branch:** `docs/agent-05-operational-readiness`  
**Target Trial Date:** 2026-12-31 (Internal Parallel Trial with Booqable as Master)  
**Production Status:** **HOLD** (`N-5` — production cutover is NOT authorized)

---

## 1. Independent Progress Measurements

*(Separated strictly into Documentation Readiness, Technical Verification, and Actual Human Acceptance — never conflated.)*

| Track | Progress | Status | Details |
|---|---:|---|---|
| **1. Documentation Readiness (Phase 1–3)** | **100%** | **COMPLETE** | 10 `AGENT-05-*.md` deliverables (training plan, 11 individual seat checklists + competency form, role manual, Nepali quick guide, 25 exercises + 12 walkthroughs, 11-seat matrix, checklists, Dec 31 runbook + schedule, emergency fallback, readiness report) |
| **2. Technical Verification (RC24 & Staging)** | **0%** | **BLOCKED / PENDING** | Waiting on Agent 1 certified RC24 SHA (`18/18` gates), staging migration reconciliation (`DEC-UAT2-10`), and Phase C `UAT-02` repairs |
| **3. Actual Human Acceptance (11 Staff Seats)** | **0 / 11 (0%)** | **PENDING** | 11 synthetic `TRAINING-*` placeholders assigned (`SEAT-04A/B/C` confirmed 3 separate Coordinators); **0** live trainings, **0** exercises executed (`0 PASS / 0 FAIL / 25 PENDING`), **0 / 11** genuine sign-offs |

| Gate / Milestone | Value | Notes |
|---|---|---|
| **Candidate SHA Used for Walkthroughs** | **NONE (Pending RC24)** | PR #716 lacks attached `Standard CI`; PR #717 failed `Standard CI` (`51700875632`) |
| **Dec 31 Operational Readiness Recommendation** | **`HOLD`** | Documentation & training kit ready; live trial requires RC24 certification, staging reconcile, and 11/11 genuine sign-offs |

---

## 2. Operational Blockers

1. **No Certified RC24 Candidate SHA:**
   - PR #716 (`rc24/canonical-integration`, `717c79aa1d3f9c3a15bad2448b064dd656421c7d`) has no attached `Standard CI` run.
   - PR #717 (`rc24/post-verification-repair`, `0a9c69840068f8ff35ae97e5d5feeb3d4c8af26c`) failed `Standard CI` (`51700875632`, 2 test failures) and carries a critical rupee-vs-paisa bug in `0380_sole_owner_purchase_self_approval.sql` (`5000000` vs `50000`).
2. **Staging Migration Reconciliation (`DEC-UAT2-10`):**
   - All 13 mandatory prerequisites remain open; duplicate migration prefixes (`0330`/`0331` vs `0368`/`0369`) must be reconciled before staging apply.
3. **Phase C `UAT-02` Repairs Pending (`WP-P0-1..6`, `WP-P1-1..4`, `WP-P2-1`):**
   - `DEC-UAT2-1` (`canRecordPayment` excludes Admin/Manager in `rbac.ts:730`), `DEC-UAT2-3`/`7` (delegated limits; `0330` Owner-only remains active fallback), `DEC-UAT2-5` (`set_setting` allow-list), `DEC-UAT2-8` (server-side 5-attempt/30-min lockout), `O-87` (cancellation fee Draft invoice billing), `O-88` (server-side pricing engine for floor bookings).
4. **Portable Off-Machine Backup Recovery Proof (`DEC-UAT2-10` #2):**
   - `DB-READINESS-01` proved local `C:`/`D:` restore, but portable off-machine restore proof is still open.
5. **Staff Training & 9/9 Sign-Offs (`0 / 9`):**
   - Live staging walkthroughs and 25 practical exercises cannot begin until RC24 is certified and deployed to staging.
6. **Pre-Trial Booqable Holds & Opening Balances (`T9-01`, `T9-02`):**
   - Current open Booqable holds must be refreshed before Dec 31 dual entry begins.

---

## 3. Owner Decisions / Confirmations Required

*(All 12 `UAT-02` policy decisions were approved by Babin Dulal on 2026-12-25 in `RULINGS-2026-12-25.md` / PR #718. Remaining operational confirmations needed from Owner/Manager:)*

1. **Confirm Real 9-Seat Staff Roster:** Provide actual names, shifts (day/night), and role assignments for `SEAT-01` through `SEAT-09` so individual staging & trial logins can be provisioned.
2. **Merge PR #718 (`docs/uat-02-policy-reconciliation`):** Land `RULINGS-2026-12-25.md` and `UAT-02` docs onto `main`.
3. **Confirm `twoStepAuthRequired` (`aal2` / `T1-17`) Timing:** Confirm whether MFA remains Off for the Dec 31 internal trial or specify the arming date.
4. **Authorize Reconciled Staging Migration Batch (`DEC-UAT2-10`):** Sign off after Agent 1/Agent 3/Agent 4 clear the 13 prerequisites.
5. **Hosted Supabase Auth Password Setting:** Verify hosted Auth minimum is set to `8` characters + complexity (`DEC-UAT2-8`).

---

## 4. Path from `HOLD` to `CONDITIONAL GO` (Dec 26–30)

To move from **`HOLD`** to **`CONDITIONAL GO`** for the **December 31, 2026** internal parallel trial:
1. Agent 1 certifies **RC24** with `18/18` green gates on an exact SHA.
2. Staging DB is reconciled & migrated (`DEC-UAT2-10`), `T9-02` Booqable holds are refreshed, and synthetic `SYN-*` + 9 named accounts are active.
3. Trainer & staff complete Tracks 1–4 + 25 practical exercises on the certified RC24 SHA (`0` open P0s).
4. **11 / 11 genuine staff sign-offs** are recorded in `AGENT-05-STAFF-ACCEPTANCE-MATRIX.md`.
5. Babin Dulal signs the Dec 31 Internal Trial Go authorization (with **Booqable remaining authoritative master** and **production cutover still HOLD**).

---

## 5. Phase 4 — Certified RC24 Execution Protocol (Queued Behind Agent 1)

Once Agent 1 posts the certified RC24 candidate SHA (`18/18` gates green) and staging is reconciled (`DEC-UAT2-10`):
1. **Role-Specific Walkthroughs:** Execute `W-01`–`W-12` (`AGENT-05-PRACTICAL-EXERCISES.md`) on staging (`klhmsrunqrdxjudyhnkm`) with synthetic `SYN-*` records.
2. **Positive & Negative Permission Verification:** Confirm all 9 role boundaries + Law 6 DOM/network zero-money checks + `0330` Owner-only reversal/deposit fallback.
3. **Evidence Capture:** Record exact candidate SHA, screenshots, and `PASS`/`FAIL` counts per exercise (zero fabricated passes).
4. **Live Training & Genuine Sign-Offs:** Train all 11 staff seats using `AGENT-05-INDIVIDUAL-SEAT-CHECKLISTS.md` and collect genuine trainer + staff sign-offs in `AGENT-05-STAFF-ACCEPTANCE-MATRIX.md` (`11 / 11`).
5. **Failure Reporting & Corrective Actions:** Log every failure as a `FB-` defect (`FLOOR_BUG_LIST_2027-01.md`), assign severity (`P0`/`P1`/`P2`) and owner, and re-verify before clearing Dec 31 launch.

---

## 6. Deliverable Index (`docs/uat/`)

| Deliverable | Path | Status |
|---|---|---|
| Staff Training Plan & Audit | `docs/uat/AGENT-05-STAFF-TRAINING-PLAN.md` | **COMPLETE** |
| 11-Seat Checklists & Competency Form | `docs/uat/AGENT-05-INDIVIDUAL-SEAT-CHECKLISTS.md` | **COMPLETE** |
| Role-Specific Training Manual (EN) | `docs/uat/AGENT-05-ROLE-TRAINING-MANUAL.md` | **COMPLETE** |
| Nepali Quick-Reference Guide (NE) | `docs/uat/AGENT-05-NEPALI-QUICK-GUIDE.md` | **COMPLETE** |
| 25 Practical Exercises & 12 Walkthroughs | `docs/uat/AGENT-05-PRACTICAL-EXERCISES.md` | **COMPLETE** |
| 11-Seat Staff Acceptance Matrix | `docs/uat/AGENT-05-STAFF-ACCEPTANCE-MATRIX.md` | **COMPLETE (`0/11` signed)** |
| Daily Operations & Floor Checklists | `docs/uat/AGENT-05-DAILY-OPERATIONS-CHECKLIST.md` | **COMPLETE** |
| Dec 31 Parallel Trial Runbook & Schedule | `docs/uat/AGENT-05-PARALLEL-TRIAL-RUNBOOK.md` | **COMPLETE** |
| Emergency Fallback Procedures | `docs/uat/AGENT-05-EMERGENCY-FALLBACK.md` | **COMPLETE** |
| Trial Readiness Report | `docs/uat/AGENT-05-TRIAL-READINESS.md` | **COMPLETE** |
