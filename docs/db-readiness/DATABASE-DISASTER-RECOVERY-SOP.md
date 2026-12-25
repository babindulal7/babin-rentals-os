# DATABASE-DISASTER-RECOVERY-SOP

## 1. Safety Rules
- Never restore directly into production or staging without explicit owner sign-off and a fresh pre-restore snapshot.
- Always test recovery in an isolated PostgreSQL 17 database first.
- Disable outbound webhooks/emails before connecting an application instance to a restored database.

## 2. Decrypt & Verify Integrity
1. Locate the target backup folder in `D:\BabinDatabaseBackups\production\` (or secondary copy on `C:\Users\use\db-dumps-preserve-20261225\BabinDatabaseBackups\production\`).
2. Verify SHA-256 checksums against `SHA256SUMS.txt` using `Get-FileHash -Algorithm SHA256`.
3. If restoring from `.enc` files, unwrap `backup_key_<ts>.dpapi` with `[System.Security.Cryptography.ProtectedData]::Unprotect(..., CurrentUser)` and decrypt the AES-256-CBC stream (first 16 bytes = IV).

## 3. Isolated Restore Procedure (PostgreSQL 17)
1. Ensure required Supabase roles (`anon`, `authenticated`, `service_role`, `authenticator`, `supabase_admin`, `supabase_auth_admin`, `supabase_storage_admin`, `dashboard_user`) exist on the target instance.
2. Create a clean target database:
   ```sql
   CREATE DATABASE babin_recovery_<date>;
   ```
3. Restore the custom-format dump:
   ```powershell
   & "C:\Program Files\PostgreSQL\17\bin\pg_restore.exe" -w -h localhost -p 5432 -U postgres -d babin_recovery_<date> --no-owner --no-privileges production_backup_<ts>.dump
   ```
4. Capture all output to a log file. On vanilla local PostgreSQL 17, only `supabase_vault` extension errors (3) are expected; any `public`, `auth`, `storage`, or RLS error must be investigated.
5. Reconcile table counts, `auth.users`, `storage.objects`, functions, triggers, and RLS policies.

## 4. Configuration & Secrets Recovery
- Restore `.env.local` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_DB_URL`) from the owner's password manager.
- Re-configure Supabase Auth redirect URLs, Storage buckets, and Edge Function secrets via Supabase Dashboard.
