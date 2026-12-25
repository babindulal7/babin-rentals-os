# DB-BACKUP-ENVIRONMENT — workstation preflight and target verification

Task DB-BACKUP-03 · 24 Dec 2026 (NPT) · redacted evidence only

## Target verification

| Role | Ref | Evidence 1: Supabase API | Evidence 2: local config | Evidence 3: content |
|---|---|---|---|---|
| Production | `sxguwvgoserhdolewibb` | project exists, ACTIVE_HEALTHY, PG 17.6, ap-southeast-1 (named "babindulal7's Project") | `.env.local` app URL and DB user both carry this ref | `backup_2026_09_*` archive schemas with 246/249 bookings |
| Staging | `klhmsrunqrdxjudyhnkm` | named `babin-staging`, ACTIVE_HEALTHY, PG 17.11 | `.env.staging.local`, `.env.review-staging.local` | synthetic-scale data (16 bookings, 17 products) |

The export tool refused any connection whose username did not carry the expected ref.

## Workstation

| Item | Measured |
|---|---|
| Host | DESKTOP-99FC3AO, Windows 11 Pro |
| RAM | 15.7 GB total, about 0.9 GB free at start (other sessions' test jobs running; none interrupted) |
| Disk free | C: 2.5 GB, D: 166 GB (exFAT), F: 309 GB (NTFS, external) |
| `pg_dump` / `pg_restore` / `psql` / server | 17.12 (`C:\Program Files\PostgreSQL\17`) |
| Docker | client 29.10.1; daemon not running, not started |
| Supabase CLI | 2.114.0 (repo `node_modules`); `db dump --help` read. Not used for export (it needs Docker) |
| Disk encryption | BitLocker: C: waiting for activation (value 8), D: off, F: off. EFS available |
| Connectivity | session-mode pooler, port 5432, `sslmode=require` |

No other desktop was needed: a disposable PG17 cluster with `shared_buffers=32MB` fitted.

## Secure destination

`F:\BabinDatabaseBackups\` — created for this task.

- EFS encrypted, AES-256; 6,038 of 6,038 files verified encrypted after the restores.
- ACL: inheritance removed; `DESKTOP-99FC3AO\use` and SYSTEM only.
- Not a Git repository, not public, not a synced folder.
- **No EFS recovery certificate exists.** Until the Owner exports the key, these files can only be read by this Windows profile.

## Method

One `REPEATABLE READ READ ONLY` transaction exported a snapshot; `pg_dump --snapshot` and the source
manifest both used it, so counts and hashes describe exactly the bytes in the archive. Database settings,
RLS and triggers were not changed. Official docs consulted: Supabase "Database Backups",
"Restore a Platform Project to Self-Hosted", "Restore a downloaded backup locally".
