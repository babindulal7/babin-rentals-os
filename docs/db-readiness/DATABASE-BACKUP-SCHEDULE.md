# DATABASE-BACKUP-SCHEDULE

- **Timezone:** Nepal Time (NPT, UTC+05:45)
- **Script:** `scripts/db-backup-auto.ps1`
- **Primary Destination:** `D:\BabinDatabaseBackups\production\<tier>\<timestamp>\`
- **Secondary Destination:** `C:\Users\use\db-dumps-preserve-20261225\BabinDatabaseBackups\production\<tier>\<timestamp>\`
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
- Lock file (`D:\BabinDatabaseBackups\production\.backup.lock`) prevents overlapping runs and auto-recovers stale locks older than 2 hours.
- Disk-space check requires >= 5 GB free on both `D:` and `C:`.
- Automatic SHA-256 checksum generation and AES-256 + DPAPI encryption.
- Retention cleanup only deletes expired timestamp folders inside the active tier directory; `prior-backups/` is never touched.
