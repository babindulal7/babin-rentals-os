# DB — Isolated Migration Rehearsal Report (`FIX-04`, Gate `DB-08`)

- **Date:** 2026-12-25
- **Existing Restored DB Preserved Untouched:** `babin_restore_drill_20261225`
- **Isolated Rehearsal DB Created:** `babin_rehearsal_rc24_20261225` (local PG 17.12, `localhost:5432`)
- **Source Backup:** `D:\BabinDatabaseBackups\production\2026-12-24T22-51-38Z\production_backup_2026-12-24T22-51-38Z.dump`
- **Restore Duration:** `11.99s` (3 expected `supabase_vault` errors; 0 errors in `public`, `auth`, `storage`)
- **Hosted Production / Staging Touched:** **NO (0 writes)**

## 1. Rehearsal Execution Results

| Phase | Migrations | Result | Exact Notes / Errors |
| :--- | :--- | :--- | :--- |
| Pre-0291 check | `0261`–`0268` | **ALREADY APPLIED** | Stored in production `schema_migrations` as `version='0261'`, `name='external_holds_and_double_booking_prevention'` (split format). |
| Batch 1 (`0291`–`0328`) | **31 migrations** (incl. `0298`, `0319`, `0327`, `0328`) | **PASS (31/31)** | Applied transactionally (`--single-transaction -v ON_ERROR_STOP=1`) in `6.15s`. |
| Batch 2 (`0329`–`0344`) | **12 migrations** | **PASS (12/12)** | Required restoring standard Supabase `authenticated` privileges stripped by `--no-privileges` dump flag. |
| Batch 3 (`0345`–`0351`) | **7 migrations** | **PASS (7/7)** | Required revoking `SELECT` on `damage_findings` (column-level money masking from `0019` stripped by `--no-privileges`). |
| Batch 4 (`0352`–`0360`) | **9 migrations** | **PASS (9/9)** | Required revoking `SELECT` on `crew_bookings` (column-level money masking from `0019` stripped by `--no-privileges`). |
| Batch 5 (`0361`+) | `0361_money_locks_and_safe_retries.sql` | **BLOCKED (FAIL-CLOSED)** | `ERROR: 0361: create_draft_invoice_on_confirm() does not contain the expected text exactly once. Nothing was changed.` |

## 2. Transactional Safety & Data Integrity Verification

- **Before rehearsal:** `clients=0`, `bookings=0`, `payments=0`, `products=204`, `public_tables=187`, `public_functions=328`, `public_triggers=199`, `public_policies=382`.
- **After rehearsal (59/78 applied, 0361 rolled back cleanly):** `clients=0`, `bookings=0`, `payments=0`, `products=204`. Zero financial or inventory data corruption.
- **Interrupted migration recovery:** Verified that `0329`, `0345`, `0352`, and `0361` all aborted transactionally (`--single-transaction`) leaving zero partial DDL, and safe retry succeeded immediately after prerequisite privilege restoration.

## 3. Blockers Discovered for Gate `DB-08`

1. **Production Schema Drift in `0361_money_locks_and_safe_retries.sql`:** `0361` patches `public.create_draft_invoice_on_confirm()` via string replacement; production's restored body differs from PGlite's replay. A forward reconciliation or `CREATE OR REPLACE FUNCTION` update is required before `0361`–`0380` can apply to production.
2. **Backup `--no-privileges` Flag:** `DB-READINESS-01` dumps used `--no-privileges`, which strips column-level money masking (`0019`) and table grants (`opening_balances`). Future dumps should preserve privileges or pair with a privilege-reapply script.

**Gate `DB-08` Status:** **HOLD** (59/78 pending migrations verified clean on restored production backup; `0361` drift blocker identified and documented before any hosted application).
