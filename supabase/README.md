# supabase/

Everything the database side of Babin Rentals OS is built from: local-stack config, the SQL
migrations, edge functions, and a few helper SQL files.

**Not here:** whether a migration has been applied to the live project, and which number is live.
That changes often and is recorded in [`../docs/plans/MIGRATION_LEDGER.md`](../docs/plans/MIGRATION_LEDGER.md),
[`../PROGRESS.md`](../PROGRESS.md) and [`../docs/CURRENT_STATE.md`](../docs/CURRENT_STATE.md). Read
those, not this file.

## What is in this folder

| Path | What it is |
|---|---|
| `config.toml` | Settings for the **local** Supabase stack (ports, auth, storage, edge runtime). Not production config. |
| `migrations/` | All schema changes, one `.sql` file each. See the rules below. |
| `functions/` | Edge functions (Deno). Index in [`functions/README.md`](functions/README.md). |
| `rollbacks/` | Manual, function-only rollback scripts. Currently one file, `0164_restore_prechange_functions.sql`. Never run automatically. |
| `pglite-prelude.sql` | Stand-in for the Supabase environment (roles, `auth` schema, extensions) so migrations can be rebuilt in an in-memory Postgres. Used by `scripts/check-pglite.mjs`. |
| `preflight_0062.sql` | Read-only check to run in the SQL editor immediately before migrations 0065 and 0062. Its header explains why. |

`config.toml` points `[db.seed]` at `./seed.sql`, but that file does not exist in this checkout.

## Migrations

The folder holds 275 files. There are two naming styles:

| Style | Count | Range |
|---|---|---|
| `NNNN_slug.sql` (four digits) | 271 | `0001_enums.sql` to `0272_partner_stock_read_contract.sql` |
| `YYYYMMDDHHMMSS_slug.sql` (timestamp) | 4 | `20261124223021_...` to `20261125150654_...` |

Rules:

1. **Never renumber or rename a migration that is already in the repo.** Order is load-bearing, and
   code comments cite migrations by number. (The ledger's one exception: if two unmerged branches
   collide on a number, the later merge renumbers its own file.) `0188` and `0270` below exist twice.
2. **Claim a number before writing SQL.** Add a row to
   [`../docs/plans/MIGRATION_LEDGER.md`](../docs/plans/MIGRATION_LEDGER.md) in your branch's first
   commit. The ledger also has a "Next free number" line; check it against the files here, because it can lag.
3. **Do not apply a migration to the live project.** Write it, test it locally, and leave it to
   Babin (`CLAUDE.md`, rule N-5).
4. A migration is verified only when `npm run check:pglite` and `npm run check:lifecycle` are both
   green in the same run.

### Known gaps and duplicates

Counted from the files in `migrations/`:

| Kind | Numbers |
|---|---|
| Unused numbers (no file) | `0083`, `0084`, `0175` |
| Two files share the number | `0188` (`0188_smart_reservation_holds.sql`, `0188_staff_renting_gear.sql`) |
| Two files share the number | `0270` (`0270_email_rpc_least_privilege_and_disable_mock_payment_sends.sql`, `0270_reconcile_sign_in_events_immutability.sql`) |

The ledger explains `0175` ("unused on purpose — do not take it") and `0188`. Do not fill the gaps.

### How migrations are applied locally

`config.toml` has `[db.migrations] enabled = false` on purpose: the Supabase CLI expects
timestamp-named files and would apply this folder in the wrong order. Use the npm scripts instead
(all defined in `../package.json`):

| Command | What it does |
|---|---|
| `npm run db:start` / `db:stop` | Start or stop the local Supabase stack. |
| `npm run db:apply` | Apply every migration to the local stack, in filename order (`scripts/apply-migrations-local.mjs`). Refuses to touch anything but localhost. |
| `npm run db:list` | Show the order without applying. |
| `npm run db:rebuild` | `supabase db reset --no-seed`, then apply. |
| `npm run db:plan` | Migration planner (`scripts/plan-migrations.mjs`). |
| `npm run check:pglite` | Rebuild every migration from scratch in PGlite and run its checks. |
| `npm run check:lifecycle` | Lifecycle checks across the RPC boundary. |

Note: the comment in `config.toml` says the repo has migrations 0001-0065. It is dated 23 Aug 2026
and predates the later files, so read it as history, not as a count.

## Where to read more

- [`../docs/LOCAL_DATABASE.md`](../docs/LOCAL_DATABASE.md) - developing against a local database (written 16 Aug 2026; its banner links the newer verification runbook).
- [`../docs/plans/MIGRATION_LEDGER.md`](../docs/plans/MIGRATION_LEDGER.md) - claimed, verified and applied numbers.
- [`../docs/live/`](../docs/live/) - live-project runbooks and dated `schema_migrations_*.txt` snapshots of its migration list.
- [`../docs/runbooks/ROUTINE_BACKUP_AND_RESTORE.md`](../docs/runbooks/ROUTINE_BACKUP_AND_RESTORE.md) - backups.
- [`../docs/PERMISSIONS.md`](../docs/PERMISSIONS.md) - who may do what; migrations must not widen it.
- [`../CLAUDE.md`](../CLAUDE.md) - the hard rules (N-5 and the rest).
