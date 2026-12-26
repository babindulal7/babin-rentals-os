# Database migration sequence and rollback plan

23 December 2026. Tested build: commit `048f76ef6b82545811dff8fbe5485993a0cb6752`. Staging is `klhmsrunqrdxjudyhnkm`; live is `sxguwvgoserhdolewibb`.

**Nothing in this plan has been run on staging or live.** The hosted databases were only read: catalogue structure and row counts, no client rows. Every batch needs Babin's own yes (N-5). This replaces the apply lists in `RC-21-STAGING-STEPS.md` §4 and `docs/live/APPLY_PLAN_BATCH_2_2026-12-18.md`.

## Summary

- **Staging lacks 54 files. Live lacks 62, of which 61 are applied** (0291 is skipped by ruling O-60).
- The full sequence ran without an error on local copies of both databases, and both ended at the tested structure apart from the leftovers in §3.4.
- **One decision blocks the start: 0302.** Ruling O-59 leaves it out, but 0327 fails without it. See §3.1.
- Every undo file was tested: apply, undo, apply again. All passed, 0362 included.
- Update the database first, then the app.
- **Live has no bookings, clients, invoices or payments.** `CLAUDE.md` N-5 says it has 246 bookings. Babin must confirm this is expected before any live step.

## 1. What each database has

Read 23 December 2026, 17:59 UTC. The names and numbers in the two ledgers are not reliable: 9 rows on each have a blank name, some files are recorded twice, and some ran under other names. So the check compared the real contents: every function, permission, policy, trigger, view, constraint, index and column (7,213 items on staging, 7,129 on live), against a local copy built from the repo files.

### Staging

| Item | Finding |
|---|---|
| Ledger rows | 316 |
| Postgres | 17.11 |
| Files missing | **54**: 0298, 0300, 0302, 0306–0319, 0321, 0323–0333, 0335, 0340–0362, 20261223150000 |
| 0260, 0261, 0266, 0271 | **In effect.** Recorded with a blank name or as `payment_allocation_service_only`. Older documents that call them missing are wrong |
| 0334 | Already applied on 22 December, ahead of 0323–0333. The rehearsal used that order and it works |
| Extra to the repo | `online_booking_away_mode`; six extra `payment_intents` columns; two extra `products` columns; unused refund functions (0358 drops them) |
| Rows | bookings 16, booking lines 15, invoices 6, payments 6, clients 5, products 17, units 30, reservations 4, expenses 36, users 22, audit events 464, Booqable holds 0 |

### Live

| Item | Finding |
|---|---|
| Ledger rows | 309 |
| Postgres | 17.6 |
| Files missing | **62**: the 54 above plus 0291, 0293, 0294, 0296, 0297, 0301, 0303, 0334 |
| 0291 | Do not apply. Live has the same functions, made by hand (O-60, R-1220) |
| 0056, 0059, 0060, 0069, 0073, 0081, 0082 | In effect under other names |
| 0047 sample data | Left out on purpose. Never apply it to live |
| Differs from the repo | Hand-made versions of several functions and policies (0358 and 20261223150000 replace the ones that behave differently); two `booking_lines` checks not yet validated (0358 validates them) |
| Rows | bookings, booking lines, invoices, payments, clients, reservations, Booqable holds: **all 0**. Products 204, units 28, users 6, audit events 508 |

The live counts were read twice, as a role that bypasses row security, so hidden rows are not the reason.

## 2. What to apply, in order

Rules for every batch:

1. Apply in the order shown, one file per transaction. 0340, 0352, 0355 and 0356 have no transaction of their own; use `psql -1 -v ON_ERROR_STOP=1 -f <file>`. That form was tested on all 54 staging files.
2. **Stop at the first error.** Later files do not notice a missing one: in the rehearsal, 0350 onward still applied after 0349 had failed.
3. Record each file in `supabase_migrations.schema_migrations` as `<number>_<name>`, so the next comparison is simple.
4. Run the proof query (appendix A) after each file, then stop at the end of the batch and wait for Babin's yes.
5. Do not use `scripts/build-staging-bundle.mjs` (fixed to 0262–0268) or `scripts/build-production-bundles.mjs` (fixed to an old list of 102 files).

How to read the tables:

- **Lock:** AE blocks reads and writes on that table; SRE blocks writes only. The locks are worked out from what each file changes, not measured on the server.
- **Time:** the slowest file took 134 ms locally (0345), on small data. The largest hosted tables are about 1.2 MB, so expect well under a second each. This grows if Booqable data is imported first. Apply with no one using the app and with `lock_timeout` set to 5 seconds.
- **Undo:** "safe" means rows written since are kept. It does not mean the old behaviour is good: undoing a security file reopens the fault it closed.
- **Proof:** a function or view fingerprint, or an object that must exist. † means a later file replaces it, so check it straight after that file, not at the end.

### Batch 1: Settings, payment hold, QR, pickup guards

Staging 3 files, live 9 files.

| File | Purpose | Data or structure | Strongest lock (table) | Undo | Proof it applied |
|---|---|---|---|---|---|
| 0293 (**live only**) | set_setting refuses unknown keys and bad values | Structure | functions, views or grants only | no file | `F` `settings_registry_key(text)` = `1d0399f462` † |
| 0294 (**live only**) | Edit booking read hides money from floor roles, adds VAT rate | Structure | functions, views or grants only | no file | `F` `read_booking_for_change(text)` = `fb9171edda` |
| 0296 (**live only**) | Optional rental length and notice limits (off by default) | Structure | SRE: booking_requests, bookings | no file | trigger `trg_booking_requests_booking_rules` on `booking_requests` |
| 0297 (**live only**) | Settings get a revision number and a reason; set_setting 5 to 7 arguments | Structure (new columns filled with default) | AE: settings, settings_history | no file | column `settings.last_reason` |
| 0298 | Payment hold check; payment link functions rebuilt | Data: adds one settings row, paymentHoldEnabled = false | functions, views or grants only | file; safe after new writes; never once 0327 is applied | `F` `payment_creation_allowed()` = `9bb8ff99aa` † |
| 0300 | Identity document share tokens | Structure (new table) | AE: document_access_tokens | file; **not safe**: drops the token table and every token in it | column `document_access_tokens.access_count` |
| 0301 (**live only**) | Pickup quantity guards, two handover views | Structure | AE: booking_stage_transitions; SRE: handover_lines, session_line_movements | file; safe after new writes | column `booking_stage_transitions.handover_session_id` |
| 0302 | QR token table and public resolver. **Owner ruling O-59 held this out** | Structure (new table) | AE: qr_tokens | no file | column `qr_tokens.created_at` |
| 0303 (**live only**) | Decline a damage finding, with a reason | Structure | AE: damage_findings | no file | column `damage_findings.decline_reason` |

### Batch 2: Availability, holds, booking requests, client messages

Staging 15 files, live 15 files.

| File | Purpose | Data or structure | Strongest lock (table) | Undo | Proof it applied |
|---|---|---|---|---|---|
| 0306 | Public request accepts catalogue items only | Structure | functions, views or grants only | no file | `F` `submit_booking_request(jsonb)` = `9ef7cdea78` † |
| 0307 | Public request binds only to the signed-in portal client | Structure | functions, views or grants only | no file | `F` `submit_booking_request(jsonb)` = `09794c9305` † |
| 0308 | Staff helper functions refuse clients | Structure | functions, views or grants only | no file | `F` `client_has_id_on_file(uuid)` = `e12c2f4592` |
| 0309 | Capacity counts holds that started earlier | Structure | functions, views or grants only | no file | `F` `get_available_product_capacity(uuid,tstzrange,uuid)` = `94d9d024ee` † |
| 0310 | Capacity counts partner stock again | Structure | functions, views or grants only | no file | `F` `enforce_inventory_reservation_capacity()` = `ae2cc698bd` † |
| 0311 | Booqable hold sync can be repeated safely | Data: older duplicate holds are marked superseded and cancelled | AE: external_holds | no file: duplicates stay cancelled | column `external_holds.superseded_at` |
| 0312 | Hold clash check ignores released reservations | Structure | functions, views or grants only | no file | `F` `check_external_hold_asset_conflict()` = `a507e1e8fb` |
| 0313 | VAT rate readable in the deposit view | Structure | functions, views or grants only | no file | `V` `bookings_deposit_v` = `62cc4b4cb0` |
| 0314 | Portal link needs a confirmed email | Structure | functions, views or grants only | no file | `F` `bind_online_account_to_client(uuid,uuid,text)` = `bbaae97ad5` |
| 0315 | Included parts are not priced again | Structure | functions, views or grants only | file; safe after new writes | `F` `create_booking(jsonb)` = `87d00d7f56` † |
| 0316 | Member discount follows the current gear | Structure | AE: booking_discounts; SRE: invoice_lines | file; **not safe**: drops two discount columns and their values | column `booking_discounts.member_bundle_percent` |
| 0317 | Confirm releases surplus units | Structure | functions, views or grants only | no file | `F` `confirm_booking_atomic(uuid,uuid,uuid,timestamp with time zone,text)` = `dd8a0c647c` † |
| 0318 | Confirm uses preparation and cleaning time | Structure | functions, views or grants only | no file | `F` `confirm_booking_atomic(uuid,uuid,uuid,timestamp with time zone,text)` = `8a67bcc088` † |
| 0319 | Client message and reminder hardening | Structure | AE: client_message_events, payment_reminders | file; safe after new writes | `V` `client_message_events_client_v` = `2b7df5f51d` |
| 0321 | Law 6: floor roles cannot write money; ID check rules | Structure | AE: client_id_documents; SRE: 10 tables incl. accessories, booking_crew_lines, cases | no file | trigger `trg_law6_money_write_guard` on `accessories` |

### Batch 3: Server-owned money and role limits

Staging 12 files, live 13 files.

| File | Purpose | Data or structure | Strongest lock (table) | Undo | Proof it applied |
|---|---|---|---|---|---|
| 0323 | Invoice number, status and paid amount set by the server | Structure | SRE: invoices | no file | trigger `trg_invoices_server_owned_fields` on `invoices` |
| 0324 | Credit note numbers; client ID and PAN columns | Structure | AE: clients, credit_notes | no file | `authenticated` has no INSERT on `credit_notes` |
| 0325 | Collateral documents limited by role and branch | Structure | AE: collateral_documents | no file | `F` `collateral_held_for_booking(uuid)` = `e9856af7ee` |
| 0326 | Coordinator can book a delivery | Structure | AE: booking_transport | no file | policy `booking_transport_insert_ops` text = `6e524dedb1` |
| 0327 | 18 Dec bug sweep. **Needs 0302** | Structure | functions, views or grants only | no file | `F` `request_jwt_role()` = `9ff904e548` |
| 0328 | Floor cannot write purchase cost or client ID | Structure | SRE: purchase_requests | no file | trigger `trg_floor_purchase_cost_write_guard` on `purchase_requests` |
| 0329 | TRUNCATE and direct writes on payment links and calendar tokens removed | Structure | functions, views or grants only | no file | `has_function_privilege('authenticated','public.get_calendar_feed(text)','EXECUTE')` is false |
| 0330 | Suspended portal users and staff never resolve to a client | Structure | functions, views or grants only | file; safe after new writes (reopens the gap) | `F` `auth_client_id()` = `f428db5911` † |
| 0331 | Portal profile writes only through its function | Structure | AE: client_collectors, online_profiles | file; safe after new writes (reopens the gap) | `has_table_privilege('authenticated','public.online_profiles','INSERT')` is false |
| 0332 | Evidence limited to own branch; locked evidence fixed | Structure | AE: evidence_references; SRE: evidence_files | file; safe after new writes | trigger `evidence_files_lock_guard` on `evidence_files` |
| 0333 | Deposit release Owner only; no self-approved expense | Structure | AE: expenses; SRE: deposit_movements | file; safe after new writes: approver columns stay | column `expenses.approved_at` |
| 0334 (**live only**) | Purchases of Rs 50,000 or more: Owner decides | Data: flags such requests | AE: purchase_requests | file; safe after new writes: flag column stays | column `purchase_requests.owner_decision_required` |
| 0335 | Hold sync adds up bulk lines | Structure | AE: external_holds | no file | column `external_holds.booqable_line_ids` |

### Batch 4: Extensions, deposits, evidence, payments

Staging 10 files, live 10 files.

| File | Purpose | Data or structure | Strongest lock (table) | Undo | Proof it applied |
|---|---|---|---|---|---|
| 0340 | One extension clash decision for each booking | Structure | functions, views or grants only | no file | `F` `extend_booking(jsonb)` = `7028a20197` † |
| 0341 | Hold key includes the Booqable planning id. Needs 0311 | Structure (unique index rebuilt) | AE: external_holds | no file | column `external_holds.booqable_planning_id` |
| 0342 | Setting for crew TDS rate | Structure | functions, views or grants only | no file | `F` `settings_registry_key(text)` = `31e33322fc` |
| 0343 | Public availability counts Booqable holds | Structure | functions, views or grants only | no file | `F` `public_availability(uuid[],date,date)` = `7d7c036a38` † |
| 0344 | Public request stores VAT and tiered advance | Structure | functions, views or grants only | no file | `F` `submit_booking_request(jsonb)` = `c65422ef3d` |
| 0345 | Damage on quantity stock | Structure | AE: damage_findings | file; **not safe** once a quantity finding exists: the undo refuses | column `damage_findings.product_id` |
| 0346 | Deposit balance and expense decisions set by the server | Structure | SRE: expenses, security_deposits | file; safe after new writes | trigger `expenses_write_guard` on `expenses` |
| 0347 | Closing a rental locks its evidence | Structure | SRE: bookings, evidence_references | file; safe after new writes: locks already set stay | trigger `trg_lock_evidence_on_booking_close` on `bookings` |
| 0348 | Approved purchase content is fixed | Structure | functions, views or grants only | file; safe after new writes | `F` `purchase_request_approver_is_owner(uuid)` = `6468308c64` |
| 0349 | Payment identity, advances, unique provider reference. Needs 0330 | Data: works out paid and open amounts again on bills with unlinked advances | SRE: bookings, invoices, payment_reversals, payments | file; safe after new writes for structure; **recomputed figures stay** | trigger `trg_draft_invoice_counts_prior_advances` on `bookings` |

### Batch 5: Trial line: signatures, crew pay, permission switches

Staging 8 files, live 8 files.

| File | Purpose | Data or structure | Strongest lock (table) | Undo | Proof it applied |
|---|---|---|---|---|---|
| 0350 | No self-approved purchase | Structure | SRE: purchase_requests | file; safe after new writes | trigger `trg_purchase_request_separation` on `purchase_requests` |
| 0351 | A signature needs its image | Structure | SRE: booking_stage_transitions, evidence_files, signatures | file; safe after new writes | trigger `zz_receiver_signature` on `booking_stage_transitions` |
| 0352 | Crew pay hidden | Structure | AE: crew_assignments, crew_bookings | file; safe after new writes (reopens the read) | `F` `crew_payout_visible()` = `fe428574f9` |
| 0353 | Warehouse reads no client ID; only Owner refunds online | Structure | functions, views or grants only | file; safe after new writes (reopens both) | `F` `record_online_payment_refund(uuid,text,text,text)` = `20afb196b1` |
| 0354 | Coordinator sees crew day rate. Needs 0352 | Structure | functions, views or grants only | file; safe after new writes | `V` `crew_bookings_v` = `c20517a99e` |
| 0355 | Permission switches | Structure (two new tables) | AE: permission_switch_history, permission_switches; SRE: 10 tables incl. booking_discounts, booking_lines, bookings | **none** | column `permission_switch_history.action_key` |
| 0356 | Line amount follows edits | Structure | SRE: booking_lines | no file: drop 1 trigger, 1 function | trigger `trg_zz_booking_line_total` on `booking_lines` |
| 0357 | Confirmed lines change only in Edit booking | Structure | SRE: booking_lines | no file: drop 1 trigger, 1 function | trigger `trg_confirmed_line_stock` on `booking_lines` |

### Batch 6: Drift repair, alone

Staging 1 files, live 1 files.

| File | Purpose | Data or structure | Strongest lock (table) | Undo | Proof it applied |
|---|---|---|---|---|---|
| 0358 | Brings both servers back to the tested build | Structure (checks existing booking lines) | AE: booking_lines, external_holds | **none**: restore the backup | staging `0358b`, live `0358a` in the proof query |

### Batch 7: Audit fixes and Record Deposit

Staging 5 files, live 5 files.

| File | Purpose | Data or structure | Strongest lock (table) | Undo | Proof it applied |
|---|---|---|---|---|---|
| 0359 | Undoing an approval is a decision | Structure | functions, views or grants only | file; safe after new writes | `F` `enforce_approver_is_actor()` = `b6c377f29d` |
| 0360 | Records change only through their own action | Structure | AE: rental_drafts; SRE: 14 tables incl. booking_lines, booking_stage_transitions, bookings | file; safe after new writes, only after 0361 is undone | trigger `trg_h_direct_rental_line_write` on `booking_lines` |
| 0361 | Payment locks, safe retries, number counters. Needs 0360 | Data: adds three number counters | AE: external_refs; SRE: 5 tables incl. booking_lines, booking_stage_transitions, deposit_movements | file; safe after new writes: counters stay, numbers are not reused | trigger `trg_resync_draft_after_subrental` on `booking_lines` |
| 0362 | Record Deposit. Needs 0361 | Structure | AE: deposit_movements | file; safe after new writes: deposits and notes stay | column `deposit_movements.notes` |
| 20261223150000 | Recorded cancellation; audit names the signed-in person. Must be last | Structure | functions, views or grants only | file; safe after new writes (reopens AUD-002) | `F` `cancel_booking(jsonb)` = `f821c44b84` |
No file adds an enum value, so none needs a transaction of its own for that reason.

### Addition, 23 December: the launch blockers (0363 to 0367)

These belong to `claude/launch-blockers-20261223`. With that branch the counts above rise by five. Apply them in number order after 0362 and before 20261223150000, so that file stays last. They were not part of the rehearsal on copies of staging and live; they were built and undone on the test database only. Repeat the rehearsal before the first hosted run.

| File | What it does | Undo |
|---|---|---|
| 0363 | Additional bill after issue | file; bills already made stay |
| 0364 | A deposit refund waits for the dues | file; safe after new writes |
| 0365 | Daily Closing stores cash deposits and refunds | file; signed figures and columns stay |
| 0366 | Clear a failed equipment check | file; cleared checks stay cleared |
| 0367 | Bills are not written by hand | file; no data |

0362 also changed after the rehearsal (review fixes, `7699f4e7`). Undo in reverse order, 0367 first.

## 3. What can fail or do harm

### 3.1 Needs a decision first: 0302

Ruling O-59 (R-1219.14) keeps 0302, the public QR lookup, out until tokens can be created. The rehearsal without it stopped at 0327: `relation "public.qr_tokens" does not exist`. Without 0327 the end state also lacks its payment check, booking rule and role fixes.

- **(a) Include 0302. Recommended.** It was tested in this sequence. 0327 then removes browser writes to the table, so no signed-in user can create a token, and the public lookup finds nothing until tokens exist.
- **(b) Keep it out.** 0327 must first be split and the whole sequence tested again.

### 3.2 Checks on existing rows

All ran as counts on 23 December. **Every result was 0 on both databases.** Run them again just before the batch, because staging changes and live may be filled.

| File | If the count is above 0 | Query |
|---|---|---|
| 0311 | Older duplicate holds are superseded, and active ones cancelled. Cannot be undone. Reproduced locally: one of two was cancelled | `select count(*) from (select row_number() over (partition by booqable_order_id, product_id, coalesce(asset_id,'00000000-0000-0000-0000-000000000000'::uuid) order by created_at desc, (status='active') desc, updated_at desc, id desc) rn from external_holds) z where rn>1` |
| 0334 (live) | Those requests are marked for the Owner | `select count(*) from purchase_requests where greatest(coalesce(total_estimated_cost,0), coalesce(quantity*estimated_unit_cost,0)) >= 50000` |
| 0349 | **The file fails.** Reproduced locally; nothing changed. Reconcile the duplicates first | `select count(*) from (select 1 from payment_intents where provider_ref is not null and btrim(provider_ref)<>'' group by provider, provider_ref having count(*)>1) z` |
| 0349 | Paid and open amounts are worked out again on those rentals. Save the figures first | `select count(*) from payments where invoice_id is null and status='Received' and payment_type='Advance Payment'` |
| 0358 | The check stays unvalidated and a warning is shown | `select count(*) from booking_lines where not (discount_amount <= (qty::numeric*rate)*days::numeric)` |
| 0358 | Same | `select count(*) from booking_lines where not (rate>=0 and discount_amount>=0 and (supplier_cost is null or supplier_cost>=0) and (markup_amount is null or markup_amount>=0))` |
| 0298 | The existing setting is kept | `select count(*) from settings where key='paymentHoldEnabled'` |
| 0361 | The existing counters are kept; check their values | `select count(*) from number_sequences where sequence_key in ('document','maintenance','sub_rental')` |

### 3.3 Applying a file twice

0345, 0355, 0357, 0360, 0361 and 0362 fail when run a second time. They roll back and change nothing. If the connection drops, run the proof query before trying again.

### 3.4 Differences that remain at the end

- **Staging** keeps the `online_booking_away_mode` table (closed to all browser users), the extra `payment_intents` and `products` columns, and their indexes and rules.
- **Live** keeps five functions that differ only in comments or text encoding, four extra `external_holds` indexes, and one stricter permission. No behaviour difference was found.

### 3.5 App and database order

**Database first, then the app, in the same quiet period.**

| Case | What happens |
|---|---|
| New app, old database | **Breaks.** Nine functions it calls are missing on staging and ten on live: Record Deposit, permission switches, quantity damage, collateral receive and return, QR lookup and others. Two pickup views are also missing on live |
| Old app (`main`, `9ce02064`), new database | Every function it calls still exists. Its settings save still matches after 0297. **Not proven by driving the app.** Expect refusals where the new rules apply: self-approved purchases or expenses, a signature without an image, equipment added to a confirmed rental outside Edit booking |
| Booqable hold sync, new database | Needs the version that sends line and planning ids (0335, 0341). Confirm which version is running before batch 3 |
| Server functions | `calendar-feed` uses the service key, so 0329 does not stop it. `pay-init` and `rider-link` no longer read the token from the web address: deploy them with the app |

Which app build each site runs today was not checked.

## 4. Rollback

Default: **fix and go forward.** Go back only when people cannot work, or money or stock is wrong. Undo the newest file first, inside the current batch only. Undoing an old file while later ones stand puts old faults back.

| Batch | If a file fails | If the fault appears later | Cannot be undone |
|---|---|---|---|
| 1 | That file rolls back. Fix, then continue | Forward. 0298's undo must not run once 0327 is in: it would overwrite 0327's fix | 0300's undo deletes its share tokens; 0293–0297, 0302, 0303 have no undo file |
| 2 | Same | Forward. Only 0315, 0316 and 0319 have undo files | 0311's cancelled holds; 0316's undo drops discount values |
| 3 | Same. If 0327 fails on `qr_tokens`, see §3.1 | 0330–0334: undo, newest first. 0323–0329 and 0335: forward, or the backup | 0331's undo also gives back TRUNCATE on three tables, which is looser than before |
| 4 | Same. 0349: reconcile duplicates first | 0345–0349: undo, newest first. 0340–0344: forward | 0349's recomputed figures: restore the backup if they are wrong. 0345's undo refuses once a quantity finding exists |
| 5 | Same | 0350–0354: undo only while 0355–0357 are absent; otherwise forward | 0355 has no undo. 0356 and 0357: drop their trigger and function |
| 6 | Same | **Forward, or restore the backup.** This is why 0358 stands alone | 0358 has no undo |
| 7 | Same | Undo in this order: 20261223150000, 0362, 0361, 0360, 0359. 0360 refuses while 0361 stands | Number counters, deposits and notes stay, by design |

**Restore the backup when** figures or rows are wrong and no undo returns them, and no real work has been recorded since the backup. If work has been recorded, a restore loses it: fix forward instead, unless Babin accepts the loss. If an app was already released, put the previous app back before undoing the database.

On live, the undo files for 0315 and 20261223150000 return the repo's previous version, not live's hand-made one. The backup is the only exact way back.

## 5. Before each batch

| # | Step | Who |
|---|---|---|
| 1 | Decide 0302 (§3.1) | **Babin** |
| 2 | Confirm that live is meant to have no bookings, clients or payments | **Babin** |
| 3 | Choose a quiet time; pause the Booqable sync and stop staff use | **Babin** |
| 4 | Take a fresh full backup with `scripts/backup-db.mjs`, and save the ledger table too. Keep a copy off the machine. The free plan has no point-in-time recovery | **Babin** (only Babin holds the live login) |
| 5 | Run `npm run check:dump -- <file>`. It expects about 10 MB; a smaller file gives a warning, and under 256 KB is suspect. Live has few rows, so read the warning, don't ignore it | **Babin**, Claude reads the result |
| 6 | Restore that backup into a scratch project, never into live. Compare row counts and sign in once. **No restore test is recorded yet, so live must wait for this** | **Babin**, Claude checks counts |
| 7 | Run the counts in §3.2 and the proof query. Stop if any result differs from this document | Claude, read-only |
| 8 | Say yes to this batch by number | **Babin** |
| 9 | Apply the batch | **Babin** on live. On staging Babin, or Claude after that yes |
| 10 | Run the proof query and the security advisor; report; stop | Claude, read-only |
| 11 | After batch 7, release the matching app and server functions | **Babin** |
| 12 | Walk one rental from booking to closing on staging | Babin and Claude |

Take a new backup before batches 1, 4 and 6 at least. Batch 4 changes figures and batch 6 has no undo. Start live only after staging has finished all seven batches and run the trial for one day (`RC-21-STAGING-STEPS.md` §10).

## 6. Rehearsal

Run on local Postgres 17.6 databases with the hosted permission defaults. The starting copies matched the hosted fingerprints, except for the formatting of two unused staging functions and TRUNCATE permission on two live tables.

| Test | Result |
|---|---|
| Clean build from all 358 files | Passed |
| Staging copy + 54 files | 54 passed |
| Live copy + 61 files | 61 passed |
| Apply, undo, apply again, for each pending file with an undo, on both copies | All passed, 0 differences. From 0350 on: 0350–0354, 0359–0362 and 20261223150000 |
| 0355, 0356, 0357, 0358 | No undo file, so not tested |
| Batch 7 undone in reverse and applied again | Passed, 0 differences |
| Same, with a deposit note and a used number counter present | Both kept |
| 0360 undone while 0361 stands | Refused, nothing changed |
| Live copy, 0302 left out | **0327 failed** |
| Live copy with a duplicate payment reference, then 0349 | **0349 refused**, as designed |

**Not verified:** lock times with people working; two users at once; Supabase's own login and storage parts (a stand-in was used locally); the backup and restore; which app and sync versions are running; the old app driven against the new database.

## Appendix A. Proof query

Read-only. It returns `true` for each file in effect. Tested on the local copies: each pending file gave `false` before and `true` straight after. At the end, the 12 files marked † show `false` because later files replace them; all others show `true`. `0358a` is the proof on live and `0358b` on staging.

```sql
with want(file, kind, name, expected) as (values
  ('0293','F','settings_registry_key(text)','1d0399f462'),
  ('0294','F','read_booking_for_change(text)','fb9171edda'),
  ('0296','T','booking_requests','trg_booking_requests_booking_rules'),
  ('0297','C','settings','last_reason'),
  ('0298','F','payment_creation_allowed()','9bb8ff99aa'),
  ('0300','C','document_access_tokens','access_count'),
  ('0301','C','booking_stage_transitions','handover_session_id'),
  ('0302','C','qr_tokens','created_at'),
  ('0303','C','damage_findings','decline_reason'),
  ('0306','F','submit_booking_request(jsonb)','9ef7cdea78'),
  ('0307','F','submit_booking_request(jsonb)','09794c9305'),
  ('0308','F','client_has_id_on_file(uuid)','e12c2f4592'),
  ('0309','F','get_available_product_capacity(uuid,tstzrange,uuid)','94d9d024ee'),
  ('0310','F','enforce_inventory_reservation_capacity()','ae2cc698bd'),
  ('0311','C','external_holds','superseded_at'),
  ('0312','F','check_external_hold_asset_conflict()','a507e1e8fb'),
  ('0313','V','bookings_deposit_v','62cc4b4cb0'),
  ('0314','F','bind_online_account_to_client(uuid,uuid,text)','bbaae97ad5'),
  ('0315','F','create_booking(jsonb)','87d00d7f56'),
  ('0316','C','booking_discounts','member_bundle_percent'),
  ('0317','F','confirm_booking_atomic(uuid,uuid,uuid,timestamp with time zone,text)','dd8a0c647c'),
  ('0318','F','confirm_booking_atomic(uuid,uuid,uuid,timestamp with time zone,text)','8a67bcc088'),
  ('0319','V','client_message_events_client_v','2b7df5f51d'),
  ('0321','T','accessories','trg_law6_money_write_guard'),
  ('0323','T','invoices','trg_invoices_server_owned_fields'),
  ('0324','N','credit_notes','INSERT'),
  ('0325','F','collateral_held_for_booking(uuid)','e9856af7ee'),
  ('0326','P','booking_transport booking_transport_insert_ops','6e524dedb1'),
  ('0327','F','request_jwt_role()','9ff904e548'),
  ('0328','T','purchase_requests','trg_floor_purchase_cost_write_guard'),
  ('0329','X','get_calendar_feed(text)','EXECUTE'),
  ('0330','F','auth_client_id()','f428db5911'),
  ('0331','N','online_profiles','INSERT'),
  ('0332','T','evidence_files','evidence_files_lock_guard'),
  ('0333','C','expenses','approved_at'),
  ('0334','C','purchase_requests','owner_decision_required'),
  ('0335','C','external_holds','booqable_line_ids'),
  ('0340','F','extend_booking(jsonb)','7028a20197'),
  ('0341','C','external_holds','booqable_planning_id'),
  ('0342','F','settings_registry_key(text)','31e33322fc'),
  ('0343','F','public_availability(uuid[],date,date)','7d7c036a38'),
  ('0344','F','submit_booking_request(jsonb)','c65422ef3d'),
  ('0345','C','damage_findings','product_id'),
  ('0346','T','expenses','expenses_write_guard'),
  ('0347','T','bookings','trg_lock_evidence_on_booking_close'),
  ('0348','F','purchase_request_approver_is_owner(uuid)','6468308c64'),
  ('0349','T','bookings','trg_draft_invoice_counts_prior_advances'),
  ('0350','T','purchase_requests','trg_purchase_request_separation'),
  ('0351','T','booking_stage_transitions','zz_receiver_signature'),
  ('0352','F','crew_payout_visible()','fe428574f9'),
  ('0353','F','record_online_payment_refund(uuid,text,text,text)','20afb196b1'),
  ('0354','V','crew_bookings_v','c20517a99e'),
  ('0355','C','permission_switch_history','action_key'),
  ('0356','T','booking_lines','trg_zz_booking_line_total'),
  ('0357','T','booking_lines','trg_confirmed_line_stock'),
  ('0358a','N','stock_adjustments','INSERT'),
  ('0358b','F','record_sign_in_event(text,text,text,text,jsonb)','f698a528f2'),
  ('0359','F','enforce_approver_is_actor()','b6c377f29d'),
  ('0360','T','booking_lines','trg_h_direct_rental_line_write'),
  ('0361','T','booking_lines','trg_resync_draft_after_subrental'),
  ('0362','C','deposit_movements','notes'),
  ('20261223150000','F','cancel_booking(jsonb)','f821c44b84')
)
select file, coalesce(case kind
  when 'F' then expected = left(md5(lower(regexp_replace(regexp_replace(pg_get_functiondef(to_regprocedure('public.'||name)), '--[^\n]*', '', 'g'), '\s+', '', 'g'))), 10)
  when 'V' then expected = left(md5(pg_get_viewdef(to_regclass('public.'||name)) || coalesce((select reloptions::text from pg_class where oid = to_regclass('public.'||name)), '')), 10)
  when 'C' then exists (select 1 from pg_attribute where attrelid = to_regclass('public.'||name) and attname = expected and not attisdropped)
  when 'T' then exists (select 1 from pg_trigger where tgrelid = to_regclass('public.'||name) and tgname = expected and tgenabled <> 'D')
  when 'P' then exists (select 1 from pg_policy where polrelid = to_regclass('public.'||split_part(name,' ',1)) and polname = split_part(name,' ',2) and left(md5(pg_get_expr(polwithcheck, polrelid)), 10) = expected)
  when 'X' then not has_function_privilege('authenticated', 'public.'||name, expected)
  when 'N' then not has_table_privilege('authenticated', 'public.'||name, expected)
end, false) as applied
from want order by file;
```
