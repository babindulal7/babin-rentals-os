# DATABASE-RESTORE-REPORT

- **Target:** Local PostgreSQL 17.12 (`localhost:5432`, database `babin_restore_drill_20261225`)
- **Source Dump:** `production_backup_2026-12-24T22-51-38Z.dump`
- **Duration:** `15.93` seconds
- **`pg_restore` Exit Code:** `1` (162 non-fatal errors)
- **Error Summary:** Missing `supabase_vault` extension and Supabase-managed roles (`anon`, `authenticated`) on vanilla local PostgreSQL 17.

## Business Data Reconciliation
| Metric | Production (`sxguwvgoserhdolewibb`) | Restored (`babin_restore_drill_20261225`) | Status |
| --- | --- | --- | --- |
| `public_tables` | 187 | 187 | MATCH |
| `public_functions` | 328 | 328 | MATCH |
| `auth_users` | 5 | 5 | MATCH |
| `storage_buckets` | 5 | 5 | MATCH |
| `storage_objects` | 7 | 7 | MATCH |
| `clients` | 0 | 0 | MATCH |
| `bookings` | 0 | 0 | MATCH |
| `payments` | 0 | 0 | MATCH |
| `rls_policies` | 382 | 262 | 120 skipped (missing `anon`/`authenticated` roles on vanilla PG17) |
