# AGENT-04 — Backup & Restore Runbook

**Date:** December 25, 2026

---

## 1. Create Portable AEAD Backup (Full Ownership & ACLs)

1. Verify host resources (`>= 5 GB` free on `D:` and `C:`, CPU `< 85%` if running alongside other workloads).
2. Run:
   ```powershell
   pwsh -NoProfile -ExecutionPolicy Bypass -File scripts\db-backup-proposed.ps1 -Tier daily -UploadOffMachine
   ```
   - Uses OS Mutex `Global\BabinRentalsDBBackupLock` + `PGPASSFILE` (`icacls` restricted) + `AES-256-GCM + scrypt` (`scripts/backup-crypto.mjs`) + Google Drive upload + remote SHA-256 download-back check.
   - Recovery key stays local at `C:\Users\use\BabinBackupKeys\recovery.key` (`icacls` owner-only) and in Owner's offline vault.
   - Retention deletion remains **disabled** (`-EnableRetentionDeletion:$false`) until Owner enables it.

---

## 2. Freshness & Integrity Check

```powershell
pwsh -NoProfile -ExecutionPolicy Bypass -File scripts\check-backup-freshness.ps1 -Tier daily -MaxAgeHours 24
```
Exits `0` (`HEALTHY`) or `1` (`ALERT`).

---

## 3. Storage Objects AEAD Backup (Requires Owner Service-Role Key)

```powershell
$env:SUPABASE_URL = "https://sxguwvgoserhdolewibb.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY = "<from-owner-vault>"
node scripts\backup-storage-aead.mjs
```

---

## 4. Isolated PostgreSQL 17 Restore (Full Grants & Parity)

1. Download `.enc` + `SHA256SUMS.txt` from Google Drive (`gdrive readonly download <id> -o <file>`), verify SHA-256.
2. Decrypt with `node scripts\backup-crypto.mjs decrypt <in>.enc <out> C:\Users\use\BabinBackupKeys\recovery.key` (or `BABIN_BACKUP_KEY` env var on Mac).
3. Ensure Supabase stub roles (`anon`, `authenticated`, `service_role`, `authenticator`, `supabase_auth_admin`, `supabase_storage_admin`, `supabase_admin`, etc.) exist on target PG17.
4. Create target DB and run `pg_restore -U postgres -h localhost -p 5432 -d <target_db> <file>.dump`.
5. Verify schemas (`13`), tables (`187`), rows (`1,103` pre-launch), RLS (`382`, `0` without RLS), and routine grants (`anon=21`, `authenticated=292`, `service_role=326`).
6. Re-apply Auth config, Edge Function deployments (`supabase/functions/`), Edge secrets, and Storage binaries from Owner vault.
