# RC-21 Migration reconciliation (FIX-02, FIX-04)

22 Dec 2026. Applied state read with `list_migrations` (read-only) on live `sxguwvgoserhdolewibb` and staging `klhmsrunqrdxjudyhnkm`, both Postgres 17. No hosted database was changed.

## Applied state, 0291 and up

| Number | Repo file | Staging | Live |
|---|---|---|---|
| 0291 | live_only_external_hold_conflict_checks | applied 13 Dec | **missing** |
| 0292 | definer_views_read_only_and_row_scoped | applied | applied |
| 0293 | settings_server_contract | applied 20 Dec | **missing** |
| 0294 | read_booking_for_change_money_and_vat | applied 20 Dec | **missing** |
| 0295 | definer_views_staff_scope | applied | applied |
| 0296 | booking_rules | applied 20 Dec | **missing** |
| 0297 | settings_revisions_and_reasons | applied 20 Dec | **missing** |
| 0298, 0300 | payment security RPC hardening, identity doc privacy | missing | missing |
| 0301 | partial_pickup_quantity_guards | applied 21 Dec | **missing** |
| 0302 | dual_purpose_qr_tokens | missing | missing |
| 0303 | damage_finding_decline | applied 20 Dec | **missing** |
| 0305 | client_message_processor_service_only | applied | applied |
| 0306 to 0321 | bug-review and Law 6 batches | missing | missing |
| 0322 | law6_clients_credit_guard | applied | applied |
| 0323 to 0349 | RC line | missing | missing |

**0303 and the dashboard (FIX-04):** 0303 is on staging only. Any screen that calls `decline_damage_finding` fails on live until 0303 is applied. **0291 vs 0302:** 0291 is staging-only by design (its name says live-only checks were captured); 0302 is on neither.

## Collisions and renumbering

Nothing from 0323 up is applied on either database, so renumbering is safe (no applied number moved).

| Was | Now | Why |
|---|---|---|
| PR #687 `0329_external_hold_sync_sums_bulk_lines` | **0335** | 0329 is backend security hardening on the RC line |
| PR #690 `0329_staff_profiles` | **0336** (reserved) | Same collision; PR deferred |
| 0334 purchase threshold (#688) | 0334 | No collision |
| 0337 to 0339 | free | Left free on purpose |

Ledger (`docs/plans/MIGRATION_LEDGER.md`) and `stagingInventory20261121.test.ts` (344 local files) are updated. Next free number: 0350.

## Checks run on the candidate

| Check | Result |
|---|---|
| Clean replay, all 344 migrations, PGlite (`check:pglite`) | exit 0, 0 failed, 303 definer functions pinned, 0 violations |
| Lifecycle (`check:lifecycle`), same run | 159/159 |
| Rollbacks 0345 to 0349 exist and drop only their own objects | unit test `migrationRollbacks0346to0349.test.ts` and 0345 revert, green |
| Negative proof | Lifecycle 138/150 with 0346 to 0349 removed; 137/146 with 0345 removed |
| 0349 pre-check | Refuses to apply if duplicate `provider_ref` rows exist |
| Upgrade-path test (live schema + RC migrations) | **NOT RUN.** Needs a copy of the live schema; staging is the closest and is ahead of live |
| Postgres 17 concurrency (two sessions racing) | **NOT RUN.** PGlite is single-connection. Needs a local Postgres 17 or a staging branch |

## Backup-first staging plan (not executed)

1. Babin takes a staging backup (Supabase dashboard, or `pg_dump`) and confirms.
2. Pre-check: `select version from supabase_migrations.schema_migrations` shows 0322 present and 0323 absent; `select provider, provider_ref, count(*) from payment_intents where provider_ref is not null group by 1,2 having count(*)>1` returns no rows (0349 needs this).
3. Apply in number order: 0298, 0300, 0302, 0306 to 0321, then 0323 to 0335 and 0340 to 0349. One migration per transaction. Stop at the first error.
4. Post-check after each: the migration's own post-condition block raises if it failed; then `npm run check:lifecycle` against staging is not possible, so run the lifecycle steps' SQL by hand for 0345 to 0349.
5. Recovery: 0322, 0330 to 0334 and 0345 to 0349 have `supabase/rollbacks/<n>_revert.sql`. **0323 to 0329, 0335 and 0340 to 0344 have no revert file**, so for those the backup is the recovery. 0349's recompute of paid and outstanding is not undone by its revert, so restore from the backup if those figures must go back.
6. Live follows only after staging has run the trial for a day, with a fresh live backup, and Babin's yes (N-5).
