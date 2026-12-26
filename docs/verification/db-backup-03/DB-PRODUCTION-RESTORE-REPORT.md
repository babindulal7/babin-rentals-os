# DB-PRODUCTION-RESTORE-REPORT

**Result: restored and reconciled. All data matches; every catalog difference is explained.**

| Field | Value |
|---|---|
| Target | separate new PG 17.12 cluster, 127.0.0.1:55442 only; never the staging cluster |
| Outbound | no `pg_net`, `pg_cron`, FDW or subscription; no Booqable, email, payment, SMS or webhook credential |
| App access | none; no browser or app was pointed at it |
| Checksum before restore | match |
| `pg_restore` | **exit 1**, 3 errors, 197 s |
| Roles script | 1 expected error (`supabase_admin` already exists) |
| Elapsed, init to stopped cluster | 765 s (12 m 45 s) |
| Evidence | `F:\BabinDatabaseBackups\recovery-evidence\restore-production-2026-12-24T00-37-59-397Z\` (encrypted; cluster stopped) |

Errors: the same three `supabase_vault` errors as staging. Production held 0 vault secrets.

## Restored schemas (tables)

auth 27, public 187, storage 10, realtime 8, record_editor_private 2, supabase_migrations 1, vault 1,
backup_2026_09_08 15, backup_2026_09_22 20, bakery_archive 20.

## Comparison with the same-snapshot source manifest

| Category | Matched |
|---|---|
| Tables (row count + content hash) | 290 / 290 |
| Numeric totals | 395 / 395 |
| Status counts | 181 / 181 |
| Terminal-state markers | 60 / 60 |
| Functions, views, policies, RLS flags, column grants, function grants | all |
| Triggers, event triggers, sequences, migration history (309 rows) | all |
| Table grants | 10 / 11 schemas |
| Constraints / indexes | 6 / 8 and 7 / 8 schemas |
| Extensions | 5 / 6 |

The 8 differences are the same as staging's (6 vault stub, 1 extension grant set, 1 pair of re-parenthesised
CHECK constraints, diffed row by row against hosted production).

## Note

The restored cluster's files contain production personal data. They are EFS encrypted. Removing them is the
Owner's decision (deletion is on hold).
