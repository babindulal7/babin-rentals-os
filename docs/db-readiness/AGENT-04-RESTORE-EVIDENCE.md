# AGENT-04 — Restore Evidence

**Date:** December 25, 2026

---

## 1. Local Isolated Restore Drill (DB-READINESS-01 Evidence)

- **Target Instance:** Local Windows PostgreSQL `17.12`, database `babin_restore_drill_20261225` (confirmed present via `psql -lqt`).
- **Source Snapshot:** `production_backup_2026-12-24T22-51-38Z.dump` (`5,122,945` bytes).
- **Duration:** `11.45s` (recorded in `DB-03-RESTORE-EVIDENCE.md`).
- **Errors:** `3` non-fatal cloud-extension errors (`supabase_vault` / `vault.secrets` unavailable in vanilla PG17); `0` errors in `public`, `auth`, `storage`, RLS policies, functions, triggers, sequences, or constraints.
- **AGENT-04 Independent Local `psql` Verification:** Queried `babin_restore_drill_20261225` directly via `psql`: `187` `public` tables, `204` `products`, `28` `product_units`, `0` `clients`, `0` `bookings`, `0` `payments`, `309` `schema_migrations` — exact match to live Production (`sxguwvgoserhdolewibb`). Also verified `scripts/db-backup-proposed.ps1 -DryRun` (`DryRun=True RetentionDeletion=False`, exit `0`).
- **Resource Guard Note:** AGENT-04 did **not** re-run a heavy `pg_restore` on this host because CPU load remained at `100%` (free RAM `3.55 GB`) with 20+ `postgres` processes and multiple agent sessions running.

---

## 2. Off-Machine Restore Drill Status

- **Status:** **PENDING / NOT EXECUTED**
- **Reason:**
  1. Owner authorization and off-machine destination confirmation are required before transferring/decrypting business data.
  2. Current `.enc` artifacts on Google Drive use Windows DPAPI (`CurrentUser`) key wrapping (`backup_key_2026-12-24T22-51-38Z.dpapi`), which **cannot be decrypted on a separate machine** (such as the Mac).
- **Impact:** **DEC-UAT2-10 requirement #2 (off-machine restore verification) is NOT yet satisfied.**
