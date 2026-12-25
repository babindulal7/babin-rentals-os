# AGENT-05 — Staff Training Plan & Documentation Audit

**Project:** Babin Rentals OS  
**Agent:** AGENT-05 (Staff Training, Operational Acceptance & Trial Readiness)  
**Prepared:** 2026-12-25 (Kathmandu, NPT)  
**Target Training Window:** 2026-12-26 to 2026-12-30 *(ahead of 2026-12-31 internal parallel trial)*  
**Authoritative System During Trial:** **Booqable** remains the authoritative booking and tax ledger throughout the internal trial (`R-25.2`, `RULINGS-2026-12-25.md`).  
**Production Status:** **HOLD** (`N-5`)

---

## 1. Mission & Scope

Prepare Babin Rentals staff, operational procedures, printable training materials, 25 practical exercises, 9 acceptance sign-off records, daily operations checklists, the December 31 parallel trial runbook, and emergency fallback procedures **without waiting for RC24 certification**.

**Strict Guardrails:**
- Zero application code changes, zero database migrations, zero production writes, zero Booqable mutations.
- No invented company policies; unresolved gaps are flagged for Owner decision.
- No passwords, tokens, real client PII, or real identity documents in any training file.
- Final application walkthroughs and live staff sign-offs execute only against the exact certified RC24 candidate SHA in isolated staging (`klhmsrunqrdxjudyhnkm`) using synthetic `SYN-*` / `TRAINING *` data.

---

## 2. Documentation Audit & Reconciliation (Including PR #718)

Reviewed `RULINGS-2026-12-25.md`, `docs/PERMISSIONS.md`, `docs/OPEN_DECISIONS.md`, `docs/uat/STAFF-TRAINING-PLAN.md`, `docs/uat/ROLE-ACCEPTANCE-MATRIX.md`, `docs/verification/COUNTER_DUAL_ENTRY_TRIAL_RUNBOOK.md`, `docs/uat/UAT-02-APPROVED-OWNER-DECISIONS.md`, `docs/uat/UAT-02-POLICY-RECONCILIATION.md`, `docs/uat/UAT-02-FINAL-READINESS.md`, PR #718 (`docs/uat-02-policy-reconciliation`), `docs/plans/evidence/STAFF_TRAINING_PHASE1.md`, `docs/plans/evidence/STAFF_TRAINING_AND_QUICK_SHEETS.md`, `docs/verification/TRIAL_2027-01-11.md`, `docs/verification/FLOOR_BUG_LIST_2027-01.md`, `docs/verification/CUTOVER_DRY_RUN_PROTOCOL.md`, `docs/runbooks/DAY_X_CUTOVER_PROTOCOL.md`, `docs/runbooks/STAFF_PROVISIONING_AND_ROSTER_RUNBOOK.md`, and `docs/db-readiness/DATABASE-DISASTER-RECOVERY-SOP.md`.

### 2.1 Contradictions & Outdated Instructions Identified

| # | Document / Source | Outdated / Conflicting Statement | Authoritative Current Ruling (`RULINGS-2026-12-25.md` / `PERMISSIONS.md`) | Action Taken in AGENT-05 Docs |
|---|---|---|---|---|
| **C-1** | `docs/plans/evidence/STAFF_TRAINING_PHASE1.md` & `WEEK_3_STAFF_AND_DEVICE_ACCEPTANCE_PLAN.md` | States Manager/Admin/Owner/Accountant reverse payments and release deposits | **`DEC-UAT2-3` (`R-1225.3`):** Delegated limits approved (`50k/25k/10k/5k`, Owner Unlimited, no self-approval), **BUT `0330` Owner-only remains active until Phase C implementation & verification finish** | Training manuals teach **Owner-only** for reversals & deposit releases during Dec 31 trial, with delegated limits noted as pending verification |
| **C-2** | `docs/verification/COUNTER_DUAL_ENTRY_TRIAL_RUNBOOK.md` (24 Nov) | Says Warehouse cannot release unpaid bookings without Accounts/Manager clearance; references migration `0269` | **`DEC-UAT2-2` (`R-1225.2`):** Preserves `R-06` soft gate (warning without rupees + named reason + real actor + server timestamp + audit). Repo at `0331` / RC24 | Runbook & exercises enforce `R-06` soft gate; PR #718 also updated the 24 Nov runbook |
| **C-3** | `src/lib/rbac.ts:730` vs `docs/PERMISSIONS.md` §4.6 | `canRecordPayment()` in code excludes `Admin` and `Manager` (allows only Owner/Coordinator/Accounts) | **`DEC-UAT2-1` (`R-1225.1`):** All 5 roles (`Owner, Admin, Manager, Coordinator, Accounts`) must be allowed | Flagged in Admin/Manager training & readiness blockers until `WP-P1-1` lands |
| **C-4** | `docs/runbooks/STAFF_PROVISIONING_AND_ROSTER_RUNBOOK.md` §2 | Lists `Coordinator` as `"Money-Blind"` | `docs/PERMISSIONS.md` & `ROLE-ACCEPTANCE-MATRIX.md`: `Coordinator` is **Money-Sighted** for booking totals, quotes, client balances, and deposits (only purchase cost/ROI/P&L/payout rates hidden) | Corrected in `AGENT-05` role training and permission reference |
| **C-5** | `src/modules/settings/sections/System.tsx:281` & `docs/PERMISSIONS.md` §11 | References 12-char password and 90-day expiry | **`DEC-UAT2-8` (`R-1225.8`):** Min **8 chars**, upper+lower+digit+symbol, **no periodic expiry**, 5 failed attempts → 30-min server lockout | Training & provisioning checklists use 8-char / 4-class / no-expiry rule |
| **C-6** | `src/lib/rbac.ts:89, 1268` vs `src/data/nav.ts:272` | Three helpers disagree on `Driver` (`/operations` vs `/today`) and `Client` (`/clients` vs `/rentals`) | **`DEC-UAT2-9` (`R-1225.9`):** Staff → `/today`, **`Driver` → `/operations`**, **`Client` → `/rentals`** | Documented in role training & walkthrough checks |
| **C-7** | `docs/plans/evidence/STAFF_TRAINING_AND_QUICK_SHEETS.md` | Uses superseded stage `Handover Complete` (now `On Rent`), assumes Phase 1 scanner/iPad, references old `2083-08-02` IDs | Superseded by `STAFF_TRAINING_PHASE1.md` & `STAFF-TRAINING-PLAN.md` | Excluded from printable Dec 31 packs |
| **C-8** | `docs/PERMISSIONS.md` §4.10 / §13 `A-a` | Mentions `Accounts` in audit viewing | **`R-1212.14` & `DEC-UAT2-6`:** `Accounts` is **excluded** from `/admin/audit-log`; `audit_settings_update` is Owner-only | Reflected in Accounts & Owner training |
| **C-9** | `PR #718` (`docs/uat-02-policy-reconciliation`) vs `origin/main` | `RULINGS-2026-12-25.md` and `UAT-02-*` docs live on PR #718 (not yet merged to `main`) | `RULINGS-2026-12-25.md` is the approved 12/12 Owner ruling record | `AGENT-05` aligns with `RULINGS-2026-12-25.md` while keeping PR #718 merge as a tracked dependency |

### 2.2 Missing Procedures & Unresolved Owner Decisions / Pre-Trial Gaps

1. **Actual 9-Seat Staff Roster & Real Names Missing:** `STAFF-TRAINING-PLAN.md` §6 only has synthetic placeholders (`STAFF-01`..`STAFF-09`). Confirmed real staff names, shifts (day/night), and role assignments must be obtained from the Owner/authorized manager before sign-off.
2. **Certified RC24 Candidate SHA Missing:** PR #716 has no attached `Standard CI` run; PR #717 failed `Standard CI` (`51700875632`, 2 test failures) and has a critical rupee-vs-paisa bug in `0380_sole_owner_purchase_self_approval.sql`.
3. **Phase C Code Repairs (`WP-P0-1..6`, `WP-P1-1..4`, `WP-P2-1`) Not Yet Implemented:**
   - `DEC-UAT2-1` (`canRecordPayment` for Admin/Manager), `DEC-UAT2-3`/`7` (delegated reversal/deposit limits), `DEC-UAT2-4` (`purchase.approve` 50k boundary), `DEC-UAT2-5` (`set_setting` per-key allow-list), `DEC-UAT2-6` (`approved_by` actor identity), `DEC-UAT2-8` (server-side 5-attempt/30-min lockout & hosted Auth 8-char check), `O-87` (cancellation fee Draft invoice billing), `O-88` (server-side pricing engine for floor bookings).
4. **Staging Migration Reconciliation (`DEC-UAT2-10`):** 13 mandatory prerequisites open; duplicate migration prefixes (`0330`/`0331` vs `0368`/`0369`) unresolved.
5. **Portable Off-Machine Backup Recovery Proof:** `DB-READINESS-01` verified local `C:`/`D:` restore, but portable off-machine recovery (`DEC-UAT2-10` #2) remains open.
6. **Two-Step Auth (`aal2` / `T1-17`) Timing:** Owner must confirm whether `twoStepAuthRequired` remains Off for Dec 31 internal launch or when it arms.
7. **Booqable Holds Refresh (`T9-02`) & Opening Balance Control Totals (`T9-01`):** Required before live dual-entry begins on Dec 31.

---

## 3. Training Schedule (Dec 26–30, 2026)

*Recommended quiet window: **11:00–13:00 NPT** (outside morning pickup & evening return peaks).*

| Date (NPT) | Session | Target Roles | Duration | Prerequisite |
|---|---|---|---|---|
| **2026-12-26** | Pre-Training Staging & Roster Setup | Owner / Trainer | 30 min | Confirm real 9-seat roster, provision individual logins (≥8 chars, 4 classes, no shared logins), load `SYN-*` dataset |
| **2026-12-27** | **Track 1: Desk Operations** | Owner, Admin, Manager, Coordinator | 45 min | Counter PC + staging smoke PASS on certified RC24 SHA |
| **2026-12-28** | **Track 2: Floor & Logistics** | Warehouse (Day & Night), Technician, Driver | 60 min | Counter PC + mobile/tablet touch preview; Law 6 verified |
| **2026-12-29** | **Track 3: Accounts & Close** *(+ Track 1/2 makeup)* | Accounts, Manager, Admin, Owner | 45 min | §2.8 math, 13% VAT, Law 4/5, 20:00 NPT Booqable reconcile |
| **2026-12-30** | **Track 4: End-to-End Dry Run & Sign-Off** | All 9 Staff + Owner | 45 min | Complete 25 exercises, 20:00 NPT reconcile drill, collect 9/9 sign-offs |
| **2027-01-10** | **Phase 2: Hardware & Usability Day** (`R-1212.8`) | Floor + Desk + Driver | 2 hrs | iPhone 17 Pro, iPad Pro, Scanner, Label Printer (3-person Krug test) |

---

## 4. Coordination with Other Agents

| Agent | Responsibility | AGENT-05 Dependency / Handoff |
|---|---|---|
| **Agent 1** | RC24 repair & certification | Provides exact certified RC24 candidate SHA + green `18/18` gates for final application walkthroughs |
| **Agent 2** | UAT-02 implementation (Phase C) | Implements `DEC-UAT2-1..9`, `O-87`, `O-88` after RC24; until verified, AGENT-05 trains staff on active `0330` stricter fallback |
| **Agent 3** | Independent security & regression verification | Confirms Law 6, RLS, and `UAT-02` security gates before production/cutover |
| **Agent 4** | Backup & recovery (`DB-READINESS-01`) | Preserves backups; provides off-machine recovery proof; AGENT-05 references recovery SOP in `AGENT-05-EMERGENCY-FALLBACK.md` |
| **Agent 5** | Staff training & operational acceptance | Delivers training materials, exercises, checklists, runbooks, fallback cards, and tracks genuine 9/9 staff sign-offs |
