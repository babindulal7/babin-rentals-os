# DB-PRODUCTION-COMMAND-LOG

Every production-touching step of the DB-BACKUP-03 session, with times taken from the session's own log (UTC; NPT = +5:45).

**Authorization relied on:** the Owner's task DB-BACKUP-03 given in this session's chat — §1 (fresh encrypted
production backup, isolated local restore, integrity check, reconciliation, managed-backup inspection), §2, §5,
§8, §9, §12, §13. This session had not seen DB-READINESS-01.

**Now:** the coordinator reports that DB-READINESS-01 holds production exports and restores. This session has
stopped all production work and will not resume without the Owner's ruling.

## Hosted production `sxguwvgoserhdolewibb` — all reads; nothing written

| Time | Step |
|---|---|
| about 00:08 | account-level project and organization lookups |
| 00:09:00 | version, size and row counts |
| 00:15:37 | extensions, schemas, column names, read privileges |
| 00:16:10–00:16:59 | table statistics, audit-table columns, audit event summary (none returned), booking counts in archive schemas |
| 00:23:17–00:26:58 | **full export**: `pg_dump`, `pg_dumpall --roles-only`, source manifest (session pooler, read-only) |
| 00:38:07 | storage bucket counts and sizes, auth user counts, webhook and cron presence |
| 00:38:08 | Edge Function list |
| 00:40:00 | opened the dashboard backups page; stopped at sign-in |
| 00:45:36 | migration ledger names |
| 00:51:21 | constraint and extension-grant definitions, for the restore comparison |

## Production data handled locally

| Time | Step |
|---|---|
| 00:09–00:11 | listed repo `backups/`, read today's earlier drill summary |
| 00:17 | created the encrypted folders |
| 00:37:48–00:50:44 | **full restore** of the new export into a loopback-only cluster; compared; stopped |
| 00:42:56 | copied the 6 Nov, 7 Nov and 12 Dec dumps into the encrypted store (originals untouched) |
| 00:44:00–00:44:52 | counted rows per table in those dumps |
| 00:51:05–00:51:30 | read restore report; restarted the restored cluster for the comparison, then stopped it |
| 00:54:24 | Google Drive metadata search for the 12 Dec copy |
| 00:54:34 | checksummed all artifacts |

No row data or personal data was printed to the session or written into any report.

## Present state

No production job or restored cluster is running. Nothing was deleted or overwritten. `QUARANTINE.txt` notices
are in `F:\BabinDatabaseBackups\production\` and the production restore folder. Reports are uncommitted.

### Other local PostgreSQL servers (listener check after the hold; none started by this session)

| Port | Whose | Production data |
|---|---|---|
| 55432 | session "December 31 trial hold checklist" | its drill evidence shows the 12 Dec dump restored there; not queried. Coordinator later reported it stopped, data retained |
| 5432 | installed Windows service `postgresql-x64-17` | possible (`restore-sandbox-drill.ps1` targets it by default); not checked |
| 55417 | not identified (`D:\ClaudeCodeTemp\pgverify\data17`) | not checked |


## Ruling, 24 Dec 2026

The Owner ruled "keep it": the production backup and restore above stand as valid under DB-BACKUP-03. This replaces the "Now" and quarantine statements above. It does not cover other sessions' restores or the server on port 55417.
