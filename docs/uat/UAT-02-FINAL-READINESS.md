# UAT-02-FINAL-READINESS — Acceptance Gate Tracker

**Project:** Babin Rentals OS  
**Prepared:** 2026-12-25 (Kathmandu, NPT)  
**Production Status:** **HOLD**  
**Active Parallel Milestones:** Internal trial `2026-12-31` · Day X cutover target `2027-01-31` · Public launch `2027-02-18`

---

## 1. Final Acceptance Checklist (Exact Mirror of Owner Gate §18)

- [x] **All 12 Owner decisions approved** (`RULINGS-2026-12-25.md`, `DEC-UAT2-1`–`10`, `O-87`, `O-88`)
- [x] **Policy reconciliation completed** (Phase A read-only crosswalk, complete 39+ key settings matrix, `OPEN_DECISIONS.md`, `PERMISSIONS.md` pending box, runbook & training updates)
- [ ] **Implementation completed** *(Phase C — blocked until active RC24 verification finishes and integration coordinator confirms baseline)*
- [ ] **All 18 UAT regression groups verified** (`REG-UAT-01`–`REG-UAT-18` in `UAT-02-REGRESSION-EVIDENCE.md`)
- [ ] **All 18 canonical application gates passed** (`npm run gates` on exact final candidate SHA)
- [ ] **Independent security review passed** (`UAT-02-INDEPENDENT-SECURITY-REVIEW.md`)
- [ ] **Database recovery verified** *(local PG17 restore drill `DB-READINESS-01` PASS; **portable off-machine backup recovery still OPEN** per `DEC-UAT2-10` #2!)*
- [ ] **Staging migration prerequisites satisfied** (all 13 gates in `UAT-02-MIGRATION-MAP.md` §3)
- [ ] **Staff acceptance completed** (`docs/uat/STAFF-TRAINING-PLAN.md` `0/9` signed off)
- [ ] **Owner production release approval obtained** *(NOT requested yet — production remains **HOLD**)*

---

## 2. Deliverable Inventory (`docs/uat/` + Root Ruling)

| Deliverable | Path | Status |
|---|---|---|
| Owner Rulings Record | `RULINGS-2026-12-25.md` | **COMPLETE** |
| Approved Owner Decisions | `docs/uat/UAT-02-APPROVED-OWNER-DECISIONS.md` | **COMPLETE** |
| Policy Reconciliation & Settings Matrix | `docs/uat/UAT-02-POLICY-RECONCILIATION.md` | **COMPLETE** |
| Isolated Repair Implementation Plan | `docs/uat/UAT-02-IMPLEMENTATION-PLAN.md` | **COMPLETE** |
| Migration Map & Staging Prerequisites | `docs/uat/UAT-02-MIGRATION-MAP.md` | **COMPLETE** |
| Regression Evidence Ledger (`REG-UAT-01`–`18`) | `docs/uat/UAT-02-REGRESSION-EVIDENCE.md` | **READY (pending execution)** |
| Independent Security Review Gate | `docs/uat/UAT-02-INDEPENDENT-SECURITY-REVIEW.md` | **READY (pending review)** |
| Final Readiness Tracker | `docs/uat/UAT-02-FINAL-READINESS.md` | **COMPLETE** |

---

## 3. Open Blockers Before Phase C / Dec 31 Trial

1. **RC24 verification is NOT green yet:**
   - **PR #716** (`rc24/canonical-integration`, `717c79aa1d3f9c3a15bad2448b064dd656421c7d`): no hosted `Standard CI` run attached (`[]`), lacks `0380`.
   - **PR #717** (`rc24/post-verification-repair`, `0a9c69840068f8ff35ae97e5d5feeb3d4c8af26c`): **`Standard CI` FAILED** (`51700875632`, 2 test failures: `migrationRollbacks0346to0349.test.ts:89` & `stagingInventory20261121.test.ts:64`, 376 vs 373).
   - **Phase 3 (`PR-1`–`PR-7`) stays paused** until the integration coordinator confirms a **green verified RC24 SHA**.
2. **Critical bug in PR #717 `0380_sole_owner_purchase_self_approval.sql`:** compares **rupees** (`numeric(14,2)`) against `5000000` (50 lakh instead of `Rs 50,000`!), ignores `quantity * estimated_unit_cost`, and has no lock on active Owner count. Must fix before `DEC-UAT2-4` passes.
3. **Duplicate RC24 migration prefixes (`0330`/`0331` vs `0368`/`0369`):** must reconcile before any staging apply (`DEC-UAT2-10`); next free number after RC24 is **`0381+`** (not `0332`).
4. **Already implemented in RC24 (avoid duplicating!):** `0334` (`Rs 50k` purchase threshold), `0355` (permission switches), `0362`/`0364` (deposit recording/refund waits for dues), `0368` (Owner-only fallback + `request_payment_reversal`), `0379` (`O-72` collector ID write scope).
5. **Portable off-machine backup recovery proof** (`DEC-UAT2-10` #2) — `D:` and `C:` copies from `DB-READINESS-01` are same-machine; demonstrate restore from an independent off-machine/portable copy.
6. **Hosted Supabase Auth dashboard verification** (read-only check of staging & production password settings before any controlled change).
7. **Row-count reconciliation note (`DEC-6`)** between `DB-READINESS-01.md` (`1,103` rows) and `PROGRESS.md` (`0/0 clients/bookings/payments`).

---

## 4. Milestone Readiness Snapshot (2026-12-25)

| Milestone | Target Date | Status | Blocking Items |
|---|---|---|---|
| **Internal Trial (Parallel w/ Booqable)** | `2026-12-31` | **HOLD / AT RISK (6 days)** | Green RC24 SHA, staging reconcile/apply (`DEC-UAT2-10`), `0380` fix, Phase C P0/P1 repairs, staff training (`0/9`), Booqable holds refresh |
| **Production Cutover (Day X)** | `2027-01-31` | **HOLD** | 14-day zero-variance parallel-run streak (`R-25.7`), Device Day (`2027-01-10`), Booqable notice check (`2027-01-15`), `O-87`/`O-88`, off-machine restore |
| **Public Launch & Booqable Non-Renewal** | `2027-02-18` | **HOLD** | Day X stability, `T7` online booking & `D-5` cross-client proof, `T5` email DNS, `T6` Nepali activation, final Booqable closeout (`2027-02-17`) |

---

## 5. Safety & Non-Interference Attestation

- Application code modified: **NO (`0` files in `src/**` or `supabase/**`)**
- RC24 verification disturbed: **NO**
- RC25 initiated: **NO**
- Hosted database or Auth settings altered: **NO**
- Booqable mutated: **NO**
- Backups modified/deleted: **NO**
- Production status: **HOLD**
