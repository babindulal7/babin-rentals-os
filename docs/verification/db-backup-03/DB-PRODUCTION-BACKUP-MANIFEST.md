# DB-PRODUCTION-BACKUP-MANIFEST

| Field | Value |
|---|---|
| Identity | `sxguwvgoserhdolewibb`, database `postgres`, system id `7637215626725903220`, PG 17.6 |
| Start / finish (UTC) | 2026-12-24 00:23:21 / 00:26:58 (216 s) |
| **Recovery point** | 2026-12-24 00:23:24.83748 UTC (**06:08:24 NPT**), LSN `10/2F000000` |
| Database size | 58,395,795 bytes; 1 active session at start (load negligible; production not stopped) |
| Tools | pg_dump, pg_dumpall, pg_restore, psql 17.12 |
| Archive | custom format, compression 6 — 5,839,373 bytes |
| `pg_dump` | exit 0, 125 s, no warnings |
| Roles | `pg_dumpall --roles-only --no-role-passwords`, exit 0, no warnings — 5,511 bytes |
| Readability | `pg_restore --list` exit 0, 6,037 entries, 290 table-data entries |
| Source manifest | 1,005 entries (same snapshot) |
| Location | `F:\BabinDatabaseBackups\production\2026-12-24T00-23-21-976Z\` |

Included and excluded objects: as in `DB-STAGING-BACKUP-MANIFEST.md`; production also carries
`backup_2026_09_08`, `backup_2026_09_22` and `bakery_archive`.

Read-only throughout: no record, setting, policy, trigger or migration was changed.

## What this backup does NOT contain

The 7 bookings, 1 client, 4 invoices and 2 payments present in the 12 Dec dump are **not in production now**,
so they are not in this backup either. Keep the 12 Dec dump. See `DB-FINANCIAL-RECONCILIATION.md`.
