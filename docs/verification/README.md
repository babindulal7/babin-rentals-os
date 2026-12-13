# docs/verification/ — dated evidence

This folder holds **evidence**: receipts, acceptance reports, manifests, reconciliations, and browser captures. Each file records what was checked on the date in its name (or header). **None of it is current status.** A report saying "accepted" or "passed" means it passed on that day, for that build.

For what is true now, use [`../CURRENT_STATE.md`](../CURRENT_STATE.md) and [`../../PROGRESS.md`](../../PROGRESS.md). [`../00_READ_FIRST.md`](../00_READ_FIRST.md) Rule 3 covers how to treat dated measurements, and Rule 4 covers old blocker counts. `00_READ_FIRST.md` section 3 does not list this folder, so Rule 3 is the rule that applies.

Counts below come from `ls` and `find` in the branch where this README was written, and they include this README. They drift as files are added.

## What is here

There are 198 files at the top level (including this README) and 7 sub-folders. In total, 1340 files are under this folder; most of them are screenshots and captures inside the sub-folders.

## Top-level files, grouped by filename prefix

The 198 files fall into these groups. The prefix is the start of the file name.

| Prefix | Files | What the files are |
|---|---|---|
| `T0-` / `T0_` to `T9-` / `T9_` | 67 | Evidence per task card (see [`../plans/`](../plans/README.md)). By track: T0 has 2, T1 has 19, T2 has 7, T3 has 20, T4 has 2, T5 has 1, T7 has 10, T8 has 1, T9 has 5. Names ending `_DESIGN` are design notes for a card; `_VERIFICATION` and `_ACCEPTANCE` are check results. There are no top-level files for T6 or T10. |
| `STAGING_` | 31 | The staging environment: SQL inventories, role fixtures, installation manifests, hosted rehearsals and acceptance, drift reports, credential-rotation receipt, and helper SQL files. |
| `staging_` (lower case) | 1 | `staging_migrations_0260_to_0269_bundle.sql`, one staging migration bundle. |
| `ASTRA_` | 24 | JSON checkpoints and results from the ASTRA runs of 20 to 23 October 2026, plus one `ASTRA_MASTER_REPAIR` note. |
| `SUPABASE_` | 7 | Migration ledger, schema drift, RLS role matrix, security acceptance, performance baseline, and release-gate reports. |
| `PR_TRIAGE_` | 4 | Pull-request triage lists. |
| `REMOTE_BRANCH_` | 4 | Remote-branch audits and triage. |
| `CONFLICT_` | 3 | Conflict audit, resolution, and main-integration notes from early November 2026. |
| `CLOSED_UNMERGED_PR_RECOVERY_` and `ANTIGRAVITY_PR_RECOVERY_` | 2 | Recovery notes for closed or unmerged pull requests. |
| Everything else | 55 | One-off reports with no shared prefix, including this README. Two clusters stand out: 2 files start `GEMINI_` and 2 start `SHADCN_`. |

Nine of the 198 names begin with `STAGING_` and end in `.sql`, and the one lower-case `staging_` file is also SQL. These are helper or bundle scripts kept as evidence of what was run on staging; do not run them from here without reading their headers.

Two words in file names are useful for searching. `ACCEPTANCE` appears in 31 of the 198 names and `RECONCILIATION` appears in 15. For example, `ls | grep ACCEPTANCE` finds the acceptance reports.

## Sub-folders

| Folder | Files | What is in it |
|---|---|---|
| [`premium-design/`](premium-design/) | 985 | Screenshots, geometry checks and capture scripts from the premium-design verification passes (folders such as `before/`, `after/`, `current-20261023-0225/`, `reverify-20261021-2327/`). |
| [`booking-operations-20261024/`](booking-operations-20261024/README.md) | 98 | The booking-operations verification pass of 24 October 2026: before and after captures, a visual matrix, a patch, and its own README. |
| [`astra-responsive-2026-10-21/`](astra-responsive-2026-10-21/) | 19 | Responsive-layout captures and regression notes from 21 October 2026. |
| [`coss-booking-search-2026-10-24/`](coss-booking-search-2026-10-24/README.md) | 14 | Booking-search layout captures at several widths, with its own README. |
| [`astra-current-responsive-2026-10-23/`](astra-current-responsive-2026-10-23/) | 10 | Responsive screenshots (today, catalogue, new rental) from 23 October 2026, plus `results.json`. |
| [`astra-guard-responsive-2026-10-23/`](astra-guard-responsive-2026-10-23/) | 9 | Responsive screenshots (today, catalogue, new rental) from 23 October 2026, plus `results.json`. |
| [`nemotron/`](nemotron/) | 7 | Nemotron QA lane notes: lifecycle coverage, role security matrix, request baseline, responsive matrix, release gates, a Claude review, and proposed patches. |

## Do not move or rename

Scripts and tests find files here by exact path. This list comes from `git grep` over `scripts/` and `src/`. It may not be complete, so search again before moving anything.

| Path | Who uses it |
|---|---|
| `STAGING_SQL_INVENTORY_2026-11-16.json`, `STAGING_SQL_INVENTORY_2026-11-21.json` | Three tests under `src/lib/__tests__/` (`stagingInventory20261121`, `stagingInventorySnapshot`, `stagingSeedPreflight`); `scripts/create-synthetic-staging-0012.mjs`. |
| `STAGING_SQL_INVENTORY_*.json` (new ones) | `scripts/build-staging-inventory.mjs` writes them; `scripts/staging-schema-preflight.mjs` reads them. |
| `STAGING_ROLE_FIXTURES.json` | `scripts/generate-staging-role-fixtures.mjs` writes it; `scripts/generate-staging-nine-role-sql.mjs` and `scripts/run-staging-readonly-suite.mjs` read it. |
| `STAGING_NINE_ROLE_SEATS_SETUP.sql` | `scripts/generate-staging-nine-role-sql.mjs` writes it. |
| `STAGING_MIGRATIONS_0262_TO_0268_BUNDLE.sql` | `scripts/build-staging-bundle.mjs` writes it. |
| `STAGING_ISSUE_304_AUDIT_2026-11-23.md`, `STAGING_CREDENTIAL_ROTATION_RECEIPT_2026-11-23.md`, `STAGING_T1_17_AAL2_RECEIPT_2026-11-23.md` | Written by `scripts/audit-issue-304-staging.mjs`, `scripts/remediate-staging-credentials.mjs`, `scripts/verify-staging-mfa-flow.mjs`. |
| `T1-02_STAGING_APPLY_MANIFEST_DRAFT_2026-11-20.json` | `scripts/generate-staging-manifest-draft.mjs` writes it. |
| `T9-01_BOOQABLE_CATALOGUE_MATCH_REPORT_2026-11-22.md`, `..._2026-11-23.md`, `booqable_migration_exceptions.csv` | `scripts/reconcile-booqable-backup.mjs` writes them. |
| `T9-09_USABILITY_TEST_ROUNDS_PROTOCOL_2026-11-23.md` | `scripts/verify-usability-test-protocol.mjs` reads it. |
| `FLOOR_OPERATIONS_ACCEPTANCE_RECEIPT_2026-11-19.md` | `scripts/verify-floor-operations-acceptance.mjs` |
| `audit_supabase_security_raw.json` | `scripts/audit-supabase-security-advisor.mjs` writes it. |
| `P0-01_RESTORE_DRILL_EVIDENCE_2026-11-24.md` | `scripts/restore-sandbox-drill.mjs` and `.ps1` write it when the drill runs. It is not tracked in this branch. |
| `OWNER_RULINGS_RECONCILIATION_2026-11-18.md`, `T1-04_BATCH_0_ANON_RPCS.md`, `T1-09_TRANSACTIONAL_EMAIL_DELIVERABILITY_VERIFICATION_2026-11-22.md`, `T1_RELEASE_PR_REVIEW_2026-11-16.md`, `T3_ACCEPTANCE_RECONCILIATION_2026-11-20.md`, `T3_ROADMAP_RECONCILIATION_2026-11-19.md` | Read by tests under `src/lib/__tests__/`. |
| `premium-design/` | `scripts/premium-visual-capture.mjs`, `scripts/verify-premium-design.mjs`, `scripts/audit-premium-tokens.mjs` write into it. |
| `booking-operations-20261024/` | Its own `browser-playwright.mjs` has this folder path built in. |

## Related

- [`../audits/README.md`](../audits/README.md): dated audits, kept apart from evidence receipts.
- [`../plans/README.md`](../plans/README.md): the task cards that many `T*` files report on.
- [`../README.md`](../README.md): the map of all of `docs/`.
