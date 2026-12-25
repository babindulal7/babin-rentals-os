# AGENT-04 — Required Owner Actions

**Date:** December 25, 2026

1. **Escrow Recovery Key Off-Windows (`A4-F01` / `A4-F05`):**
   - Copy `C:\Users\use\BabinBackupKeys\recovery.key` into your offline password manager / hardware vault so it is accessible from your Mac without relying on this Windows laptop.
2. **Authorize Storage Binary Backup (`A4-F03`):**
   - Provide `SUPABASE_SERVICE_ROLE_KEY` at runtime (never in `.env.local` or Git) to run `node scripts/backup-storage-aead.mjs` and back up all 7 `evidence` objects (`1,441,054` bytes).
3. **Approve Persistent Daily Scheduled Task & Retention Activation (`A4-F05`):**
   - Confirm replacing legacy `BabinRentalsOS-DBBackup-*` tasks (which used DPAPI) with `scripts/db-backup-proposed.ps1 -Tier daily -UploadOffMachine`, and explicitly authorize when to enable `-EnableRetentionDeletion` (7 daily / 4 weekly / 3 monthly).
   - Duplicate `BabinRentals-DB-Backup-6H` is already exported (`D:\BabinDatabaseBackups\archived-tasks\BabinRentals-DB-Backup-6H.xml`) and **Disabled**.
4. **Coordinate Mac Secondary Restore & Agent 1 RC24 Rebase (`A4-F06`):**
   - Confirm Mac host access for the secondary restore drill.
   - Direct Agent 1 to resolve `CONFLICTING` state on PR `#721` so AGENT-04 can execute the isolated PG17 migration rehearsal.
5. **Provide `A6-18`–`A6-25` Criteria (`A4-F07`):**
   - Share the original `A6-18` through `A6-25` checklist items if they exist outside this repository.
