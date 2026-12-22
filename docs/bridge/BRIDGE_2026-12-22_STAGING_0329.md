# BR-07 — Migration 0335: staging backup, apply, verify and rollback — 22 December 2026

**What 0335 does (O-93, ruled 22 Dec, R-1222.5).** `supabase/migrations/0329_external_hold_sync_sums_bulk_lines.sql` adds one column, `external_holds.booqable_line_ids text[] not null default '{}'`, and replaces the body of `public.sync_external_holds(jsonb)`. Rows of one batch that share a sync key (order, product, unit) are **summed into one hold** that keeps every Booqable line ID, so qty 1 + qty 2 holds 3 and the line identities stay on the row. To prevent double counting, a group of more than one row is refused (error 22023, before any write) when a row has no `booqable_line_id`, when a line ID repeats, when the rows have different periods or statuses, or when the unit is serialised. A row missing an order ID, order number, product, start or end, or ending at or before it starts, is also refused with its row index. A single row needs no line ID, so 0311 callers keep working. The function returns the number of holds written. Role check, grants, conflict target and the 0311 supersede history are unchanged; no existing row is changed.

**Status.** FIXED_LOCALLY. The first 0335 (refuse only) was Verified on e9d713b. The O-93 rewrite passes lifecycle L158 alone (131/131); the same-run `check:pglite` + `check:lifecycle` result for it is in the readiness report. **Not** applied to staging or live. N-5 holds.

## Compatibility

| Check | Result |
|---|---|
| Number 0335 claimed in `docs/plans/MIGRATION_LEDGER.md` | Yes. Next free 0330. |
| Canonical release candidate (`origin/main` 343798ce) | Branch is 0 behind main. Highest migration on main is 0327; 0335 applies after it. |
| Open PR #685 (adds 0328) | 0328 does not touch `sync_external_holds`. Text conflicts only in the ledger and the staging inventory test count; whichever PR merges second lists both and sets the count to 328. |
| Other definitions of `sync_external_holds` | 0261, 0274, 0311, 0335 only. |
| Callers in this repository | Only the lifecycle harness (L-steps). The old Booqable API sync was removed from `main`. |
| **Caller outside this repository** | **Unknown.** A caller that sends two lines of one bulk product as two rows now gets one summed hold, **if** each row carries its own `booqable_line_id`. Without line IDs, the batch gets error 22023 instead of a silently lost line. Lines of one product with different periods are refused, because one hold row has one period. |

## Staging procedure (for Babin or whoever holds staging access)

1. **Confirm the target is staging, not live.** Check the project reference in the connection string with your own eyes. Live has 246 bookings and the Booqable bridge.
2. **Back up the function as it is now:**
   ```sql
   select pg_get_functiondef('public.sync_external_holds(jsonb)'::regprocedure);
   ```
   Save the output as `sync_external_holds_before_0329.sql`. Also take the usual full backup (`node scripts/backup-db.mjs`), which keeps credentials out of its output (N-8).
3. **Check what is applied:** `select version from supabase_migrations.schema_migrations order by version desc limit 5;` The newest must be 0327 (or 0328 if PR #685 merged first). Stop if 0335 is already there or anything above 0335 is present.
4. **Apply 0335 only.** Do not apply any other pending file in the same step.
5. **Verify in one transaction that is rolled back** (writes nothing). Run it as a Coordinator user (the function checks the caller's role, as L158 does with `as('Coordinator')`):
   ```sql
   begin;
   -- must return 1 and hold qty 3 with both line ids
   select public.sync_external_holds('[{"booqable_order_id":"BQ-STG-1","booqable_order_number":"STG1","booqable_line_id":"STG-L1","product_id":"<a staging bulk product uuid>","qty":1,"start_date":"2100-01-01T04:00:00Z","end_date":"2100-01-02T04:00:00Z","status":"active"},{"booqable_order_id":"BQ-STG-1","booqable_order_number":"STG1","booqable_line_id":"STG-L2","product_id":"<same uuid>","qty":2,"start_date":"2100-01-01T04:00:00Z","end_date":"2100-01-02T04:00:00Z","status":"active"}]'::jsonb);
   select qty, booqable_line_ids from public.external_holds where booqable_order_id = 'BQ-STG-1' and superseded_at is null;
   rollback;
   ```
   Then, each in its own rolled-back transaction, these must fail with 22023: the same two rows without `booqable_line_id`; the same line ID twice; two rows with different end dates; an end before the start; a missing product. The field names follow lifecycle step L158; copy the exact payload from `scripts/e2e-lifecycle.mjs` if they differ.
6. **Watch the next real sync run** against staging, if one feeds it: a 22023 in its log means the caller sends matching bulk lines without line IDs, or with different periods (O-93).

## Rollback

Two statements, in this order, and no change to any hold's quantity or period:
1. Re-create the 0311 body: run the saved `sync_external_holds_before_0329.sql` from step 2 (or the `create or replace function` block of `0311_external_hold_sync_idempotent.sql`, with its revoke/grant lines).
2. `alter table public.external_holds drop column if exists booqable_line_ids;` This drops the line IDs recorded since 0335; export them first (`select id, booqable_line_ids from public.external_holds where booqable_line_ids <> '{}'`) if anyone needs them.

Record the revert the way the team records reverts (see the revert sections added by PR #684).

## Tests covering the BR-07 cases

| Case | Where | Result |
|---|---|---|
| Matching bulk lines in one batch, each with a line ID: summed, both IDs kept, one hold | lifecycle L158 | green |
| Same lines without line IDs, or one line ID twice: refused, nothing written | lifecycle L158 | green |
| Matching lines with different periods: refused | lifecycle L158 | green |
| Re-sync of the same batch: still one hold, qty not doubled | lifecycle L158 | green |
| Missing rental times (start or end) | lifecycle L158 | green |
| End at or before start | lifecycle L158 | green |
| Partial refund | lifecycle L159 (T9 refund line); `bridge-phase2.test.mjs` partial-refund case | green |
| Cancelled orders | `bridge-phase2.test.mjs` register and cancelled-due cases | green |
| Overpayments | `bridge-phase2.test.mjs` register; Phase 1 overpaid test | green |
| Interrupted synchronisation | `bridge-phase2.test.mjs` interrupted-sync case (checkpoint stays, replay adds nothing, publish eligible only when complete) | green |

## Approval needed

**Babin: may 0335 be applied to the staging Supabase project, following the steps above?** Applying it to live stays a separate approval after staging is checked (N-5).
