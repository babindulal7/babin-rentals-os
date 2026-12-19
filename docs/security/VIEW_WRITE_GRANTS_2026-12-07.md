# Views that any signed-in user can write to (P0-08)

**Date:** 7 Dec 2026 · **First reported by:** the UI/UX skin team's read-only audit of 3 Dec (`sync/OS_AUDIT_G9_G12_2026-12-02.md` in `babindulal7/uiux-skin-bros`, finding G12-04) · **Re-measured today on this repository** (branch `claude/coding-help-nontechnical-g7l9ie`, migrations 0001 to 0273) · **Status:** OPEN. Fix card **T1-19** is written (`docs/plans/T1_RELEASE.md`, prompt `docs/plans/prompts/T1-19.md`); nothing is built or applied.
**Severity (my recommendation, Babin decides):** treat it as a P0 until fixed. The launch plan's own table (`docs/plans/DECEMBER_31_LAUNCH_PLAN.md` §7) makes "unauthorized money action" and "financial corruption" P0, and the records at risk are deposit and identity records. Against that, it is an insider hole: only people who are already signed in can use it, nobody anonymous. The fix is small (size S), so there is no good reason to carry it into launch.

## 1. In plain words

- The app keeps some **views**: look-only windows onto tables, used so that a floor role can read a booking without seeing money. They are meant to be read-only.
- A 6 Sep fix (migration `0095`) made every view that existed *then* read-only. Views created **after** it were born writable again, because the platform hands every signed-in user full rights on anything new. `0095`'s own header says so and gives the rule: "any migration that creates a view must revoke its DML in the same file", plus a check in `scripts/check-rebuild.mjs`. The rule was not followed, and that check does not exist in the script today (it never mentions a view) and is not part of the CI gate list.
- Built from all 275 database files, **49 views** exist. **19 let any signed-in user write.** **10** of those are simple enough that Postgres passes the write straight through to the table underneath **with the view owner's rights, past the table's row rules.** The other 9 cannot be written in practice (no hidden trigger makes them writable).
- **Test on a throw-away copy:** a **Warehouse** user (a money-blind floor role) tried to delete a collateral record. Deleting it **directly from the table was refused** (0 rows). Deleting the same record **through the view worked** (1 row gone, and it was gone afterwards).
- 7 of the 10 sit on tables where I found no "nothing is deleted" guard, so a delete through the view should succeed (it did on the collateral table): collateral records (ID card or cash held), clients' ID documents, people authorised to collect gear, booking requests, consumable restock movements, online profiles, problem reports. On the other 3 (email log, notifications, notification preferences) a delete-guard trigger exists, but an edit through the view is not guarded.
- The live database very probably has the same hole, because the same files were applied there (`0095` and `0181` are both in the live ledger snapshot of 23 Nov). I have **not** read the live database. One read-only check (§4) settles it.

## 2. What I measured

**Method.** I rebuilt the whole migration chain in a throw-away in-memory Postgres, the same harness `npm run check:pglite` uses (including its stand-in for the platform's default grants, `supabase/pglite-prelude.sql` line 49), then asked the catalogue and ran one real delete. 275 of 275 files applied, 0 failed. Nothing was written to this repository, and nothing touched any Supabase project.

| What | Result |
|---|---|
| Views in `public` | 49 |
| Views `anon` (not signed in) can write | **0** |
| Views a signed-in user (`authenticated`) holds INSERT, UPDATE and DELETE on | **19** |
| Of those, directly writable (Postgres calls them "updatable") | **10** |
| Views with a hidden `INSTEAD OF` trigger that could make the other 9 writable | 0 |

**The 10 directly writable views** (the table behind each, and whether a "nothing is deleted" guard trigger exists on that table; "none found" means no trigger with a delete-guard name and no `create trigger … delete` in the migrations. The collateral table has no trigger of any kind):

| View | Table behind it | Delete guard on that table |
|---|---|---|
| `collateral_documents_v` | `collateral_documents` (+ `bookings` for the row filter) | none (no trigger at all); delete shown working |
| `client_id_documents_v` | `client_id_documents` | none found |
| `client_collectors_v` | `client_collectors` | none found |
| `booking_requests_v` | `booking_requests` | none found |
| `consumable_restock_movements_v` | `consumable_restock_movements` | none found |
| `online_profiles_v` | `online_profiles` | none found |
| `problem_reports_v` | `problem_reports` | none found |
| `email_log_v` | `email_log` | yes (delete-guard trigger; edits are not guarded) |
| `notifications_v` | `notifications` | yes (delete-guard trigger; edits are not guarded) |
| `notification_preferences_v` | `notification_preferences` | yes (delete-guard trigger; edits are not guarded) |

**The 9 with the grant but not directly writable:** `audit_logs`, `delivery_transport_v`, `external_holds_v`, `fulfillment_outcomes_v`, `membership_limit_breaches_v`, `offer_campaigns_v`, `push_subscriptions_v`, `shift_handovers_v`, `staff_directory_v`. Harmless today; the grant on `audit_logs` is still wrong under N-4 (no audit UPDATE or DELETE path) and goes in the same sweep.

**The delete test** (Warehouse user, one collateral record, view rows masked as designed):

| Step | Result |
|---|---|
| Read the record through `collateral_documents_v` | visible, document number masked |
| `DELETE` on the table `collateral_documents` | **0 rows**, record still there |
| `DELETE` on the view `collateral_documents_v` | **1 row**, record gone |

**Why the checks missed it.** `npm run check:pglite` asks only whether `anon` can *read* a view (`scripts/check-pglite.mjs`, `auditAnonViewReads`). `scripts/check-rebuild.mjs` has no view check. The 23 Nov advisor triage covered reads. No `src/` or `supabase/functions` code writes to a `_v` view (searched 7 Dec), so taking the write rights away should break no screen; the gates prove it.

## 3. What I did not check

- The **live** database (no access, and N-5): the same files are in its ledger, so it is probably identical, but that is an inference.
- The real Supabase web API path (PostgREST) and real sign-in tokens. The test used the harness's stand-ins for both.
- Whether an INSERT through the other 9 writable views succeeds. The skin team's test found the INSERT on `collateral_documents_v` failed, by accident (a masked column), not by rule.
- Who among the staff roles each view lets through for a given row; I tested one role (Warehouse) on one view.

## 4. One read-only check on the live database (Babin)

Open the live Supabase project, **SQL Editor**, paste this, run it. It only reads the catalogue; it changes nothing. **No rows = good.** If it returns rows, send me the list.

```sql
-- READ-ONLY. Lists every view in the public schema that anyone may write to.
select c.relname as view_name,
       has_table_privilege('authenticated', c.oid, 'INSERT') as signed_in_can_insert,
       has_table_privilege('authenticated', c.oid, 'UPDATE') as signed_in_can_update,
       has_table_privilege('authenticated', c.oid, 'DELETE') as signed_in_can_delete,
       (has_table_privilege('anon', c.oid, 'INSERT')
         or has_table_privilege('anon', c.oid, 'UPDATE')
         or has_table_privilege('anon', c.oid, 'DELETE')) as not_signed_in_can_write,
       (select v.is_updatable from information_schema.views v
         where v.table_schema = 'public' and v.table_name = c.relname) as passes_write_to_table
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'v'
  and (has_table_privilege('authenticated', c.oid, 'INSERT')
    or has_table_privilege('authenticated', c.oid, 'UPDATE')
    or has_table_privilege('authenticated', c.oid, 'DELETE')
    or has_table_privilege('anon', c.oid, 'INSERT')
    or has_table_privilege('anon', c.oid, 'UPDATE')
    or has_table_privilege('anon', c.oid, 'DELETE'))
order by c.relname;
```

On this repository's chain it returns 19 rows (10 with `passes_write_to_table = YES`). The ledger puts the live project at migration 0269 (applied 24 Nov), so a few views from later files will not exist there yet; expect the same pattern for the rest.

## 5. The fix

Card **T1-19** (`docs/plans/T1_RELEASE.md`; prompt `docs/plans/prompts/T1-19.md`; lane A, size S). In short: one new database change that takes INSERT, UPDATE, DELETE and TRUNCATE on every view in `public` away from `public`, `anon` and `authenticated` (SELECT stays, tables are not touched), the permanent gate that was promised in 2026-09 and never existed (in `npm run check:pglite`, so CI runs it), a behaviour test that repeats the Warehouse delete above and must now fail, and the rule written into `AGENTS.md` so the next view is not born writable. The same pattern is already in `0272` for two views (not yet applied). Babin applies it to staging, then live, in the same batch as the changes already waiting (0270 to 0273), after a backup (N-5).

## 6. The skin audit's other findings, as far as I re-checked them today

| Audit item | What I did | Result |
|---|---|---|
| G12-04 view delete (this document) | Built the chain; ran the delete | **Confirmed first-hand** |
| Same pattern on 18 more views (audit §12.2) | Measured grants on all 49 views | **Confirmed**: 19 in total, 10 writable |
| G15-01 restock open to every staff role | Read the function in the built database | **Confirmed**: any staff role can run `restock_consumable`; Babin's 3 Dec decision is Owner, Admin and Manager only |
| G15-03 temporary stock: delete and cross-branch | Read the grants, policy and triggers | **Consistent**: policy `temporary_stock_modify` is for all operations for five roles with no branch condition; `authenticated` holds DELETE; no delete guard on the table. Not run as a test. Decided 3 Dec: no delete, own branch only |
| G13-03 and G13-04 approvals: approve and decline | Read `src/lib/queries/approvals.ts` | **Confirmed in code**: `approveApprovalItem` and `declineApprovalItem` edit an in-memory list; approve also writes an audit row; neither updates the damage finding or any record, and the list falls back to sample data if the read fails. Not clicked in a browser |
| G14-01 payment dropped request is queued | Read `src/actions/finance/recordPayment.ts` and `src/lib/dataAccess.ts` | **Partly mitigated, not closed**: the action refuses when offline and throws if the write came back without an id, but a dropped request is still queued for later replay (no `queueOnFailure: false`), so a payment shown as "not recorded" can still be written afterwards |
| G9 deposit settlement (8 findings, 5 high) | Read grants only | `security_deposits` lets signed-in users update its amount columns (which roles the row policy lets through: not read). The rest **not re-checked** |
| G12-02, G12-03, G14-02, G14-03, G13-01, G13-02, G13-05, G13-06 | none | **Not re-checked** |

These were reported by the skin team's audit; most are already decided by Babin (D31 to D35, 3 Dec, in the skin repository's `ux1/TODO_uiux.md`) and wait for an OS agent. The cards for them are written now: `docs/plans/T12_AUDIT_FIXES.md` (T12-01 to T12-07, 7 Dec). None is built.

## 7. Live project: what was tried on 7 December (read-only)

- **Migration history on the live project** (`list_migrations`, read 7 Dec): **worked.** It lists these as applied: 0057 and 0058 (named `0057_damage_approval_rank` and `0058_late_fee_rank_and_approver_is_actor`), 0065, 0095 and 0181 (the files that create the views in section 1), 0201, 0228, 0245 to 0251, 0253, 0260 to 0268 by name, and 0261 to 0269 again as timestamp entries with no name (the ledger says 0269 was applied on 24 Nov). It lists **no** 0270, 0271, 0272 or 0273.
- **Where the ledger and the live list disagree:** the ledger says 0228 and 0245 to 0251 are "written, not applied (N-5)", and that 0201 is "written". It has no row for 0057, 0058 or 0065. The skin audit says 0058 is not applied (G13-02). Babin confirms which is right (N-5). Nothing in the repository was changed to match either.
- **Grants on the live views** (the query in section 4): **refused.** The session's automatic permission check stopped the query. It was not retried, and no other route to the live database was used.
- **What follows:** the live project very probably has the same writable views, because 0095 and 0181 are both listed as applied. That is an inference from the history, not a check. Section 4 is still the check: Babin can run it, or give explicit approval for it to be run here.
