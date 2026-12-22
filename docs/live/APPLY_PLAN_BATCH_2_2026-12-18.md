# Live batch 2: apply plan (18 Dec 2026)

**Status:** plan only. Claude Code applied nothing to staging or live. Applying is Babin's action (N-5, `CLAUDE.md` §15.2).
**Branch:** `claude/live-batch-2-prep-2026-12-18`, from `origin/main` `506f49ecd` (#658 merged). `main` has since moved to `3ec2553a5`; those two commits change CI workflows and docs only (no migration, no app code), so nothing below changed.
**Prepared:** Claude Code on Babin's Windows PC, 18 Dec 2026 (Asia/Kathmandu).
**Files:** this plan, `docs/live/batch-2/STAGING_BUNDLE_2026-12-18.sql` (the eight migrations, not run; 0291 and 0302 are held out, section 0 item 1) and `docs/live/batch-2/POST_CHECKS_2026-12-18.sql` (read-only checks).
**Updated 18 Dec about 15:30 NPT:** batch 3 (0305 to 0319) is now merged with `main`'s code on the integration branch `integration/main-2026-12-18`, and all 18 gates passed on that tree (`check:pglite` 319/319 applied, `check:lifecycle` 120/120, one run). Item 7 of section 0 and section 3a say so. Everything else in this plan is as written at 14:00.

## 0. Read this first

1. **Batch 2 is eight migrations:** 0293, 0294, 0296, 0297, 0298, 0300, 0301, 0303 (there is no 0299 on purpose). All eight are on `main`. 0291 and 0302 are held out, as below. Live has none of them. Staging has only 0291. Both databases are missing 0293 to 0303. Decided 19 Dec: 0302 is left out until tokens can be created (R-1219.14), and 0291 is not applied to live (R-1219.15).
2. **Order of release.** The app on `main` needs 0293 to 0303 in the database first. Pickup and handover read `handover_pickup_totals` and `handover_resumable_sessions` (0301); the Approvals inbox reads the 0303 columns; the public QR page calls the 0302 resolver (open for Babin: the page needs 0302 on live before `main` is deployed; see R-1219.14). Apply the database batch **before** deploying the app (`PROGRESS.md`, 18 Dec entry).
3. **Four things stop a plain "apply it all":**
   - **0298 seeds the payment hold Off (answered 19 Dec, R-1219.2).** It used to seed `true`, and its upsert overwrote any existing row, so writing Off first would not have held. It now inserts `false` and does nothing if a row exists (`docs/OPEN_DECISIONS.md` O-58). Neither database has a `paymentHoldEnabled` row today (checked 18 Dec). If no Owner exists when the batch runs, no row is written and the hold stays On, so payments wait until the Owner sets it Off. 0298 also has no Revert in the file.
   - **0302's own header says "do not apply to live or staging without owner approval".** It adds a public QR resolver anyone can call, and the table is empty, so every scan reads "unknown" until a separate path creates tokens.
   - **0300, 0301 and 0298 have no Revert in the file** (0302 has a one-line rollback). A rollback for them has to be written before they go live.
   - **0301 has no `begin`/`commit`.** It is safe only if run as one transaction. The bundle adds the two lines around it.
4. **0291 changes almost nothing on live.** Live already has the two functions and both triggers with the same logic (hash-checked, section 7) and the same grants. Applying it adds two comments and recreates two identical triggers in one transaction (a short lock). The case for applying it is bookkeeping, not behaviour. **Order rule:** 0291 goes before #661's 0312, never after (both replace `check_external_hold_asset_conflict()`).
5. **Staging is not caught up.** It lacks 0260, 0261 (live has them) and 0293 to 0303. `docs/acceptance/STAGING_SECURITY_ACCEPTANCE_PLAN_2026-12-16.md` says the staging register lists 0259 as the latest applied, but the staging database records numbers up to 0295 (read 18 Dec).
6. **Older gaps.** Six numbers on `main` have no row on live: 0059, 0060, 0069, 0073, 0081, 0082. Live records similar names under other numbers. Their effect on live is not verified. They are **not** in batch 2.
7. **Batch 3 (0305 to 0319) is on `main`; none of it is applied to live, and 0305 matters now (decision O-64, answered 19 Dec: apply alone after a fresh backup, R-1219.11).** The integration branch merges #661 (0305 to 0318) and #662 (0319) (section 3a). **0305 removes a grant that exists on both projects today:** `authenticated` can execute `process_due_client_message_events(integer)`, a SECURITY DEFINER function, while its twin `process_due_payment_reminders` is service-role only (read-only grant check, 18 Dec). Per 0305's header, the public booking page signs up anyone who types an email, so strangers hold the `authenticated` role. I did not call the function and did not check whether sign-up is open.

## 1. What the databases record (read-only, 18 Dec 2026)

Read with the Supabase connector, `select` only, on staging `klhmsrunqrdxjudyhnkm` and live `sxguwvgoserhdolewibb`. No connection detail is recorded here.

```sql
select version, name from supabase_migrations.schema_migrations order by version desc limit 80;
select coalesce(substring(name from '^0[0-9]{3}'), substring(version from '^0[0-9]{3}')) as num, version, name
from supabase_migrations.schema_migrations;
```

The first query is the one in the launch plan. It shows only the newest 80 rows, and version strings sort oddly (`V1`, `0268` and timestamps), so the second query lists the number for every row.

| Project | Rows in `schema_migrations` | Distinct numbers | Numbers on `main` with no row |
|---|---|---|---|
| staging | 307 | 287 | 0260, 0261, 0271 (0271 is recorded only as the unnumbered row `payment_allocation_service_only`, 20261203172933), and now 0293 to 0303 |
| live | 307 | 283 | 0059, 0060, 0069, 0073, 0081, 0082, 0291, and now 0293 to 0303 |

**The ledger was wrong about the live state.** `docs/plans/MIGRATION_LEDGER.md` on this branch is corrected: 46 status cells changed (the old text is kept after "Previously"), row count unchanged. The "Next free number" line is not touched here, because #661 sets it (0319) and #662 after it (0320); on the integration branch it reads 0320. Main corrections:

- **0289 and 0290 are applied on both projects** (13 Dec). The launch plan said "not applied anywhere". The live catalog has the trigger `clients_deactivation_reason_required` on `public.clients`.
- **0280 to 0288 are applied on both** (13 Dec on live; 0288 on staging 12 Dec).
- **0295 is applied on both.** PR #637 says so, and the databases agree.
- Staging records 0270, 0273, 0274, 0275 and 0276 twice, under two versions each. Not a failure seen so far; the history is not clean.

## 2. What batch 2 contains

All eight files are in `docs/live/batch-2/STAGING_BUNDLE_2026-12-18.sql`, in this order. "Own transaction" means the file carries `begin`/`commit`.

| # | Migration | What it does | Writes data | Revert in file | Main risk |
|---|---|---|---|---|---|
| 1 | 0291 live-only external-hold checks (held out: O-60) | Puts the two double-booking triggers and their functions in the repo | no | yes (drops them) | Brief lock while two identical triggers are recreated. Revert removes double-booking protection. |
| 2 | 0293 settings server contract | `set_setting` now refuses unknown keys and out-of-bounds values | no | yes | Behaviour changes on apply, not on app deploy. |
| 3 | 0294 read booking for change | Warehouse can no longer read the edit view; adds `vat_rate` | no | yes | Warehouse gets an error there. VAT unit mismatch with the app (section 9). |
| 4 | 0296 booking rules | Optional limits on rental length and notice, enforced by triggers | no | yes | Triggers on `bookings` and `booking_requests`. Off by default. |
| 5 | 0297 settings revisions | Revision number and reason on settings; `set_setting` gets 7 arguments | no (adds columns) | yes | Drops the 5-argument `set_setting`. Cannot be re-run. |
| 6 | 0298 payment security | Payment hold check; rebuilds two payment functions | **yes** (seeds a setting) | **none** | Seeds `paymentHoldEnabled = true`. |
| 7 | 0300 identity-document privacy | New token table and four branch-scoped functions | no | **none** | Driver and Technician can still read identity documents (header, lines 6 to 10). |
| 8 | 0301 partial pickup guards | Quantity guards, two views, a repair function | no | **none** | No `begin`/`commit`. Not re-runnable. Locks. New refusals on the floor. |
| 9 | 0302 dual-purpose QR (held out: O-59) | QR token table and a public resolver | no | one line in the header | Public function; empty table; header says do not apply without owner approval. |
| 10 | 0303 damage finding decline | Decline columns, a trigger and a view change | no | yes (leaves columns) | Locks `damage_findings`. Its closing check can roll the file back. |

## 3. Order and dependencies

Apply in the order above (number order). Dependencies the files state:
- 0293 before 0296 (bounds for the five booking-rule settings), 0297 (calls `settings_registry_key` and `settings_value_problem`) and 0298 (registers `paymentHoldEnabled`).
- 0297 drops the 5-argument `set_setting` that 0293 replaced.
- 0301 needs PostgreSQL 17 (`revoke maintain`). Staging is 17.11 and live is 17.6.
- 0291 before 0312 (batch 3, in the integration PR): both replace `check_external_hold_asset_conflict()`, and 0312 makes it ignore released reservations. Applying 0291 after 0312 would undo that.

## 3a. Batch 3 (on the integration branch, not in the bundle)

#661 (`c13aeaa85`) and #662 (`99ce3dba1`, stacked on #661) add the migrations below, and the integration branch merges both onto `main`. On that tree, on 18 Dec 14:43 to 15:01 NPT, `check:pglite` applied all 319 files with 0 failed and `check:lifecycle` was 120/120 green in the same run (local PGlite, not staging or live). That makes each of them *verified* by R-35. This plan's own staging steps and post-check selects are written for batch 2 only, except the 0305 check below. I read the headers of 0305 and 0313 and the full text of the three `TODO(decision)` sites; the rest are named from the file names.

Three things to know before applying batch 3 (read from the files, 18 Dec):
- **No revert note:** 0315, 0316 and 0319 carry none of any kind. Write one before they go live.
- **No `begin`/`commit`:** 0315 and 0316 (and 0301 in batch 2). Run each as one transaction, as the bundle does for 0301.
- **0305 is one `revoke` and one `grant`** with its revert in its header (`grant execute ... to authenticated`, "do not, without a staff guard").

- 0305 client_message_processor_service_only (the grant in section 0, item 7)
- 0306 booking_request_catalogue_items_only · 0307 booking_request_portal_binding_only · 0308 staff_helper_functions_staff_only
- 0309 capacity_counts_holds_spanning_window_start · 0310 capacity_trigger_restores_partner_stock
- 0311 external_hold_sync_idempotent · 0312 external_hold_conflict_ignores_released_reservations (replaces a function 0291 also defines)
- 0313 booking_vat_rate_readable (adds `vat_rate` to the masked view `bookings_deposit_v`, null for money-blind roles)
- 0314 bind_online_account_requires_confirmed_email · 0315 create_booking_included_parts_unpriced · 0316 membership_discount_follows_current_gear
- 0317 confirm_booking_releases_surplus_units · 0318 confirm_booking_capacity_uses_effective_window
- 0319 client_message_events_hardening (#662; this is #659's 0304, renumbered)

#661 says none of its migrations redefines anything that 0293 to 0303 changed. One overlap with this batch exists: `check_external_hold_asset_conflict` (0291 and 0312). Rehearse batch 3 after batch 2, or together; either way the order is 0291, then 0312.

**Read-only check for 0305** (run on staging and on live; today the first column reads `true` on both, read 18 Dec; after 0305 it must read `false`, `false`, `true`):

```sql
select
  has_function_privilege('authenticated', 'public.process_due_client_message_events(integer)', 'execute') as authenticated_can_run,
  has_function_privilege('anon',          'public.process_due_client_message_events(integer)', 'execute') as anon_can_run,
  has_function_privilege('service_role',  'public.process_due_client_message_events(integer)', 'execute') as service_role_can_run;
```

## 4. Backup first (Babin; Claude did not run it)

1. Run `scripts\backup-db.ps1`, then `npm run check:dump`. The 12 Dec file's SHA-256 (restore reference): `2e811a8e86eb25e2e5f0504fa9fb90f5f8d4d899c1e7cea3d4dc97b2d08903d0`. File `backups/production_backup_2026-12-12T19-47-03-117Z.sql`, the newest backup in the repo's git-ignored `backups/` folder. That file is a restore reference only and not the before-state for batch 2 (R-1219.12). On the apply day, take a fresh dump and record its SHA-256 here: ____. Taken 12 Dec 2026 19:47 UTC, which is 13 Dec 01:32 NPT. 25,781,202 bytes. `npm run check:dump`: all checks PASS, which proves the file is complete, not that it restores. The Google Drive copy: Babin to confirm. Take a fresh backup immediately before the batch applies, and record it here too.
2. Known gap: a direct `pg_dump` over TCP 5432 timed out on 23 Nov (ISP IPv6 restriction). The fallback is the CSV baseline (Option A) in `docs/plans/P0_BLOCKER_LEDGER.md` section 3.1.
3. No step below starts without a recorded backup.

## 5. Staging rehearsal (Babin)

1. Catch up 0260 and 0261, in number order, from their repo files (they are already on live). Their own `-- Revert:` headers are not to be run.
2. Apply the bundle one section at a time. After each section run the matching section of `POST_CHECKS_2026-12-18.sql`. Every row must read `landed = true`. Stop at the first `false`.
3. **Baseline measured on 18 Dec, read-only.** Staging: 0291 all true; 0293 to 0303 all 67 checks false (71 checks in the file). The checks run without error on both projects.
4. Role check. `artifacts/staging-verification-2026-10-14/verify-staging-readonly.mjs` is **not on `main`**, and no successor script was found. The manual procedure is `docs/live/ROLE_SMOKE_SHEET.md` (Babin plus two staff, nine roles). Warehouse, Technician, Driver and Client must read no money (Law 6). Claude holds no role credentials and does not take any (N-8).

## 6. Live apply (Babin, only after sections 4 and 5 are signed off)

1. Same order, same post-checks. 0291 is applied in a quiet window (section 7).
2. After the last file run `notify pgrst, 'reload schema';`.
3. Deploy the app only after every post-check is `true`.
4. Smoke test: Owner, Coordinator and Warehouse each sign in and open Dashboard, Rentals, one Booking Detail and Finance. Zero console errors. Warehouse sees no money. Also open a pickup in Handover and the Approvals inbox (they read 0301 and 0303 objects).

## 7. 0291 on live: the exact effect (catalog evidence, 18 Dec)

- **Same bodies.** With carriage returns removed, the function bodies on live hash to the same values as on staging, where they were applied from the 0291 file: md5 `0d9162b1a18fb47fa9baf8ed074fc8b5` (510 characters) for `check_external_hold_asset_conflict` and `ff2b2966751e7bf6a72040fdef66f5b4` (507) for `check_reservation_external_hold_conflict`. Live stores them with `\r\n` line endings (532 and 530 characters). So live's logic equals the repo file's.
- **Same triggers.** Both triggers on live have the same definition as the file (same table, same events, same function).
- **Same grants.** Both functions have the same ACL on live and staging: `{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}`, a direct grant to `authenticated` and none to `PUBLIC` or `anon`. 0291's `revoke ... from public, anon` therefore changes nothing. Live's functions have no comment; 0291 adds one to each.
- **What 0291 changes on live:** two comments, and a drop-and-recreate of two identical triggers inside one transaction. The drop takes an exclusive lock on `external_holds` and `inventory_reservations` until commit, so bookings and holds queue for a moment. Apply when nobody is saving a booking.
- **So** the reason to apply 0291 on live is bookkeeping (the history row, the comments), not behaviour. If it is applied after 0312 it would overwrite 0312's newer body; see section 3.

## 8. Pre-flight evidence (read-only, both projects, 18 Dec)

| Probe | Staging | Live | Why it matters |
|---|---|---|---|
| rows with key `paymentHoldEnabled` in `settings` | 0 | 0 | 0298 seeds it; with no row there is nothing to overwrite and no history clash |
| `authenticated` table-level SELECT on `damage_findings` | false | false | 0303's closing check rolls the file back if this is true |
| `damage_findings_v` exists | true | true | 0303 replaces it |
| PostgreSQL version | 17.11 | 17.6 | 0301 needs 17 |

## 9. What Babin should know before saying yes (from reading each file; verified by a second reader)

- **0293.** Applies at once, not with the app. A key outside the 37 listed, or a value outside the bounds, is refused. A retried save of an out-of-bounds stored value is refused too. A key added to the app later is refused until the list is updated.
- **0294.** Warehouse gets error 42501 "You cannot edit this booking" on that screen. The revision hash changes, so an editor open across the apply gets the "reload" message once. **Bug found before 0294 goes live, now fixed in the integration PR (read from the code, then fixed and unit-tested):** the function returns `vat_rate` as stored, a fraction: `bookings.vat_rate` is numeric(5,4) with a check of 0 to 1 and a default of 0.13 (0164). `storedVatRate()` in `src/lib/queries/quoteEditor.ts` (lines 31 to 36) treats any value from 0 to 100 as a percent and `quoteToDraft` passes it on as `vatRatePercent` (line 54). Today the field is absent and the editor falls back to the Settings rate. After 0294 the Edit Booking VAT preview would read 0.13 percent. #661 does not change this. The lifecycle step only checks that the key is present. **Fix (commit `d8533542d`):** `storedVatRate()` now turns the stored fraction into a percent (0.13 becomes 13) and falls back to the Settings rate for anything outside 0 to 1; 4 tests, 3 of which fail against the old source. The bug was preview-only, because the save path carries no VAT rate. I did not run the Edit Booking screen with a stored value; the 4 unit tests cover the conversion.
- **0296.** Nothing is on by default. When the owner turns a rule on, online requests are refused with `GATE:gate.booking_rules.…`; staff bookings only if the scope setting says so.
- **0297.** After apply the app sends a revision with every settings save. A Settings screen left open while another admin saves is refused until it reloads. The file cannot be run twice. From this change, a save of `rentalIntelligenceEnabled` by anyone but the Owner and Admin is refused (R-1219.5; the B26 check in set_setting).
- **0298.** Seeds the hold on. Payment creation stays blocked for every API role (the two functions keep their revoke). The payment-link function returns a bearer token and is money-visible.
- **0300.** New identity-document token table; failed, expired or revoked token attempts write no audit row; a `document_not_found` still uses one access. `verify` returns the full document number (key name `document_number_masked`) to Owner, Admin and Manager. Driver and Technician still read identity documents in their branch.
- **0301.** Pickups can now be refused: above the booked quantity, the same unit twice, a bad correction, or "Missing" on a fully picked line. These can stop floor staff mid-handover. Locks `booking_stage_transitions` and `session_line_movements` while it builds. No backfill of old transitions.
- **0302.** `authenticated` keeps INSERT, UPDATE, DELETE and TRUNCATE on `qr_tokens`, held back only by row security. No code creates tokens yet.
- **0303.** Locks `damage_findings` until commit. Approving or declining a damage finding now writes an audit row, and a failed audit insert fails the approval.

## 10. Revert (from each file's own header)

Only run a revert on Babin's written decision.

| Migration | Revert in file |
|---|---|
| 0291 | `drop trigger if exists trg_external_hold_asset_conflict on public.external_holds; drop trigger if exists trg_reservation_external_hold_conflict on public.inventory_reservations; drop function if exists public.check_external_hold_asset_conflict(); drop function if exists public.check_reservation_external_hold_conflict();` **Removes double-booking checks (P0). Do not use as a routine rollback.** |
| 0293 | re-run the 0238 body of `public.set_setting`; `drop function if exists settings_value_problem(text, jsonb); drop function if exists settings_registry_key(text);` **Do not run after 0297**: it would put the 5-argument `set_setting` back beside 0297's 7-argument one and every call becomes ambiguous. |
| 0294 | re-run the 0243 definition of `public.read_booking_for_change`. |
| 0296 | `drop trigger trg_bookings_booking_rules on public.bookings; drop trigger trg_booking_requests_booking_rules on public.booking_requests; drop function public.trg_bookings_booking_rules(); drop function public.trg_booking_requests_booking_rules(); drop function public.booking_rules_problem(integer, timestamptz, timestamptz, boolean); drop function public.booking_rule_number(jsonb, numeric); drop function public.rental_days_between(timestamptz, timestamptz, integer);` |
| 0297 | `drop function public.set_setting(uuid, text, jsonb, text, uuid, bigint, text);` re-run the 0293 definition of `set_setting` and its grants; restore the 0158 `settings_write_history()`; the added columns can stay. |
| 0298 | **NO REVERT IN FILE** |
| 0300 | **NO REVERT IN FILE** |
| 0301 | **NO REVERT IN FILE** |
| 0302 | `DROP FUNCTION public.resolve_public_qr_token(text); DROP TABLE public.qr_tokens;` (header, "6. Rollback") |
| 0303 | drop the two triggers and `enforce_damage_decline()`; restore the 0184 view. Leave the columns (nothing is deleted, Law 3). The file does not mention the constraint `damage_findings_decline_is_whole`. |

## 11. Verification on this branch (18 Dec 2026)

Run together, on this branch (tree `506f49ecd` plus these documents), after `npm ci`:

- `npm run check:pglite` — **304/304 applied, 0 failed**; migration integrity 304 files, 0 unapproved numeric collisions; clash and RLS gate 0 violations; public catalogue gate 0 violations; exit 0.
- `npm run check:lifecycle` — **106/106 green, 0 known-red, 0 failed** (L103 and L105 included); exit 0.

This proves the ten files apply to a fresh local database and pass the lifecycle. It does not prove they apply to staging or live. The read-only checks on both projects (sections 5 and 8) show the starting state only. `main` has since moved to `3ec2553a5` with no change to migrations or app code; the same two commands are re-run at that SHA in the gates PR (`claude/gates-baseline-2026-12-18`). I re-read both databases at about 13:50 NPT on 18 Dec: both still have 307 rows, no row newer than 0295, no `paymentHoldEnabled` row, and none of the batch 2 objects.

## 12. Timing

Latest safe date for the live apply: **Tue 29 Dec 2026** (launch plan), which leaves two days before the 31 Dec start. Estimate, not measured: staging rehearsal and role check about 2 hours; live apply with post-checks about 1 hour; smoke test about 30 minutes. The blockers are the decisions below, not the SQL.

## 13. Decisions (answered 19 Dec; registered as O-58 to O-64 in `docs/OPEN_DECISIONS.md` and `PLAN.md` §4.2; see RULINGS-2026-12-19.md)

1. **0298 and the payment hold (O-58).**
   (a) Change 0298 to seed the hold off, then apply · (b) Apply 0298 as written, then switch the hold off right after · (c) Leave 0298 out of batch 2
2. **0302, public QR resolver, no token creation yet (O-59).**
   (a) Include it · (b) Leave it out until tokens can be created
3. **0291 on live (O-60).** Live already has the same logic and grants (section 7). If you choose (a), 0291 must go before 0312.
   (a) Apply it in the batch, in a quiet window · (b) Leave live as it is and note it in the ledger · (c) Decide later
4. **Missing Revert text for 0298, 0300 and 0301 (O-61).**
   (a) Claude writes a revert for each next session, for Babin to review · (b) Apply without one · (c) Leave them out of batch 2
5. **The six number gaps, 0059, 0060, 0069, 0073, 0081, 0082 (O-62).**
   (a) Claude runs a read-only catalog check of each effect next session · (b) Babin checks them in the SQL editor · (c) Treat them as applied under other numbers
6. **Staging catch-up of 0260 and 0261 before the rehearsal (O-63).**
   (a) Yes, Babin applies them first · (b) No, rehearse batch 2 only
7. **0305 early (O-64).** The grant in section 0, item 7 exists on both projects today. 0305 is two statements (revoke `authenticated`, grant `service_role`) and is already on `main` (commit c5a210abd). Answered 19 Dec: apply alone, staging then live, after a fresh backup (R-1219.11).
   (a) Apply 0305 alone, staging first and then live, soon after a backup · (b) Wait and apply it with batch 3 · (c) Decide later

PRs #652, #651, #648 and #647 are not in any batch: they were closed on 18 Dec because `main` already carries repaired versions (0298, 0300 and 20261125150654), and their numbers 0296 to 0299 are taken. See `docs/verification/MERGE_READINESS_2026-12-18.md` on the merge-readiness branch.

## 14. 20 Dec 2026 addendum

Appended after the 18 Dec plan; sections 0 to 13 are unchanged. Decisions are from Babin's decision sheet (Completion Plan Part 3, 20 Dec 2026), recorded in `RULINGS-2026-12-20.md`.

- **O-63 (a): 0260 and 0261 go to staging before any batch-2 rehearsal.** Babin applies them in number order from their repo files; their `-- Revert:` headers are not run. Checks to run first, all read-only, on staging:
  1. The second query in section 1, filtered to numbers 0260 and 0261: no rows (the ledger says both are missing on staging).
  2. Before the apply, none of these should exist on staging: table `public.external_holds`, view `public.external_holds_v`, functions `public.sync_external_holds(jsonb)`, `public.record_online_payment_refund(uuid, text, text, text)` and `public.get_online_payment_reconciliation(date, date)`, and column `public.payment_intents.refunded_at`. If any already exists, stop and record it. After both files apply, all of them exist and both versions are in the ledger.
- **O-59 (b): 0302 is out of batch 2.** The public QR resolver and `qr_tokens` wait until token creation exists. The bundle and POST_CHECKS no longer contain them.
- **O-60 (b): 0291 is out of batch 2.** Live keeps the 0291 functions and triggers it already has, without the 0291 comments (see the baseline note in POST_CHECKS). Record that in the migration ledger; this batch's files do not change live. Staging keeps 0291, which it already has. Batch 3's 0312 replaces the same function (section 3a), so check that order when batch 3 is assembled.
- **0301's wrapper is in the bundle.** The begin/commit lines the bundle adds around 0301 stay.
- **0315 and 0316 have no batch-3 bundle yet.** When it is assembled, wrap each one in begin/commit (section 3a).
- **0305 ships separately**, from `docs/live/hotfix-0305/` (`BUNDLE_0305_2026-12-20.sql` and `README.md`). Leave it out of the batch-3 bundle. Its revoke and grant are idempotent, so a repeat would be harmless.
- **O-64: the 0305 apply waits for a fresh backup and Babin's approval.** The hotfix is prepared, not run.
