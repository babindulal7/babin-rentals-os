# DB-07 — Disaster Recovery SOP

See full step-by-step runbook in `docs/db-readiness/DATABASE-DISASTER-RECOVERY-SOP.md`.

## Quick Recovery Summary
1. Verify SHA-256 checksums from `BACKUP-SHA256SUMS.txt`.
2. Decrypt `.enc` archive using `backup_key_<ts>.dpapi` (Windows DPAPI `CurrentUser`).
3. Provision Supabase roles (`anon`, `authenticated`, `service_role`, `authenticator`, `supabase_admin`, `supabase_auth_admin`, `supabase_storage_admin`, `dashboard_user`) on target PostgreSQL 17 instance.
4. Restore via `pg_restore --no-owner --no-privileges` into a clean target database.
5. Reconcile table counts, `auth.users`, `storage.objects`, functions, triggers, and RLS policies.
6. Restore `.env.local` and Supabase platform settings from owner's password manager.
