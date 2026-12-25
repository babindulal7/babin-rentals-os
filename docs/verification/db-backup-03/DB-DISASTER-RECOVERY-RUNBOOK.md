# DB-DISASTER-RECOVERY-RUNBOOK

## Readiness in one line

The **database** can be rebuilt locally from the backup. The **hosted service** (Supabase project with Auth,
Storage, functions) has **not** been recovered or rehearsed.

## Measured

| Measure | Value |
|---|---|
| Backup duration | production 216 s, staging 189 s |
| Restore duration (`pg_restore`) | production 197 s, staging 219 s |
| Restore end to end, local | production 12 m 45 s |
| Recovery point | 24 Dec 2026 06:08:24 NPT (production) |
| Data-loss window | everything written since the last manual dump. **Nothing is scheduled.** The gap before today was 11 days |

## 0. Do this now (Owner)

Export the encryption key to separate media (USB or password manager). It asks you to set a password. Replace `E:` with your USB drive.

```powershell
cipher /x:"F:\BabinDatabaseBackups\recovery-evidence\efs-canary.txt" "E:\babin-efs-key"
```

Without it, losing this laptop's Windows profile makes every file in the store unreadable.

## 1. Verify a backup

```powershell
Get-ChildItem F:\BabinDatabaseBackups\production\2026-*\*.dump | Get-FileHash -Algorithm SHA256
```

Compare with `DB-BACKUP-SHA256SUMS.txt`.

## 2. Restore locally (rehearsed today)

Creates a new loopback-only cluster under `recovery-evidence\`, restores, compares with the source manifest and stops it.

```powershell
node F:\BabinDatabaseBackups\tools\restore.mjs production F:\BabinDatabaseBackups\production\2026-12-24T00-23-21-976Z 55442
```

To inspect afterwards, start that run's cluster and connect as `supabase_admin` using the `pgpass.conf` beside it.
Expect exactly three `supabase_vault` errors; anything else is a real problem.

## 3. Take a new backup

The third argument is the variable holding the connection string in the env file; the last is the project ref, which is checked.

```powershell
node F:\BabinDatabaseBackups\tools\export.mjs production C:\Users\use\Desktop\babin-rentals-os\.env.local SUPABASE_DB_URL sxguwvgoserhdolewibb
```

## 4. Hosted recovery — NOT rehearsed, requires your explicit authorization

1. Decide the incident and freeze writes.
2. Create a **new** Supabase project; never restore over production while it may still hold data.
3. Follow Supabase "Restore a Platform Project to Self-Hosted" / "Migrating within Supabase". A raw `pg_dump`
   includes platform-owned schemas, so restore application schemas (`public`, `record_editor_private`,
   `backup_*`, `supabase_migrations`) and load `auth` / `storage` data only, as `postgres`. Expect permission errors to work through.
4. Recreate by hand: Auth providers and SMTP, API keys, Storage buckets **and files**, Edge Functions and secrets, scheduled jobs.
5. Point the app (`VITE_SUPABASE_URL`, anon key) at the new project; all users sign in again.
6. Reconcile against the source manifest before reopening.

Object files and `booqable-proxy` source cannot be recovered from these backups.

## 5. Recommended routine (needs your decision)

- How often to back up production, and whether to automate it.
- Whether to authorize a Storage-file export and an Edge Function source export.
- A rehearsal restore into a spare hosted project.
- Whether to move to a paid plan for managed backups.
