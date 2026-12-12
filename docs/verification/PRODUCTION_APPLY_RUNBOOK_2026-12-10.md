# Production apply runbook — 10 December 2026

**Target:** production `sxguwvgoserhdolewibb` (named as production in T1-10, `P0_BLOCKER_LEDGER.md`).
**Who:** Babin only (N-5). An agent wrote this; no agent applies it.
**Why now:** production lets every signed-in user call `allocate_payment_intent`, which has no
role check, plus the payment-link and email RPCs. A portal client could mark a payment paid.
See `BACKEND_AUDIT_2026-12-10.md` §1.

---

## 0. Before anything

1. **Back up.** Follow `T1-12_BACKUP_ROUTINE_AND_RECOVERY_PROTOCOL_2026-11-23.md`. You need a full
   `.sql` dump that passes `npm run check:dump`, not only CSVs.
2. **Merge first.** Merge the PR carrying 0274–0276 so production gets files that CI checked.
3. **Rehearse on staging** (`klhmsrunqrdxjudyhnkm`) in the same order. Staging is missing
   0272, `20261125150654`, 0274, 0275 and 0276.

## 1. Read these two before applying (production differs from the repo here)

- **0269 (`mfa_provider_proof_and_session_safety`).** Production already has
  `record_staff_mfa_enrolment`. It also has `validate_mfa_provider_proof`, `log_sign_in_event`
  and `auth_is_aal2`, which no repo file creates. Production's 0267–0269 came from the unnamed
  rows `20261123000261…269` and are **not** the repo versions. Diff 0269 against production
  (`pg_get_functiondef`) before applying. It uses `create or replace`, so it overwrites
  production's bodies with the repo's.
- **0047.** `db:plan` lists `0047_seed_reference_corpus` as pending because production recorded
  it under the old name `0047_seed_tail_b917_equipment_line`. **Do not apply 0047**: it is seed
  data, and production already has its own rows.

## 2. Apply order

Apply in this order and stop at the first error. Each file ends with a `$verify$` block that
raises if its post-condition fails.

| # | File | What it does | Risk |
|---|---|---|---|
| 1 | `0269_mfa_provider_proof_and_session_safety.sql` | MFA RPCs (read §1 first) | medium: overwrites drifted bodies |
| 2 | `0270_email_rpc_least_privilege_and_disable_mock_payment_sends.sql` | email/reminder RPCs to service_role only | low |
| 3 | `0271_payment_allocation_service_only.sql` | **closes the payment hole** | low |
| 4 | `0272_partner_stock_read_contract.sql` | partner stock views | low |
| 5 | `0273_reconcile_sign_in_events_immutability.sql` | sign-in history append-only | low |
| 6 | `0274_close_external_hold_sync_bypass_and_drift_grants.sql` | hold-sync guard, anon off drift functions | low |
| 7 | `0275_null_safe_staff_role_guards.sql` | 8 delivery/rider/calendar guards made NULL-safe | low |
| 8 | `0276_rls_initplan_wrap_auth_calls.sql` | 17 policies, performance only | low |
| 9 | `20261124223021_backend_stabilization_search_paths_and_subrental_constraint.sql` | pins 6 search_paths, validates a constraint | low* |
| 10 | `20261124223053_backend_stabilization_targeted_foreign_key_indexes.sql` | 10 indexes, drops 2 duplicates | low |
| 11 | `20261124223115_backend_stabilization_client_policy_initplans.sql` | client policy initplans | low |
| 12 | `20261125150654_cancellation_branch_boundary.sql` | cancelled-booking guards | medium: new triggers |

\* #9 runs `validate constraint booking_lines_subrental_return_by_required`. Checked read-only
on production on 10 Dec: the constraint is `NOT VALID` and **0 rows violate it**, so it will pass.
Re-check on the day if sub-rentals were added since then:
`select count(*) from booking_lines where line_type = 'Sub-rental' and subrental_return_by is null;`

**Fastest safe path if you can only do one thing today:** apply #3 (0271) alone. It is two
`revoke`s and one `grant`, and closes the critical hole.

## 3. After applying

1. **Function drift should be empty, apart from the four drift-only functions you decide on:**
   ```
   npm run db:function-drift -- --sql > /tmp/drift.sql   # run that query on production
   # save the JSON rows to docs/live/function_drift_sxguwvgoserhdolewibb_<date>.json
   npm run db:function-drift -- --report docs/live/function_drift_sxguwvgoserhdolewibb_<date>.json
   ```
2. **Linter:** Dashboard → Advisors. "Duplicate Index", "Function Search Path Mutable" and the 17
   `auth_rls_initplan` rows should be gone.
3. **Smoke test:** sign in as Coordinator and create a delivery job. Sign in as a portal client
   and open a booking. Pay a test intent through the real Fonepay callback, not from the browser.
4. **Snapshot:** export `schema_migrations` to `docs/live/schema_migrations_<date>.txt` and run
   `npm run db:plan <file>`. Pending should be 0, except 0047 (§1).

## 4. Dashboard settings (no SQL)

- **Auth → Passwords → Leaked password protection: ON.** It is off on both projects.

## 5. Undo

Each migration header has a one-line revert. The 0271 revert re-opens the payment hole, so don't
revert 0271.

## 6. What was applied on 10 December 2026 (log)

Babin's instruction was "apply fix to production". Claude applied the following to production
`sxguwvgoserhdolewibb` through the Supabase connector (`apply_migration`). Each one is recorded in
`supabase_migrations.schema_migrations` under a connector timestamp version with the name shown.
Before the first apply, the pre-apply state was written to
`docs/live/ROLLBACK_PRODUCTION_2026-12-10.sql`.

| Order | Migration | Result |
|---|---|---|
| 1 | 0271 payment-allocation-service-only | applied. `authenticated` can no longer execute `allocate_payment_intent`, `create_payment_intent` or `create_booking_payment_link`; `service_role` can still execute `allocate_payment_intent`. Production had 0 `payment_intents`, so nothing used these. |
| 2 | 0270 email-rpc-least-privilege | applied. Its own `begin/commit` was removed, because the connector wraps each apply in a transaction. `process_due_payment_reminders` is service-only. |
| 3 | 0274 external-hold sync bypass | applied, and its verify block passed. `sync_external_holds` now has the `v_role is null` guard. Anon can no longer execute it or the drift functions. |
| 4 | 0275 null-safe role guards | applied, and its verify block passed. All 8 functions use `coalesce(v_role, '')`. Before the apply, their production bodies were byte-identical to the repo's pre-fix bodies once CRLF line endings were ignored. |
| 5 | 0276 RLS initplan wrap | applied, with one production-only variant: `external_holds_staff_write` wraps **production's own** policy text, because it differs from the repo's text (roles, WITH CHECK, subquery form). The other 16 policies were identical to the repo. |

**Verified after the apply (read-only queries on production):**
- Grants on all 13 touched functions are as described in the table.
- All 17 policies: no `auth.uid()` left unwrapped.
- Linter:
  - `auth_rls_initplan` went from 26 to 9.
  - The 9 that remain are mostly the client policies that the still-pending `20261124223115` wraps, plus `external_holds_staff_select`.
  - Anon-executable SECURITY DEFINER functions went from 61 to 56.
  - Authenticated-executable SECURITY DEFINER functions went from 246 to 239.
- Function drift went from 16 differences to 8 (`docs/live/function_drift_sxguwvgoserhdolewibb_2026-12-10_after_apply.json`):
  - 7 functions exist only on production (O-31). Apart from `auth_is_aal2`, none of them is anon-executable.
  - `auth_can_view_money` is stricter on production than in the repo. Production stays as it is (B-1).

**Still pending on production (not applied; each needs its own review):**
- 0269 (diff first, §1)
- 0272
- 0273
- `20261124223021`, `20261124223053` and `20261124223115`
- `20261125150654`
- 0047 must never be applied (§1).

The Dashboard setting in §4 is still off.

**Not yet done:** the §3 smoke test with real sign-ins (Coordinator delivery job, portal client
booking view). Claude cannot sign in as staff. This is the first thing to do on the floor.

## 7. Runbook §3 check, run on production (read-only)

| Step | Result |
|---|---|
| 1. Function drift | Done. 8 differences left, saved to `docs/live/function_drift_sxguwvgoserhdolewibb_2026-12-10_after_apply.json`. The 7 production-only functions stay until O-31 is decided. |
| 2. Linter | Partly. `auth_rls_initplan` 26 → 9. "Duplicate Index" (2) and "Function Search Path Mutable" (6) are **still present**. Their fixes are in pending `20261124223053` and `20261124223021`, not in the applied set, so the runbook's expectation was wrong for this step. |
| 3. Sign-in smoke test (Coordinator delivery job; portal client booking; Fonepay test) | **Not run.** Claude cannot sign in as staff or a client. Babin must run it. |
| 4. Snapshot and planner | Done. `docs/live/schema_migrations_2026-12-10_after_apply.txt` (282 rows). `db:plan` shows **8 pending, not 0**: 0047 (seed_reference_corpus), 0269, 0272, 0273, `20261124223021`, `20261124223053`, `20261124223115`, `20261125150654`. Per the runbook, 0047 must not be applied. Follow-up: the planner reported three unexplained rows. `0260 online_payment_refunds_and_reconciliation` was a planner bug (live stores the name without the number prefix) and is fixed in `scripts/plan-migrations.mjs`. That leaves two rows that are documented as deliberately preserved since November (`LEDGER_RECONCILIATION_2026-11-20.md` §3): `20260809220713 archive_bakery_pos_schema` and `20260812155050 0047_seed_tail_b917_equipment_line`. Neither is to be dropped or replayed. The planner still lists them as unexplained, which is correct for a report. |

The §3 sign-in test is still outstanding. Until it passes, treat the floor as unverified.

## 8. Second apply on production (10 Dec 2026, after the review)

Babin's answers: O-34 "revoke now"; O-33 "remove the default" (0277 as written); "apply the four low-risk pending migrations, after backup".
Backup for every object is in `docs/live/ROLLBACK_PRODUCTION_2026-12-10.sql` section D (O-34) and section E (the four).

| Order | Change | Result |
|---|---|---|
| 1 | O-34: revoke EXECUTE on `validate_mfa_provider_proof(text,text)` from `authenticated` (service_role kept) | applied; verified `authenticated` = false, `service_role` = true |
| 2 | 0273: `trg_sign_in_events_immutable` (before update or delete) on `sign_in_events`. The file's own `begin`/`commit` were removed | applied; trigger present. The existing `trg_prevent_direct_sign_in_events_write` (insert block) is untouched |
| 3 | 20261124223021: pinned search_path on seven functions; `booking_lines_subrental_return_by_required` validated | applied; constraint `convalidated = true`; seven functions pinned |
| 4 | 20261124223053: ten `idx_be_*` indexes; dropped the identical duplicates `idx_invoices_booking_id` and `idx_payments_booking_id` | applied; ten present; duplicates gone |
| 5 | 20261124223115: eight client policies wrapped in `(select auth.uid())` | applied on the second try. The first try's own check was wrong (it did not recognise Postgres's stored form `( SELECT auth.uid() AS uid)`); that run rolled back and changed nothing |

**Still on production after this apply:**
- 0277 (the O-31 capture) is **not** applied. On production it is almost a no-op, except that it removes anon EXECUTE on `auth_is_aal2`, which the function-leak gate flags.
- 0269, 0272 and `20261125150654` remain pending. Review: `docs/verification/PENDING_MIGRATIONS_REVIEW_2026-12-10.md`.
- 0047 is never applied.

**Live-only record:** the O-34 revoke is a production change with no repo file, so the planner lists it as unexplained. That is expected. It is recorded here and in section D of the rollback file.

**Not done:** the §3 sign-in test. It still needs a person.

## 9. 0277 applied to production (10 Dec 2026)

Babin: "apply 0277". Applied text is `docs/live/0277_production_apply.sql`: the committed 0277 with the 5-argument `record_online_payment_refund` block removed.

**Why not the file as committed:** `CREATE OR REPLACE FUNCTION` cannot remove a parameter default from an existing function. Tested locally: `cannot remove parameter defaults from existing function`. Production's 5-arg refund has `DEFAULT NULL` on `p_credit_notes`, so the committed 0277 would fail there. Removing it would mean drop and recreate of a live money function. That was not approved. R-12.1 resolves the record decision: the hardened repository 0277 remains the forward source of truth, while the exact production-applied text remains historical evidence.

| Check | Result |
|---|---|
| Bodies (md5, CR stripped) of the six functions | unchanged: identical to the pre-apply values in rollback section F |
| `auth_is_aal2` anon EXECUTE | removed (`anon` = false). `authenticated` = true |
| Other five functions | anon = false, authenticated = true (unchanged) |
| 5-arg and 4-arg `record_online_payment_refund` | not touched (md5 unchanged) |
| Anything depending on `auth_is_aal2` | none: no policy, function or view in the database, and nothing in `src/` (checked before the apply) |

Revert: rollback file section F.
