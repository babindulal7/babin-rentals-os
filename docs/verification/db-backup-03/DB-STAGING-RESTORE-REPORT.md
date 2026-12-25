# DB-STAGING-RESTORE-REPORT

**Result: restored and reconciled. All data matches; every catalog difference is explained.**

| Field | Value |
|---|---|
| Target | new PG 17.12 cluster, 127.0.0.1:55441 only, `wal_level=minimal`, replication off; not hosted staging |
| Outbound | no `pg_net`, `pg_cron`, FDW or subscription; no integration credentials configured |
| Checksum before restore | match |
| `pg_restore` | **exit 1**, 3 errors, 219 s |
| Roles script | 1 expected error (`supabase_admin` already exists) |
| Elapsed, init to report | 458 s (first stop timed out on the shutdown checkpoint; cluster confirmed stopped later) |
| Evidence | `F:\BabinDatabaseBackups\recovery-evidence\restore-staging-2026-12-24T00-28-38-760Z\` |

## Errors — all from the missing `supabase_vault` extension

1. `schema "vault" already exists` (created by the platform shim before restore)
2. `extension "supabase_vault" is not available`
3. `extension "supabase_vault" does not exist` (its comment)

**Missing dependency:** `supabase_vault`, replaced by a fail-closed stub. Staging held 0 vault secrets.

## Restored schemas

auth 27 tables, public 188, storage 10, realtime 10, record_editor_private 2, supabase_migrations 1, vault 1.

## Comparison with the same-snapshot source manifest

| Category | Matched |
|---|---|
| Tables (row count + content hash) | 238 / 238 |
| Numeric totals | 283 / 283 |
| Status counts | 167 / 167 |
| Terminal-state markers | 48 / 48 |
| Functions, views, policies, RLS flags, column grants, function grants | all |
| Triggers, event triggers, sequences, migration history | all |
| Table grants | 7 / 8 schemas |
| Constraints / indexes | 5 / 7 and 6 / 7 schemas |
| Extensions | 5 / 6 |

## The 8 differences

| Difference | Cause |
|---|---|
| vault constraints, indexes, extension, functions, view, function grants (6) | the stub stands in for `supabase_vault` |
| `extensions` table grants | 16 extra owner grants to the local superuser on two `pg_stat_statements` views |
| `public` constraints | 2 CHECK definitions re-parenthesised by dump/restore; diffed row by row against hosted staging, logic identical |
