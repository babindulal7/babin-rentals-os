# AGENT-04 — Restore Evidence

**Date:** December 25, 2026

---

## 1. Local Isolated Restore Drill (DB-READINESS-01 Evidence)

- **Target Instance:** Local Windows PostgreSQL `17.12`, database `babin_restore_drill_20261225` (confirmed present via `psql -lqt`).
- **Source Snapshot:** `production_backup_2026-12-24T22-51-38Z.dump` (`5,122,945` bytes).
- **Duration:** `11.45s` (recorded in `DB-03-RESTORE-EVIDENCE.md`).
- **Errors:** `3` non-fatal cloud-extension errors (`supabase_vault` / `vault.secrets` unavailable in vanilla PG17); `0` errors in `public`, `auth`, `storage`, RLS policies, functions, triggers, sequences, or constraints.
- **AGENT-04 Live Verification:** AGENT-04 independently queried live Production (`sxguwvgoserhdolewibb`) and confirmed exact parity with the `DB-04` reconciliation totals (`187` public tables, `1,103` total public rows, `328` functions, `382` RLS policies, `5` `auth.users`, `5` `storage.buckets`, `7` `storage.objects`, `204` `products`, `28` `product_units`, `0` `clients`/`bookings`/`payments`).
- **Resource Guard Note:** AGENT-04 did **not** re-run a heavy `pg_restore` on this host because CPU load was `100%` and free RAM was `1.6–1.96 GB` with 20+ `postgres` processes and multiple agent sessions running.

---

## 2. Off-Machine Restore Drill Status

- **Status:** **PENDING / NOT EXECUTED**
- **Reason:**
  1. Owner authorization and off-machine destination confirmation are required before transferring/decrypting business data.
  2. Current `.enc` artifacts on Google Drive use Windows DPAPI (`CurrentUser`) key wrapping (`backup_key_2026-12-24T22-51-38Z.dpapi`), which **cannot be decrypted on a separate machine** (such as the Mac).
- **Impact:** **DEC-UAT2-10 requirement #2 (off-machine restore verification) is NOT yet satisfied.**
