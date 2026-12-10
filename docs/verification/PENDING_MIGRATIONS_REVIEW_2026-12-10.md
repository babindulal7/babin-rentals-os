# Pending migrations review — 10 December 2026

Production `sxguwvgoserhdolewibb` does not have these seven migrations. The planner lists them as
pending (`npm run db:plan`, snapshot `docs/live/schema_migrations_2026-12-10_after_apply.txt`).
This review is a reading, not an apply. **Nothing here is authorised (N-5).** Babin decides each
apply, after the backup step in `PRODUCTION_APPLY_RUNBOOK_2026-12-10.md` §5.

0047 is not in this list. It is a one-shot seed that must never be applied to production
(`LEDGER_RECONCILIATION_2026-11-20.md` §4).

## What was checked for every file

- Loads in a fresh PGlite database. `npm run check:pglite` applied all 279 repo migrations with 0 failed,
  and that run included all seven files below.
- Gates on the same run: `check:lifecycle` and `check:security` passed.
- Read against the production state where it could be read read-only (noted per file).
- **Not** checked: the files were not run against production, and no one has exercised them
  with real staff sessions. Read each file in full before deciding.

## Summary

| # | File | Risk | Recommendation |
|---|---|---|---|
| 1 | `20261124223021_backend_stabilization_search_paths_and_subrental_constraint.sql` | Low | Apply, after a backup. Pins four search paths; validates one constraint that production already satisfies. |
| 2 | `20261124223053_backend_stabilization_targeted_foreign_key_indexes.sql` | Low | Apply. Adds ten indexes and drops two identical duplicates (confirmed by the linter). |
| 3 | `20261124223115_backend_stabilization_client_policy_initplans.sql` | Low | Apply. Same predicates as 0276, for the eight client policies that 0276 did not cover. |
| 4 | `0273_reconcile_sign_in_events_immutability.sql` | Low | Apply. Adds an append-only trigger to `sign_in_events`. Nothing in `src/` updates or deletes that table. |
| 5 | `0269_mfa_provider_proof_and_session_safety.sql` | **Medium** | Do not apply until the MFA flow is tested with a real staff account. `reset_staff_mfa` deletes MFA factors, sessions and refresh tokens when called. It does not replace `validate_mfa_provider_proof`, which is O-34. |
| 6 | `0272_partner_stock_read_contract.sql` | **Medium** | Do not apply yet. Its own header says: review and verify on a disposable Supabase before any hosted project. It changes who can read partner stock views. |
| 7 | `20261125150654_cancellation_branch_boundary.sql` | **Medium** | Do not apply until a human has read the rewritten `cancel_booking` and the cancellation tests are run against the chain. It rewrites a money-adjacent RPC (its own header: "forward-only cancellation authorization repair; no fee or refund changes"). |

## Per file

### 1. `20261124223021` — search paths and one constraint

- Does: `alter function ... set search_path` on four functions (`generate_catalogue_slug`,
  `saved_view_query_touches_money`, `set_invoice_vat_treatment`, `settings_is_money_key`), then
  `alter table public.booking_lines validate constraint booking_lines_subrental_return_by_required`.
- Production: the constraint was checked on 10 Dec 2026, and 0 rows violate it
  (`PRODUCTION_APPLY_RUNBOOK_2026-12-10.md` §2). Validating it takes a lock; the file sets
  `lock_timeout = 3s`, so a busy table fails fast rather than blocking.
- Rollback: `alter function ... reset search_path` (four statements); the constraint can be
  left validated.

### 2. `20261124223053` — indexes

- Does: ten `create index if not exists` statements, and `drop index` of
  `idx_invoices_booking_id` and `idx_payments_booking_id`.
- Production: the linter reports `idx_invoices_booking` and `idx_invoices_booking_id` as identical,
  and likewise for `payments`. Dropping the `_id` copies loses nothing.
- Note: plain `create index` (not `concurrently`) takes a write lock on each table while it builds.
  Run it at a quiet time; the file's 3-second lock timeout will abort rather than wait.
- Rollback: recreate the two dropped indexes (`create index idx_invoices_booking_id on public.invoices(booking_id)`, same for payments).

### 3. `20261124223115` — client policy InitPlans

- Does: eight `alter policy` statements that wrap `auth.uid()` in `(select ...)`. Predicates unchanged.
- Production: 0276 already wrapped 17 policies. These eight are the rest of the linter's
  `auth_rls_initplan` list (9 remain, the ninth being `external_holds_staff_select`, which the file does not touch).
- Rollback: re-run the previous policy text (in `docs/live/ROLLBACK_PRODUCTION_2026-12-10.sql` only
  for the 0276 policies; the eight here are not yet captured there, so capture them before applying).

### 4. `0273` — append-only `sign_in_events`

- Does: creates `trg_prevent_sign_in_events_mutation` and attaches it as `before update or delete`
  on `public.sign_in_events`.
- Repo: `src/lib/loginAudit.ts` and `scripts/test-login-audit-db-gate.mjs` both state the table is
  append-only. Nothing in `src/` updates or deletes it.
- Risk: any future retention job that deletes old sign-in rows will now fail. That is the intent (Law 4),
  but it means a retention policy needs a decision before it is ever built.
- Rollback: drop the trigger. The function can stay.

### 5. `0269` — MFA provider proof and session safety

- Does: rewrites `record_staff_mfa_enrolment` (self-enrolment only; no Owner/Admin override) and
  `reset_staff_mfa`. The reset deletes `staff_mfa_factors`, and `auth.mfa_factors`, `auth.sessions`
  and `auth.refresh_tokens` for the target user.
- **Does not** replace `validate_mfa_provider_proof`. Production's version returns `valid: true` for
  any 6-character code (O-34). Nothing in the repo calls it. Applying 0269 does not close O-34.
- Risk: `reset_staff_mfa` signs the target user out everywhere. Test the reset on a staging staff account first.
- Rollback: re-run the previous definitions of the two functions (capture them from production first).

### 6. `0272` — partner stock read contract

- Does: creates `partner_stock_read_v` and re-grants `temporary_stock_v` to `authenticated` only.
  It applies the `temporary_stock` role set and the Law 6 cost mask inside the view.
- Its header says: review and verify on a disposable Supabase before any hosted project. This has not
  been done. Do not apply until it has.
- Rollback: `drop view` for the two views, and restore the previous grants (capture them first).

### 7. `20261125150654` — cancellation branch boundary

- Does: rewrites `cancel_booking(jsonb)`; revokes execute from `anon` and `public` on both overloads
  and grants to `authenticated`. Adds guard triggers in `record_editor_private` (the schema is created in 0146).
- Production: both overloads are already `authenticated`-only, so the grant lines are no-ops there.
  The body rewrite is the change.
- Local: the cancellation boundary test (34 cases) passes on the chain with this file loaded.
  That is evidence the rewrite does what the tests check, not that it is right for real bookings.
- Rollback: re-run the previous `cancel_booking` definitions (capture them first).

## Before any of these is applied

1. Take a backup and record the rollback text for each object touched (the §5 step in the runbook).
2. Apply in the order shown in the summary table (low-risk first), one at a time, checking the linter after each.
3. Run the runbook §3 sign-in test after the MFA file (0269) if it is ever applied.
4. Babin's explicit approval for each file (N-5).

## Local tests run after the review (10 Dec 2026, late)

Babin answered "test locally only" for the three medium-risk files. Nothing was applied to production for these.

- **0269 (MFA reset) and 0272 (partner stock view):** `npm run test:medium-risk-pending`, 11/11 on the local PGlite chain (also in `check:security`).
  - 0269: a Manager cannot reset anyone; an Admin cannot reset the Owner or self; a Warehouse user cannot reset; the Owner cannot reset self; the Owner reset deletes the target's factor and writes an audit row; an Admin can reset a Manager.
  - 0272: a Driver sees no partner stock rows; a Warehouse user sees rows with cost masked; the Owner sees the cost; anon is refused.
  - **Not covered:** the 0272 header asks for a disposable *Supabase* check, not PGlite. That is still open, and 0272 stays pending until it is done.
  - **Not covered:** 0269's real MFA flow (TOTP enrolment through the provider). The local test does not use `auth.mfa_factors`.
- **20261125150654 (cancellation rewrite):** covered by `test:cancellation-branch-boundary` (34/34), which is already in `check:security`. Its behaviour is therefore tested locally; a human still needs to read the rewritten `cancel_booking` before applying it.
- **Still pending:** all three. Each needs Babin's approval (N-5).

## 0272 on real PostgreSQL 16 (10 Dec 2026, replaces the Supabase branch check)

Supabase branching needs the Pro plan, which this project does not have (`PaymentRequiredException`), so the disposable-Supabase check could not run. The closest available alternative:

- A real PostgreSQL 16.15 server in the working container (not PGlite). The `anon`, `authenticated` and `service_role` roles are created, and the repo's `supabase/pglite-prelude.sql` stubs are loaded.
- Default privileges copied from production (`pg_default_acl`: `anon` and `authenticated` get table and view privileges by default in `public`), so the explicit revokes in 0272 are exercised, not bypassed.
- All 279 repo migrations applied in filename order with no errors.
- `npm run test:medium-risk-pending`'s cases, run unchanged except for the connection layer: **11/11 PASS** on the real server.
- 0272 view grants on that server: `anon` has no privilege; `authenticated` has `SELECT` only (no `INSERT`/`UPDATE`/`DELETE`).

**What this does not cover:** PostgREST (the HTTP layer), GoTrue (real `auth.uid()`), and hosted Supabase itself. The 0272 header asks for a disposable *Supabase*, so Babin decides whether this stands in for it. 0272 stays pending until then.

The server was stopped and its data directory deleted after the run.
