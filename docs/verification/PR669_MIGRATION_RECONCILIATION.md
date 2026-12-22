# PR 669 migration reconciliation

Status: **OPEN**. The candidate is not release-ready. Migration conflicts are resolved in the
repository (numbering, content, ledger). Replay and lifecycle results for the final candidate
are recorded in `PR669_FULL_GATE_RESULTS.md`, not here.

Candidate branch: `consolidation-669-20261220` (local, not pushed). PR #669 remote head is
`376d3632b`. Base is `origin/main` at `ddadbde3a`.

## 1. Evidence used

| Source | What was read | How |
| --- | --- | --- |
| Repository, candidate line | every file in `supabase/migrations/` | `ls` of the worktree |
| Repository, main | `supabase/migrations/` at `origin/main` (`ddadbde3a`) | `git ls-tree` |
| Repository, PR 669 remote | `supabase/migrations/` at `376d3632b` | `git ls-tree` |
| Repository, Phase A and security lines | `66f2075e8`, `aa8b8bb02` | `git ls-tree`, `git log --diff-filter=A` |
| Repository, release line | `d85abc3c2` | `git ls-tree` |
| Staging | `list_migrations` on project `klhmsrunqrdxjudyhnkm` (`babin-staging`) | read only |
| Production (live) | `list_migrations` on project `sxguwvgoserhdolewibb` (`babindulal7's Project`) | read only |

The repo's own docs name `klhmsrunqrdxjudyhnkm` as staging and `sxguwvgoserhdolewibb` as
production. No SQL was executed against either project. No migration was applied.

Limits of this evidence: `list_migrations` returns names and versions, not bodies. Content
equality between the repository file and the applied migration is **not verified** for any
migration, including `0305` and `0322`. A body comparison would need a read of
`supabase_migrations.schema_migrations.statements`, which was not done.

## 2. Applied state of the migrations this candidate touches

| File (candidate) | Purpose | Source commit | Staging | Production | Collision | Resolution |
| --- | --- | --- | --- | --- | --- | --- |
| `0188_smart_reservation_holds.sql` and `0188_staff_renting_gear.sql` | two files share version 0188 | main | applied (both) | applied (both) | duplicate version number on main | keep both; applied history is not renumbered |
| `0291_live_only_external_hold_conflict_checks.sql` | external-hold checks | main | applied | **not in list** | staging and production differ | not created by this candidate; owner to confirm production state before release |
| `0293_settings_server_contract.sql` | settings server contract | main, edited by pilot `80ffda92a` | not applied | not applied | — | edited in place (unapplied); bundle section synced |
| `0297_settings_revisions_and_reasons.sql` | settings revisions | main, edited by pilots `80ffda92a` and `a336d6104` | not applied | not applied | — | edited in place (unapplied); bundle section synced |
| `0305_client_message_processor_service_only.sql` | service-only processor | main | applied | applied | — | unchanged on candidate; content equality not verified |
| `0319_client_message_events_hardening.sql` | staff exclusion and no delete policy | PR 677 `029c62933`, its content carried into `e6b0520a2` (not a merge of that commit) | not applied | not applied | divergent versions on main, PR 669 and candidate | edited in place (unapplied); candidate version is the 677-corrected one |
| `0320_sweep_2026_12_18_fixes.sql` | sweep fixes | PR 666 squash `c328c7e24` | not applied | not applied | reverted on main (`ddadbde3a`) | removed (unapplied, so no applied history is rewritten) |
| `0321_law6_money_write_guard_and_id_verification.sql` | Law 6 write guards | PR 666 squash `c328c7e24` | not applied | not applied | reverted on main | removed; guard content re-landed as `0327` |
| `0322_law6_clients_credit_guard.sql` | client credit guard | PR 668 / 669 chain | **applied** | **applied** | — | must match applied body: **not verified** |
| `0323_os02_invoice_numbering_server_owned.sql` | invoice numbering | PR 668 chain | not applied | not applied | — | unchanged |
| `0324_os02_credit_note_numbers_and_client_identity_columns.sql` | credit note numbers | PR 668 chain | not applied | not applied | — | unchanged |
| `0325_collateral_documents_row_scope.sql` | collateral row scope | PR 674 (`R-1219.14`) | not applied | not applied | number also claimed by the security patch | keeps `0325` |
| `0326_os03_coordinator_delivery_booking.sql` | coordinator delivery booking | PR 672 | not applied | not applied | the other session has an untracked `0326_law6_floor_cost_and_id_write_guards.sql` in the main checkout | not in the candidate; that file is not ours |
| `0327_law6_money_write_guards.sql` | Law 6 money write guards, re-landed | PR 677 / `e6b0520a2` | not applied | not applied | replaces removed `0321` | unchanged |
| `0328_backend_security_hardening.sql` | backend security patch (grants, TRUNCATE, direct DML) | security commit `aa8b8bb02`, was `0325_backend_security_hardening.sql` | not applied | not applied | `0325` already used by collateral | **renumbered to `0328`**; the next free number in `MIGRATION_LEDGER.md` |

Status of the renumber: landed in `710cff19d` (unverified: not replayed).

## 3. Collisions, resolutions and what was not changed

1. **Duplicate `0188`.** Both files are applied on both environments. They are kept as they are.
2. **`0319` divergence.** Three versions exist: main's, the PR 669 remote's and the 677-corrected
   candidate version. None is applied, so the candidate version is canonical. It removes both
   delete policies and adds the staff exclusion to the two client views.
3. **`0320` and `0321` removal.** Main's revert (`ddadbde3a`) deleted them. Neither is applied
   on staging or production, so the revert rewrites no applied history. The guards are restored
   as `0327`.
4. **`0325` collision.** The collateral migration keeps `0325`. The security migration moves to
   `0328`.
5. **`0326` collision.** The candidate keeps the PR 672 coordinator migration. The other
   session's untracked floor-guard migration in the main checkout is not part of any branch and
   is not included.
6. **Uncommitted changes in the main checkout** to `0298`, `0300`, `0301`, `0315`, `0316` and
   `0319` belong to another session. They are not in the candidate, and they must be reconciled
   by that session before they can land.
7. **Applied-body verification gap.** `0305` and `0322` are applied, but this candidate's copies
   have not been checked against the applied bodies. Until they are, a body mismatch is an open
   risk on both environments.
8. **Production drift at `0291`.** Staging has `0291_live_only_external_hold_conflict_checks`.
   The production list does not. This candidate does not change `0291`. The owner needs to
   confirm the production state before release. This item is a release blocker until then.

## 4. Planned changes on this branch

- Renumber the security migration from `0325` to `0328`, update its header comment, and update
  the tests and planner that name `0325`. This is the next commit.
- Add ledger rows for `0327` and `0328`, and mark `0320` and `0321` as removed by the revert.
- Keep every edited migration unapplied. Any change to an applied migration is refused.

## 5. Security checks on the migrations

These checks are required by the consolidation brief. Status is stated as of this file's
writing. Test results are in `PR669_SECURITY_ACCEPTANCE.md`.

- No unintended privilege escalation: **pending** the security patch tests and the pglite
  replay.
- No regression in custody rules: **pending** the lifecycle replay.
- No financial-data exposure: `0327` and `0322` keep money writes refused for money-blind roles;
  pglite replay **pending** on the final candidate.
- No destructive operations against operational history: the candidate deletes only `0320` and
  `0321`, neither applied. No data is written by any candidate migration.
- No reduction of audit logging: **not verified** for `0328` until its replay runs.

## 6. Outstanding database risks

- `0291` drift between staging and production (§3.8).
- Applied-body equality for `0305` and `0322` (§3.7).
- Every unapplied migration needs a staging rehearsal and owner approval before any live apply.
  Nothing here is applied to live (N-5).
- Main has no `0322_law6_clients_credit_guard.sql` file, although 0322 is applied on staging and
  production. This branch carries it, so merging this branch closes that gap on main.
