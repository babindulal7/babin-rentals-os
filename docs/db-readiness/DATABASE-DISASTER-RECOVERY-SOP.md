# DATABASE-DISASTER-RECOVERY-SOP

## 1. Safety Rules
- Never restore directly into production or staging without explicit owner sign-off and a fresh pre-restore snapshot.
- Always test recovery in an isolated PostgreSQL 17 database first.
- Disable outbound webhooks/emails before connecting an application instance to a restored database.

## 2. Decrypt & Verify Integrity (Portable, Cross-Platform)
1. Locate the target backup folder in `D:\BabinDatabaseBackups\production-aead\` (or secondary copy on `C:\Users\use\db-dumps-preserve-20261225\BabinDatabaseBackups\production-aead\`).
2. Verify SHA-256 checksums against `SHA256SUMS.txt` (`node scripts/backup-crypto.mjs verify-set <backupDir>`).
3. Decrypt using the independent `BABIN_BACKUP_RECOVERY_KEY` on any OS (Windows, Linux, or macOS — no original Windows computer or DPAPI required):
   ```powershell
   $env:BABIN_BACKUP_RECOVERY_KEY = "<owner-recovery-key>"
   node scripts/backup-crypto.mjs decrypt production_backup_<ts>.dump.enc backup_key_<ts>.aead.json production_backup_<ts>.dump
   ```

## 3. Isolated Restore Procedure (PostgreSQL 17)
1. Ensure required Supabase roles (`anon`, `authenticated`, `service_role`, `authenticator`, `supabase_admin`, `supabase_auth_admin`, `supabase_storage_admin`, `dashboard_user`) exist on the target instance (or apply `production_roles_<ts>.sql`).
2. Create a clean target database:
   ```sql
   CREATE DATABASE babin_recovery_<date>;
   ```
3. Restore the custom-format dump (preserving ownership, grants, RLS, and RPC execution permissions):
   ```powershell
   & "C:\Program Files\PostgreSQL\17\bin\pg_restore.exe" -w -h localhost -p 5432 -U postgres -d babin_recovery_<date> production_backup_<ts>.dump
   ```
4. Capture all output to a log file. On vanilla local PostgreSQL 17, only `supabase_vault` extension errors (3) are expected; any `public`, `auth`, `storage`, or RLS error must be investigated.
5. Reconcile table counts, `auth.users`, `storage.objects`, ownership, grants, functions, triggers, RLS policies, and RPC execution permissions (`node scripts/restore-sandbox-drill.mjs <dump> babin_recovery_<date>`).

## 4. Configuration & Secrets Recovery
- Restore `.env.local` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_DB_URL`) from the owner's password manager.
- Re-configure Supabase Auth redirect URLs, Storage buckets, and Edge Function secrets via Supabase Dashboard.
