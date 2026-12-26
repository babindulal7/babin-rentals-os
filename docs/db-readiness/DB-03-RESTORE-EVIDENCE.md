# DB-03 — Restore Evidence

- **Drill Date:** December 25, 2026
- **Isolated Target:** Local Windows PostgreSQL `17.12` (`localhost:5432`, database `babin_restore_drill_20261225`)
- **Production / Staging Touched:** No
- **External Integrations / Webhooks / Emails:** Disabled (isolated local Postgres only; no app server connected)
- **Source Dump:** `production_backup_2026-12-24T22-51-38Z.dump`
- **Restore Duration:** **`11.45` seconds**
- **Full Restore Log:** `D:\BabinDatabaseBackups\production\2026-12-24T22-51-38Z\restore_drill_2026-12-25_with_roles.log`

## Errors & Supabase-Managed Components
- **Total Errors:** `3` — all strictly `supabase_vault` (Supabase-hosted cloud extension unavailable in vanilla local PostgreSQL 17):
  - `ERROR: extension "supabase_vault" is not available`
  - `ERROR: extension "supabase_vault" does not exist`
  - `ERROR: relation "vault.secrets" does not exist`
- **Errors in `public`, `auth`, `storage`, RLS, functions, triggers, sequences, constraints:** **`0`**
