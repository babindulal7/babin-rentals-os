# scripts/

Node helpers, database checks, gate runners and verification tools. Nothing in here is
part of the app bundle; `eslint.config.js` ignores `scripts/**` and `src/` never imports
from it.

This is a map, not a spec. For what each script *proves* or *changes*, open the file: many
start with a header comment saying what it does, but not all do (for example
`apply-cutover-remote.mjs` and `check-memberships.mjs` have none), so read the code before
running anything you do not recognise.

> **Status is not recorded here.** For what is applied, verified or blocked, read
> [`../PROGRESS.md`](../PROGRESS.md) and [`../docs/CURRENT_STATE.md`](../docs/CURRENT_STATE.md).
> Rules for agents: [`../docs/00_READ_FIRST.md`](../docs/00_READ_FIRST.md) and
> [`../PLAN.md`](../PLAN.md) (§6, step 4 lists the local gates).

## Read this before running anything

- Scripts that touch a hosted database (cutover, staging, remote apply, backup) are
  **user-run**. Five `check-*` / `test-*` files also connect to a hosted project (see below). Read the header first. For cutover, follow
  [`../docs/runbooks/DAY_X_CUTOVER_PROTOCOL.md`](../docs/runbooks/DAY_X_CUTOVER_PROTOCOL.md);
  for backups, [`../docs/runbooks/ROUTINE_BACKUP_AND_RESTORE.md`](../docs/runbooks/ROUTINE_BACKUP_AND_RESTORE.md).
  Agents never apply a migration to the live project (N-5 in `CLAUDE.md`).
- `wipe-user-data.mjs` (`npm run data:wipe`) deletes local data: it removes `.localdb/` and
  turns off mock seeding in `.env.mock` (read its header). Do not run it casually.
- Most `check-*` and `test-*` files and `e2e-lifecycle.mjs` run against an in-process
  (PGlite) or local database, but **five connect to a hosted Supabase project** using
  credentials from `.env.local` or the environment: `check-db.mjs`, `check-memberships.mjs`,
  `test-law6-permissions.mjs`, `test-server-side-prices.mjs` and `test-staff-logins.mjs`.
  Treat those as user-run. For any other one, confirm in the file before running. Local
  database set-up is in [`../docs/LOCAL_DATABASE.md`](../docs/LOCAL_DATABASE.md).

## What is in this folder

`scripts/` holds 154 files directly (not counting this README), plus 4 sub-folders. Counts below are files by name
prefix (including their `.test.mjs` siblings), counted with `ls scripts | grep`.

| Prefix / group | Files | What they are |
|---|---|---|
| `check-*` | 23 | Guards: migrations rebuild from scratch (`check-pglite`, `check-rebuild`), Law 6 money-grant exposure (`check-law6-*`), anonymous exposure (`check-anon-exposure`), page-shell and UI-copy lint, contrast, no fixtures, rule-document consistency, dump validity. Includes `check-contrast.cjs` and `check-db.sql`. `check-db.mjs` and `check-memberships.mjs` connect to a hosted project. |
| `test-*` | 48 | Database and behaviour regressions, one topic per file (payment guards, last-unit race, cancellation, serialized assets, MFA, receipts, pricing and so on). 4 are `.test.mjs` files that use the `node:test` runner, so run them with `node --test` (`test-data-source`, `test-electron-storage-path`, `test-i18n-review`, `test-receipt`); the other 44 are `.mjs` files, most run directly with `node`, and a few (`test-receipt.mjs`, `test-data-source.mjs`, `test-totp.mjs`) are imported as helpers. `test-law6-permissions`, `test-server-side-prices` and `test-staff-logins` connect to a hosted project. |
| `verify-*` | 14 | Verification of built sites and of the staging project (`verify-staging-*`), floor-operations acceptance, premium design, live-object checks. One is a test file (`verify-staging-readonly.test.mjs`). |
| `cutover-*` and `apply-cutover-remote.mjs`, `build-cutover-batches.mjs`, `probe-cutover-batches.mjs` | 3 + 3 | Cutover tooling. User-run only. |
| `staging-*` plus other staging tools | 2 + several | `staging-schema-preflight`, and by other prefixes: `build-staging-*`, `create-synthetic-staging-0012`, `generate-staging-*`, `remediate-staging-credentials`, `run-staging-readonly-suite`, `e2e-seed-staging-users`, `audit-issue-304-staging`. |
| `build-*` | 4 | Staging and production SQL bundles, cutover batches, staging inventory. |
| `generate-*` | 6 | Generated artefacts (PWA icons, accountant sample pack, triage CSV, staging manifests and role fixtures). |
| `audit-*` | 5 | Supabase linter and security-advisor audits, premium-token audit, issue-304 staging audit. |
| `capture-*`, `premium-*` | 4 + 2 | Screenshot and browser-interaction capture for design reviews. |
| `backup-*`, `restore-*` | 3 + 3 | Database backup and the restore-drill (`.mjs`, `.ps1`, `.test.mjs` each). |
| `dump-*`, `emit-*` | 3 + 2 | Dump catalogue facts (column defaults, views, column types) and emit seed SQL. `dump-column-defaults.mjs --write` regenerates `src/lib/__mocks__/columnDefaults.ts`. |
| `local-*` | 4 | Local database and storage helpers and the local-API guard (`local-api-guard.mjs` and its test). |
| `run-*` | 6 | Runners: `run-gates`, `run-tests`, `run-disposable-playwright`, `run-staging-readonly-suite`, `run-full-sync.ts`, and `run-gates.test.mjs`. |
| `plan-*`, `apply-*` | 2 + 2 | Migration planner (`plan-migrations.mjs` and its safety test) and the local migration applier (`apply-migrations-local.mjs`, plus `apply-cutover-remote.mjs`). |
| `e2e-*` | 2 | `e2e-lifecycle.mjs` (the lifecycle gate) and `e2e-seed-staging-users.mjs`. |
| `i18n-*` | 2 | Translation review export and import. |
| `allowed-*` | 2 | Allow-lists of anonymous functions and views, imported by other scripts. |
| Single files | rest | `completion.mjs`, `lint-progress.mjs`, `finalize-site-build.mjs`, `wipe-user-data.mjs`, `reconcile-booqable-backup.mjs`, `debug-headless.mjs`, `antigravity-gate-runner.mjs`, `rehearse-batch-0-anon-rpcs.mjs` and a few more. |

Sub-folders:

| Folder | Contents |
|---|---|
| [`archive/one-off/`](archive/one-off/README.md) | 5 retired one-off scripts. **Do not run.** |
| [`dev-tools/`](dev-tools/README.md) | Local-LLM helper scripts, not part of any gate. |
| `fixtures/` | 2 files read by tests (`cancellation-branch-boundary-candidate.sql`, `cancellation-pickup-fixture.mjs`). |
| `verification/` | 1 file, `supabase_schema_preflight.sql`. |

## `npm run` entries that call `scripts/`

From `package.json`. Entries that only run `vitest`, `tsc`, `vite` or `eslint` directly are
not listed. The first column is the command; run it as `npm run <name>`.

| Command | Runs |
|---|---|
| `gates` | `run-gates.mjs`: every local gate in order (the list is in that file) |
| `test`, `test:coverage` | `run-tests.mjs` |
| `completion` | `completion.mjs` |
| `lint:progress` | `lint-progress.mjs` |
| `lint:shell` | `check-page-shell-lint.mjs` |
| `lint:ui-copy` | `check-ui-copy.mjs`, then the `check-ui-copy` and `test-i18n-review` tests |
| `lint:transitions` | `check-transition-durations.mjs` |
| `check:pglite` | `check-pglite.mjs` |
| `check:lifecycle` | `e2e-lifecycle.mjs` |
| `check:rebuild` | `check-rebuild.mjs` |
| `check:db` | `check-db.mjs` |
| `check:dump` | `check-dump.mjs` |
| `check:contrast` | `check-contrast.cjs` |
| `check:anon` | `check-anon-exposure.mjs` |
| `check:batch-0` | `rehearse-batch-0-anon-rpcs.mjs` |
| `check:fixtures` | `check-no-fixtures.mjs` |
| `check:security` | `check-astra-phase0.mjs`, `test:operations-grants`, then `test-reset-branch-boundary`, `test-glossary-revisions`, `test-cancellation-branch-boundary` |
| `check:local-api` | `check-local-api-access.mjs` |
| `test:local-api-guards` | syntax check and tests for `check-local-api-access`, `local-api-guard`, `electron/main.cjs`, `test-electron-storage-path` |
| `db:apply`, `db:list` | `apply-migrations-local.mjs` (`db:list` adds `--list`) |
| `db:rebuild` | `supabase db reset --no-seed`, then `apply-migrations-local.mjs` |
| `db:plan`, `db:plan:reviewed`, `db:plan:selftest`, `test:db-plan-safety` | `plan-migrations.mjs` and `plan-migrations-safety.test.mjs` |
| `db:local`, `storage:local` | `local-db.mjs`, `local-storage.mjs` |
| `seed:sql` | `emit-seed-sql.mjs` |
| `data:wipe` | `wipe-user-data.mjs` |
| `test:backup` | the `backup-db`, `check-dump` and `restore-sandbox-drill` tests |
| `test:restore-drill` | the `restore-sandbox-drill` test |
| `test:staging-preflight` | `staging-schema-preflight.test.mjs`, `verify-staging-readonly.test.mjs` |
| `i18n:export`, `i18n:import`, `test:i18n-review` | `i18n-review-export.mjs`, `i18n-review-import.mjs`, `test-i18n-review.test.mjs` |
| `build:staff`, `build:client` | `check-site-env.mjs`, then `tsc` and `vite build`, then `finalize-site-build.mjs` and `verify-site-builds.mjs` |
| `verify:sites` | `verify-site-builds.mjs` |
| `test:audit-coverage` | `test-audit-trigger-coverage.mjs` |
| `test:settings` | `test-settings-table.mjs` |
| `test:saved-views` | `test-saved-views.mjs` |
| `test:operations-grants` | `test-operations-grants.mjs` |
| `test:delivery-route-security` | `test-delivery-route-branch.mjs` |
| `test:delivery-distance-band` | `test-delivery-distance-band.mjs` |
| `test:outsourced-vehicle-quote` | `test-outsourced-vehicle-quote.mjs` |
| `test:waiting-charge` | `test-waiting-charge-line.mjs` |
| `test:pricing-structures` | `test-pricing-structures.mjs` |
| `test:race` | `test-last-unit-race.mjs` |
| `test:server-contracts` | `test-unit-lifecycle-and-contracts.mjs` |
| `test:partial-return` | `test-partial-return-reservation-release.mjs` |
| `test:online-booking-n7-review` | `test-online-booking-n7-review.mjs` |
| `test:away-mode-db-gate` | `test-away-mode-db-gate.mjs` |
| `test:mfa-db-gate` | `test-mfa-db-gate.mjs` |
| `test:login-audit-db-gate` | `test-login-audit-db-gate.mjs` |

Most `test-*.mjs` files have no npm entry. Run them directly, for example
`node scripts/test-payment-guards.mjs`.

## Do not rename or move

> **These paths are pinned by something else.** Renaming or moving them breaks a gate, a
> workflow or a test. If you must change one, change every reference in the same commit and
> run `npm run gates`.

| File | Pinned by |
|---|---|
| Every file named in the `package.json` table above | `package.json` `scripts` (by path) |
| `run-gates.mjs` | `.github/workflows/ci.yml` and `mac-pr-verification.yml` syntax-check it. It also reads `ci.yml` and fails with "CI drift" if the two command lists differ. |
| `run-gates.test.mjs`, `local-api-guard.test.mjs`, `test-receipt.test.mjs` | `ci.yml` and `mac-pr-verification.yml` run them by path |
| `test-booking-financial-integrity.mjs` | `ci.yml`, `cancellation-ledger-matrix.yml` and the gate list in `run-gates.mjs` |
| `check-site-env.mjs`, `finalize-site-build.mjs`, `verify-site-builds.mjs` | `cloudflare-isolated-sites.yml` (path triggers) and the `build:*` commands |
| `generate-pwa-icons.ps1` | `mac-pr-verification.yml` |
| `apply-migrations-local.mjs`, `allowed-anon-views.mjs`, `run-disposable-playwright.mjs` | `playwright-disposable.yml` |
| `local-api-guard.mjs` | imported by `playwright.disposable.config.ts` (repo root) |
| `staging-schema-preflight.mjs`, `verify-staging-source-hashes.mjs`, `create-synthetic-staging-0012.mjs` | spawned by path from tests in `src/lib/__tests__/` (`stagingInventory20261121`, `stagingInventorySnapshot`, `stagingMigrationClassification`, `stagingSourceHashManifest`, `stagingSeedPreflight`) |
| `plan-migrations.mjs` | `plan-migrations-safety.test.mjs` copies it by name into a temporary fake repository |
| `check-pglite.mjs` | spawned by path from `completion.mjs` |
| `check-dump.mjs` | spawned by path from `cutover-user-run.mjs` |
| `fixtures/cancellation-branch-boundary-candidate.sql` | read by path from `test-cancellation-branch-boundary.mjs` |
| Helper modules imported by sibling scripts with `./` paths: `test-receipt.mjs`, `allowed-anon-functions.mjs`, `allowed-anon-views.mjs`, `local-api-guard.mjs`, `verify-staging-readonly.mjs`, `test-data-source.mjs`, `backup-db.mjs`, `test-totp.mjs`, and others | other scripts in this folder |

Also be aware:

- Source comments, migration headers and many files under `docs/` cite scripts by path
  (288 files among `docs/`, `PROGRESS.md`, `PLAN.md` and `CLAUDE.md` contain the text
  `scripts/`). Search with `git grep "scripts/<name>"` before moving anything.
- `docs/runbooks/windows-disposable-migration-manifest.json` and `windows-disposable-*`
  scripts do not exist in this checkout (this branch has no file with `windows-disposable`
  in its name). If they arrive from another branch, add them to the table above.
- Some comments name scripts that are not in this folder (for example
  `scripts/import-booqable-direct.mjs` and `scripts/check-money.mjs`, and `scripts/*.py`
  names cited in `src/lib/rentalIntelligence/`; the Python files themselves live under
  `.agents/skills/rentals-intelligence/scripts/`). They are references, not missing files to restore.
