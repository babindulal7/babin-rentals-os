# DB-STAGING-BACKUP-MANIFEST

| Field | Value |
|---|---|
| Identity | `klhmsrunqrdxjudyhnkm`, database `postgres`, system id `7703759698107299042`, PG 17.11 |
| Start / finish (UTC) | 2026-12-24 00:19:56 / 00:23:05 (189 s) |
| Backup cutoff | 2026-12-24 00:19:59.766666 UTC (06:04:59 NPT), LSN `4/91000000` |
| Database size | 37,443,251 bytes; 1 active session at start |
| Tools | pg_dump, pg_dumpall, pg_restore, psql 17.12 |
| Archive | custom format, compression 6 — 3,715,457 bytes |
| `pg_dump` | exit 0, 117 s, no warnings |
| Roles | `pg_dumpall --roles-only --no-role-passwords`, exit 0, no warnings — 5,985 bytes |
| Readability | `pg_restore --list` exit 0, 5,904 entries, 238 table-data entries |
| Source manifest | 806 entries (same snapshot) |
| Location | `F:\BabinDatabaseBackups\staging\2026-12-24T00-19-56-127Z\` |

**Included:** every schema readable by `postgres` — application data, auth, storage metadata, RLS policies,
functions, triggers, views, constraints, indexes, sequences, grants, publications, event triggers, migration history; role definitions.

**Excluded:** role passwords; Storage object files; Edge Functions and their secrets; project, Auth and API settings;
server configuration. Managed schemas (`auth`, `storage`, `realtime`, `vault`, `extensions`, `graphql*`, `pgbouncer`)
are in the archive as dumped, but on a hosted Supabase target the platform owns most of them.
