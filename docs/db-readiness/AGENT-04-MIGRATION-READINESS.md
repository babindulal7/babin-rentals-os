# AGENT-04 — Migration Readiness (RC24 & UAT-02)

**Date:** December 25, 2026  
**Reviewed PRs:** `#716` (`rc24/canonical-integration`, SHA `717c79aa`), `#717` (`rc24/post-verification-repair`, SHA `0a9c6984`), `#718` (`docs/uat-02-policy-reconciliation`, SHA `20bbcb65`), **`#721` (`rc24/certified-repair-20261225`, SHA `7acee0c3`)**.

---

## 1. Migration Count & Baseline Comparison

| Target | Migration Count | Latest / Tail | Notes |
|---|---:|---|---|
| **Production (`sxguwvgoserhdolewibb`)** | `309` | `0305`, `0322` (plus legacy `V1–V3`) | Missing `0293–0303`, `0319`, `0321`, `0323–0331` |
| **Staging (`klhmsrunqrdxjudyhnkm`)** | `316` | `0301`, `0303`, `0322`, `0334` | Has `0291`, `0293`, `0294`, `0296`, `0297`, `0301`, `0303`, `0334`; lacks `0260/0261/0271` rows |
| **`origin/main` (`80404736e`)** | `330` | `0331_manager_approvals_standard_default.sql` | Pre-RC24 baseline |
| **PR `#716` (`rc24/canonical-integration`)** | `373` | `0379_o72_collector_id_write_scope.sql` | Contains `0330–0379` |
| **PR `#717` (`rc24/post-verification-repair`)** | `376` | `0380_sole_owner_purchase_self_approval.sql` | Adds `0380` |

---

## 2. Critical Migration Findings & Blockers

1. **Duplicate Prefixes `0330` and `0331` in RC24:**
   - `main` has `0330_os035_owner_only_deposit_release_and_refunds.sql` and `0331_manager_approvals_standard_default.sql`.
   - PR `#716`/`#717` have `0330_client_identity_suspended_and_role_gate.sql` and `0331_rc19_client_write_and_identity_privacy.sql`, while also carrying renumbered `0368_os035_owner_only_deposit_release_and_refunds.sql` and `0369_manager_approvals_standard_default.sql`.
   - **Action (Agent 1):** Reconcile and deduplicate `0330`/`0331` vs `0368`/`0369` before RC24 certification.
2. **PR `#721` (`rc24/certified-repair-20261225`, SHA `7acee0c3`) Repairs Verified:**
   - `0380_sole_owner_purchase_self_approval.sql` **FIXED:** `c_owner_threshold constant numeric := 50000.00;` (rupees), `greatest(total_estimated_cost, quantity * estimated_unit_cost)`, and `count_active_owners_locked()` (`SECURITY DEFINER`, `pg_advisory_xact_lock`, `FOR SHARE`).
   - Duplicate `0330`/`0331` vs `0368`/`0369` cleaned up (`0330_client_identity_suspended_and_role_gate.sql`, `0331_rc19_client_write_and_identity_privacy.sql`, `0368_os035_...`, `0369_manager_approvals_...`).
   - **Remaining Coordination:** PR `#721` currently shows `CONFLICTING` against `main` (`mergeable: CONFLICTING`); isolated PG17 upgrade rehearsal will execute once Agent 1 rebases/certifies the final mergeable SHA.
3. **Production vs Staging Drift:**
   - `0059`, `0060`, `0069`, `0073`, `0081`, `0082` recorded on Staging only; `0260`, `0261`, `0271` on Production only; `0291` on Staging only (`O-60` skipped on Prod); `0322` on both; `0334` on Staging only.
4. **UAT-02 Numbering (`PR #718`):**
   - Proposed UAT-02 migrations **must start at `0381+`** (or next verified free number in `MIGRATION_LEDGER.md` after RC24 merges).
5. **Rehearsal Gate:**
   - No RC24/UAT-02 candidate SHA has been certified yet; isolated PG17 upgrade rehearsal (`babin_rehearsal_rc24_20261225` / fresh restore) remains **PENDING** certified RC24 SHA from Agent 1.
