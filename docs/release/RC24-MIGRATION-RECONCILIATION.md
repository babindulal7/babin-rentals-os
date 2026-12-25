# RC24 — Migration Reconciliation Report (`FIX-03`)

- **Date:** 2026-12-25
- **Repair Branch:** `rc24/post-verification-repair` (commit `b2df11ef`)
- **Production Identity:** `sxguwvgoserhdolewibb` (read-only snapshot via verified backup `2026-12-24T22-51-38Z` restored into `babin_restore_drill_20261225`)
- **Hosted Database Writes:** **0** (strictly read-only)

## 1. Exact Inventory Summary

| Metric | Count | Notes |
| :--- | ---: | :--- |
| RC24 repository migration files (`supabase/migrations/*.sql`) | **374** | After removing duplicate `0330_os035` and `0331_manager_approvals` |
| Production `supabase_migrations.schema_migrations` rows | **309** | Verified directly from `babin_restore_drill_20261225` |
| Exact matches (name or 14-digit timestamp version) | **280** | Applied in production |
| Prefix-only historical matches (`0047`, `0056`) | **2** | `0047_seed_tail_b917_equipment_line`, `0056_auth_role_*` |
| Unapplied seed files (must NOT run on production) | **1** | `0082_seed_operational_stage_corpus.sql` |
| Unapplied non-seed migrations | **91** | 5 early historical (`0059`, `0060`, `0069`, `0073`, `0081`) + 86 post-0260 migrations |

> **Why ledger-count subtraction was invalid:** `DB-05-MIGRATION-READINESS.md` subtracted `330 - 309 = 21` against `main`. Against RC24 (`374` files), the true unapplied non-seed delta is **91** files (86 post-0260 + 5 historical).

## 2. Historical & Critical Migrations Verification

| Migration | Repo Bytes | Production Ledger | Status |
| :--- | ---: | :--- | :--- |
| `0298_payment_security_rpc_hardening.sql` | 23,622 | Absent | **PENDING** (rehearsed in FIX-04) |
| `0319_client_message_events_hardening.sql` | 55,319 | Absent | **PENDING** (rehearsed in FIX-04) |
| `0327_sweep_2026_12_18_fixes.sql` | 19,008 | Absent | **PENDING** (rehearsed in FIX-04) |
| `0328_law6_floor_cost_and_id_write_guards.sql` | 9,194 | Absent | **PENDING** (preserved byte-for-byte from `main` in `713054d3e`) |
| `0379_o72_collector_id_write_scope.sql` | 4,825 | Absent | **PENDING** (depends on `0321`/`0328`/`0331` client ID policies; NULL-role guard added in `88d9b4088`) |
| `0380_sole_owner_purchase_self_approval.sql` | 2,642 | Absent | **PENDING** (depends on `0334`, `0348`, `0350` purchase request approval RPC) |

## 3. Duplicates & Collisions Resolved

- **Removed duplicates:** `0330_os035_owner_only_deposit_release_and_refunds.sql` (superseded by `0368_os035_owner_only_deposit_release_and_refunds.sql`) and `0331_manager_approvals_standard_default.sql` (byte-for-byte duplicate of `0369_manager_approvals_standard_default.sql`).
- **Preserved legacy exception:** `0188_smart_reservation_holds.sql` and `0188_staff_renting_gear.sql` (already applied in production; documented in `STAGING_SQL_INVENTORY_2026-11-21.json`).
- **Applied history preserved:** Zero applied production migrations were edited or rewritten.

## 4. Ordered Pending Queue for Rehearsal (86 Post-0260 Migrations)

`0261`–`0268`, `0291`, `0293`–`0294`, `0296`–`0298`, `0300`–`0303`, `0306`–`0319`, `0321`, `0323`–`0335`, `0340`–`0376`, `0379`–`0380`, `20261223150000_recorded_cancellation_and_audit_actor.sql`.
(Early historical files `0059`, `0060`, `0069`, `0073`, `0081` are superseded by later applied migrations `0275`+ and verified in FIX-04.)
