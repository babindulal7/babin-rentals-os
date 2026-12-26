# DB-06 — Automated Backup Plan

- **Script:** `scripts/db-backup-auto.ps1`
- **Compatible With:** Supabase Free plan (uses standard PostgreSQL 17 `pg_dump` / `pg_dumpall`)
- **Primary Storage:** `D:\BabinDatabaseBackups\production\`
- **Secondary Storage:** `C:\Users\use\db-dumps-preserve-20261225\BabinDatabaseBackups\production\`
- **Off-Machine Cloud Storage:** Google Drive folder `1W1Oh8KfVWMr1mYESLz53sssDgUpWRBd1`
- **Encryption:** AES-256-CBC + Windows DPAPI (`CurrentUser`)
- **Integrity:** SHA-256 checksums generated on every run
- **Concurrency & Safety:** Lock file with 2-hour stale-lock recovery; >= 5 GB free disk check on `D:` and `C:`; `prior-backups/` never touched.
- **Target RPO:** 6 hours (regular) / 24 hours (daily)
- **Target RTO:** 60 minutes (measured `11.45` seconds in isolated restore drill)
