# DATABASE-BACKUP-SCHEDULE

- **Timezone:** Nepal Time (NPT, UTC+05:45)
- **Script:** `scripts/db-backup-auto.ps1`
- **Primary Destination:** `D:\BabinDatabaseBackups\production-aead\<tier>\<timestamp>\`
- **Secondary Destination:** `C:\Users\use\db-dumps-preserve-20261225\BabinDatabaseBackups\production-aead\<tier>\<timestamp>\`
- **Plaintext Staging (NTFS ACL-restricted, deleted after encryption):** `C:\Users\use\AppData\Local\BabinBackupStaging`
- **Target RPO:** 6 hours
- **Target RTO:** 60 minutes (verified at `11.45` seconds in Phase D drill)

## Schedule & Retention

| Tier | Schedule (NPT) | Retention | Command |
| :--- | :--- | :--- | :--- |
| **Regular** | Every 6 hours (00:00, 06:00, 12:00, 18:00) | 7 days | `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\db-backup-auto.ps1 -Tier regular` |
| **Daily** | 03:00 AM daily | 30 days | `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\db-backup-auto.ps1 -Tier daily` |
| **Weekly** | Sunday 03:30 AM | 12 weeks (84 days) | `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\db-backup-auto.ps1 -Tier weekly` |
| **Monthly** | 1st of month 04:00 AM | 12 months (365 days) | `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\db-backup-auto.ps1 -Tier monthly` |
| **Restore Drill** | Weekly (Sunday) | Audit history | Manual/scripted `pg_restore` into isolated local PG17 DB |

## Built-in Safeguards
- Atomic exclusive lock file (`D:\BabinDatabaseBackups\production-aead\.backup.lock`, `FileMode.CreateNew`) prevents overlapping runs and recovers stale locks (>2h) only when the owning PID is dead.
- Disk-space check requires >= 5 GB free on both primary and `C:`.
- Credentials are passed strictly via `PG*` child-process environment variables (`--no-password`), never in CLI arguments.
- Plaintext staging is restricted to NTFS with owner-only ACLs and removed immediately after portable AES-256-GCM + `scrypt` encryption.
- Remote/secondary artifacts are verified via download-back + SHA-256 comparison (`verify-remote`).
- Retention evaluation is restricted to `COMPLETED`, checksum-verified sets, and **retention deletion is DISABLED** (`$EnableRetentionDeletion = $false`).
- Failures write structured alert JSON to `D:\BabinDatabaseBackups\logs\alerts\failure_<tier>_<ts>.json`, log to Windows Event Log, and support optional webhook notification (`BABIN_BACKUP_ALERT_WEBHOOK`).
