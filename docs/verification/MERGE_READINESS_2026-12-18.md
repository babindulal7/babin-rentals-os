# Merge readiness of open PRs, 18 Dec 2026

**Base:** `origin/main` `3ec2553a5`, read at about 14:00 NPT on 18 Dec. **Open PRs:** 9 when counted; this PR (#663) and the gates PR (#664) were opened afterwards. This is read-only work. Nothing was merged, closed, approved or commented on. The only branches pushed are this session's own: #660, #663 (this report) and #664 (gates baseline).

## Update, 18 Dec about 15:30 NPT (after the integration)

The sections below are the 14:00 measurements and stay as written. This block says what changed since.

- **Integration.** `integration/main-2026-12-18` merges #661 and then #662 onto `main` `3ec2553a5`, adds two repair commits (the `npm run gates` drift check; the Edit Booking VAT preview), and folds in #660, #663 and #664. On tree `d845650e5`: `npm run gates` 18 of 18 PASS (865 test files, 9,080 tests; `check:pglite` 319/319; `check:lifecycle` 120/120). The built app was driven under the production CSP as Owner and as Warehouse: no console error, no CSP violation, and Warehouse sees no money. Details: the top entry of `PROGRESS.md`.
- **Not on `main` yet.** This session's own push to `main` was refused by the permission layer, so the integration is a branch and a draft PR for you to merge. Merge it with a merge commit, not a squash: GitHub then marks #661, #660, #663 and #664 merged by itself. #662 is stacked on #661's branch, so close it by hand, and close #659 (superseded by #662; a 4-line difference).
- **Question 1 below (does a merge publish the app?) is answered by evidence from here, not by you.** None of the 10 workflow files has a deploy step: 9 run only by hand (`workflow_dispatch`), and `ci.yml` runs on a push to `main` and only verifies. The Cloudflare Worker `babin-rentals-os` was last modified on 22 Nov, while `main` was pushed at least 12 times between 13 and 18 Dec. The Vercel team the connector sees has no projects. A Cloudflare Workers Build attached to the repository would not show in any of these; if one is attached, it has not deployed since 22 Nov.
- **Verdicts after the integration.** #661, #662, #660, #663, #664: in the integration PR. #659: close. #649: after launch. #639: needs the four rate rulings logged (B-2). #633: needs the Law 3 ruling. #574: after launch. #569: drop the binary bundle.
- **New open decisions:** O-65 to O-69, the five bug-review `TODO(decision)` markers that were in the code but not in the register.
- **Merge order now (replaces section 5):** (1) the integration PR, with a merge commit; (2) close #662 and #659; (3) back up, rehearse on staging, and apply batch 2 then batch 3 to live by Tue 29 Dec (yours, N-5; see `docs/live/APPLY_PLAN_BATCH_2_2026-12-18.md`), with 0305 sooner if you agree with O-64; (4) #639, #633 and #569 once their blockers are cleared; (5) after launch: #574 and #649.

## What moved while this was written

My first scan (about 04:00 NPT, `main` `9a06308`) found 23 open PRs. Since then:

- **04:10 NPT:** #658 merged. It carried #642, #646, #653, #655 and #656, which GitHub closed as merged.
- **05:01 and 05:17 NPT:** `main` took two commits that change CI workflows and docs only: the consolidated CI and `docs/DEVELOPMENT-WORKFLOW.md`. No migration and no app code changed.
- **07:44 NPT:** eleven PRs were closed unmerged on the owner's instruction, each with a written reason, branches kept: #634, #636, #637, #640, #643, #644, #645, #647, #648, #651, #652.
- **New:** #660 (this session's live batch 2 plan), #661 (READY) and #662 (draft, stacked on #661).

## Method

- PR state, mergeability and check runs come from the GitHub REST API on each exact head SHA. Branch protection cannot be read on this plan (HTTP 403), so "required" checks are **not measured**; the table shows the checks that ran.
- "Merges clean" is `git merge-tree --write-tree` against `main` (the same test as a throwaway merge, without touching a worktree).
- "Identical on main" compares each file the PR changed with the same path on `main` by blob id.
- "Collisions" are numeric migration prefixes that would repeat in the merged tree. `check:pglite` fails on any repeat except the approved 0188 pair.
- A second reader re-checked six of the earlier verdicts. Two other re-check batches were stopped by the account's usage limit, so for those PRs I re-measured with git instead. I did not run any PR's code.

## 1. Read this first

1. **Nothing open is ready to merge tonight except docs.** The three docs PRs from this session are safe to merge: #660 (live batch 2 plan), #663 (this report) and #664 (gates baseline). Everything else needs your eyes or a fix.
2. **#661 is the one that matters.** READY, 181 files, 14 migrations (0305 to 0318). It merges clean, `Standard CI` is green on its exact head, and no migration number clashes. It edits the money engine (`money.ts` and `pricingPipeline.ts`: 36 lines added, 8 removed), the page boot and CSP (`index.html`, `public/boot/*.js`, `vercel.json`, `vite.config.ts`), and adds migrations live does not have. Its description lists what it leaves to you (merging, applying 0305 to 0318 after a backup, two old staging passwords still in git history, and several `TODO(decision)` items). I did not review its code.
3. **0305 (in #661) removes a grant that is open on live today.** `authenticated` can execute `process_due_client_message_events(integer)` on both live and staging, while its twin `process_due_payment_reminders` is service-role only (read-only grant check, 18 Dec). Per 0305's header the public booking page signs up anyone who types an email. I did not call the function and did not check whether sign-up is open. This is decision O-64 in #660.
4. **`main` already holds app code for migrations that live does not have** (0293 to 0303), and #661 would add more. I could not tell whether a merge to `main` publishes the staff app: the Vercel team the connector sees has no projects. If a merge does publish it, hold merges until the database batches are applied. This is question 1 below.
5. **Four answered rulings exist only in an unpushed local commit.** Decisions S-3, S-4, S-5 and S-6 from the 17 Dec review, with the answers recorded as "ANSWERED 17 Dec", are in commit `d3d3ad248` in your main checkout (branch `fix/security-complete-f01-f03`). `main` has none of them (S-3 to S-6: 0 mentions in `PLAN.md` and `docs/OPEN_DECISIONS.md`). #652 is closed, so that commit is now their only record. The 0298 payment hold in batch 2 (O-58) follows from S-6. See question 3.
6. **`npm run gates` is broken on `main`** by the consolidated CI: it exits 2 with "CI drift in job 1: 3 verification commands in ci.yml, 19 in run-gates.mjs". `main`'s own CI is green on `3ec2553a5`. Details are in #664.
7. **`PROGRESS.md` collides at the top between PRs.** Each PR that adds an entry conflicts with the others there. Keep both entries. Never take a side that shortens the file: `main`'s has 44,056 lines, the closed #652 head had 113 and #651 had 142.
8. **Order rule inside the database batches:** 0291 (batch 2) before 0312 (#661). Both replace `check_external_hold_asset_conflict()`; applying 0291 later would undo 0312.

## 2. The nine open PRs

Legend. **Std** = `Standard CI (typecheck, test, security, PGlite)` on the exact head. **T** = the old `typecheck · test · build`. **D** = `disposable` browser run: red on every old head because the Actions budget is $0 (R-1218.1 moved it to the Mac), so it is not counted. **—** = no check ran.

| PR | Head | Checks | Merges clean | Migrations | Contains | Launch | Verdict |
|---|---|---|---|---|---|---|---|
| #662 | `99ce3dba1` | Std ✅ | ✅ (on #661) | 0319 | #661 (stacked), #659's commit | P1 | merge after #661 |
| #661 | `c13aeaa85` | Std ✅ | ✅ | 0305 to 0318 | — | P0 | needs decision: read the money and CSP diffs, then merge |
| #660 | `9b996dda0` | — (docs only) | ✅ | none | — | P0 | merge now |
| #659 | `e22905672` | T ❌ D ❌ | ❌ 1 file | 0304 | — | P1 | close after #662 merges |
| #649 | `b9c908390` | T ✅ D ❌ | ❌ 2 files | none | — | P2 | after launch |
| #639 | `e37ed160f` | T ✅ D ❌ | ✅ | none | — | P0 | needs fix: log the rate rulings (B-2) |
| #633 | `da004c16b` | T ✅ D ❌ | ✅ | none (SQL script) | — | P1 | needs decision: Law 3 exception |
| #574 | `e9bd72b74` | T ✅ D ❌ | ❌ 1 file | none | — | P1 | after launch |
| #569 | `534d5569c` | T ❌ and ✅ (two runs) D ❌ | ❌ 11 files | none | — | none | needs fix: drop the binary bundle |

What each cell rests on:

- **#662.** Its description says "do not merge before #661" and to retarget it to `main` afterwards. It replaces #659. Merged tree of `main` + #662: 315 numbered migration files, highest 0319, no repeated prefix except 0188. Open question for review: see "Laws" below.
- **#661.** Base is current `main`; 65 commits; 181 files, 132 of them differ from `main` and 49 are new, none identical (nothing is already on `main`). Its own description claims 864 test files and 9,057 tests, `check:pglite` 318 of 318 and `check:lifecycle` 120 of 120. I did not re-run those.
- **#660.** `PROGRESS.md` is its only overlap with #661 and #662.
- **#659.** Its one conflict is the pinned migration-count test. #662 re-cuts it as 0319, which differs from #659's 0304 in 4 lines: the renumbering comment and one null-safe role guard (`coalesce(v_role, '')`).
- **#649.** The two conflicts are `settingsStore.ts` and `Today.tsx`. After a rebase it also needs a settings-registry entry and an edit to the 0293 key list (from a reader's check of the code; not run). The entry is gated on `'Rental Coordinator'` (`BookingDetail.tsx:2624`, `Today.tsx:709`), which is a crew role. The system role is `Coordinator`, so the check never matches a system role and fails closed. P2 by the launch plan.
- **#639.** Scripts, tests and docs only; no migration. My scan of the lines it adds found no service-role, secret-key, token, database-URL or password strings. The three new scripts import only `node:` modules and PGlite, no Postgres or Supabase client. It also fixes the restore drill (release reliability). The cutover scripts serve Day X (31 Jan). It needs the four owner rate dispositions logged: a `RULINGS` entry, a `PROGRESS` Ruled line and `// RULING` tags at the code.
- **#633.** Two files: a live SQL script and its record. The script hard-deletes `bundle_items`, `bundles`, `product_units` and `products` on live (expected counts in the script: 204 products, 28 units, 7 bundle items), **and switches the Pokhara branch `BR-PKR-01` and its warehouses off** (`is_active = false`; the branch itself is not deleted). It runs as a dry run by default (`v_commit := false`), stops on any count mismatch or unexpected reference, and its own header requires a fresh backup, a dry run and your yes. Its stated authority ("Replace with Booqable", a Law 3 exception) appears in no `RULINGS` file, `OPEN_DECISIONS.md`, `PLAN.md` or `docs/plans` on `main` (searched).
- **#574.** Sticker Station print history and queue. Its only conflict is `.github/workflows/ci.yml`, which the consolidated CI replaced. QR and barcode work is P1 by the launch plan.
- **#569.** Docs, images and a `CLAUDE.md` exception (R-7.3). It also adds a binary git bundle and a patch under `handover/`; R-7.3 covers notes and plans only. Its 11 conflicts are all docs.

### Laws touched

- **#661:** Law 1 (pricing engine files edited). Booking lifecycle and stock (`create_booking`, `confirm_booking`, capacity, external holds: 0309 to 0312, 0315 to 0318). Law 6 (0313 exposes `vat_rate` through the masked view `bookings_deposit_v`, nulled for money-blind roles). 0317 releases extra units instead of deleting them. Nothing applied to live (N-5).
- **#662 and #659:** Law 6 question. 0319 keeps two policies that let a client read their own rows: `client_message_events` (through the booking's client) and `payment_reminders`. Those rows carry amounts (`payment_reminders.outstanding_amount`, event payloads). The header states this as intended, and strips amounts only from the staff RPC output. Whether a client may read those figures is your call, not mine.
- **#633:** Law 3 (nothing is deleted), by a script run by hand on live; it also switches a branch and its warehouses off.
- **#660, #639, #574, #569, #649:** none found.

## 3. The earlier 17: what happened, and whether the measurements agree

Merged by #658 at 04:10 NPT: #642, #646, #653, #655, #656.

Closed unmerged at 07:44 NPT. The reason is the one in each closing comment; the numbers are mine.

| PR | Closing reason (short) | Files changed | Identical on `main` | Differ | Not on `main` | Number collisions |
|---|---|---|---|---|---|---|
| #652 | `main` has repaired 0298, 20261125150654 and 0300; would cut `PROGRESS.md` to 113 lines; reused 0296 and 0297 | 6 | 0 | 3 | 3 | 3 |
| #651 | repaired 0300 and 0301 on `main`; reuses 0296 to 0299 | 48 | 6 | 13 | 29 | 3 |
| #648 | payment fix is 0298; cancellation covered by 20261125150654 | 3 | 0 | 1 | 2 | 2 |
| #647 | repaired as 0298; 0296 taken | 3 | 0 | 2 | 1 | 1 |
| #645 | evidence for branches `main` has since replaced | 1 | 0 | 0 | 1 | 0 |
| #644 | #650 carried every file onto `main` | 12 | 12 | 0 | 0 | 0 |
| #643 | #650 carried its files; later work built on them | 9 | 5 | 4 | 0 | 0 |
| #640 | 250 commits behind; 0274 to 0283 collide | 222 | 38 | 81 | 103 | 5 |
| #637 | #660 makes the same ledger correction | 1 | 0 | 1 | 0 | 0 |
| #636 | already on `main` through #655 | 63 | 47 | 16 | 0 | 0 |
| #634 | already on `main` through #655 | 46 | 24 | 22 | 0 | 0 |

Every closing reason is consistent with what I measured. No file in #634, #636, #643 or #644 is missing from `main`. The files "not on `main`" in #640 (103), #651 (29), #652 (3) and #645 (1) exist only on the kept branches. Per `docs/DEVELOPMENT-WORKFLOW.md` ("never close or discard unintegrated work") they stay there until someone decides otherwise.

## 4. Migration numbers

| Where | Numbers |
|---|---|
| On `main`, applied on both databases | up to 0295 (0299 is absent on purpose; 0304 is unused) |
| On `main`, applied on neither (batch 2, see #660) | 0291 (staging only), 0293, 0294, 0296, 0297, 0298, 0300, 0301, 0302, 0303 |
| Open PRs | 0305 to 0318 (#661, 14 files), 0319 (#662), 0304 (#659, dropped when #662 lands) |
| Closed PRs (branches kept) | 0296 to 0299 (#647, #648, #651, #652) and 0278 to 0283 (#640) all collide with `main`; renumber to 0320 or higher if anyone revives them |

- **Collisions among open PRs and with `main`: none.** Merged tree of `main` + #662: 315 numbered files, highest 0319, only the 0188 pair repeats.
- **Ledger.** `main`'s "Next free number" line still says 0304. After #661 and #662 merge it is 0320. #660 corrects 46 ledger status rows and leaves that line alone.

## 5. Merge order for Babin

1. **Answer question 1** (does a merge publish the app?). If yes, do steps 5 and 6 before any merge.
2. **#661**, after reading the `money.ts`, `pricingPipeline.ts` and CSP diffs.
3. **#662**, retargeted to `main`. Then close #659.
4. **#660**, **#663** and **#664**. Each needs a `PROGRESS.md` fix after the one before; keep both entries. This session fixes them if it is told of the conflict.
5. **Back up, rehearse on staging, apply to live (yours, N-5):** batch 2 (0291, 0293 to 0303) and batch 3 (0305 to 0319), by Tue 29 Dec. See `docs/live/APPLY_PLAN_BATCH_2_2026-12-18.md`.
6. **0305 sooner** if you agree with O-64.
7. **#639** after the rate rulings are logged, **#633** after you rule on the Law 3 exception, **#569** after the binary bundle is dropped.
8. **After launch:** #574 and #649.

## 6. Task 3: the 13 Dec rulings are carried on `main`

Checked against `origin/main` (code and migrations identical at `506f49ecd` and `3ec2553a5`).

| Ruling | What was checked | Result |
|---|---|---|
| R-1213.1 a client block needs a reason | `0289_client_block_and_deactivation_reasons.sql` refuses `char_length(btrim(reason)) < 10`. `src/actions/clients/blockClient.ts:161` refuses a reason under 10 characters after trim. Lifecycle step L103 is at `scripts/e2e-lifecycle.mjs:11589`. | ✅ in code and database. L103 is `ok` in `check:lifecycle` 106/106 (this session, 18 Dec). |
| R-1213.2 deactivation needs a reason of 10+ characters | 0289's trigger `clients_deactivation_reason_required` on `public.clients` exists on live (catalog check, 18 Dec); 0289 is recorded as applied on staging. `src/actions/clients/mergeClients.ts:214` writes `Merged into ${survivorProfile.record.id}`; `record.id` is the client code (`toClientRecord`). | ✅ |
| R-1213.3 keep the seven payment buttons | `src/modules/finance/modals/RecordPaymentModal.tsx:145-152` lists Bank Transfer, Cash, Fonepay, eSewa, Khalti, Card, Cheque; the `RULING 2026-12-13 (R-1213.3, O-21)` comment is at line 140. | ✅ |
| R-1213.4 five floor defaults stay (O-23 to O-27) | `docs/OPEN_DECISIONS.md` (top entry and §22) and five rows of `PLAN.md` §4.2 read "answered 13 Dec: ⭐ kept (R-1213.4)". | ✅ |
| Decision sheet points to the ruling | `docs/plans/DECISION_SHEET_2026-12-12.md` had no pointer to `RULINGS-2026-12-13.md`. | ❌, fixed in this PR (two lines at the top). |

No new ruling and no new migration were written for these items. 0289 is applied on both databases (13 Dec), not "verified locally, not applied" as the launch plan says.

## 7. Questions for Babin (choose one per question)

1. **Does a merge to `main` publish the staff app anywhere automatically?**
   (a) Yes, so hold all merges until the database batches are applied · (b) No, I deploy by hand · (c) Not sure, check the hosting settings first
2. **#661, which carries 0305 to 0318 and the money-file edits:**
   (a) Merge now and rehearse its migrations on staging next · (b) Rehearse its migrations on staging first, then merge · (c) Not yet
3. **Commit `d3d3ad248` holds the 17 Dec review and your answers S-3 to S-6, and none of it is on `main`:**
   (a) Port the review and the four decisions to `main` in a docs-only PR, written as the commit records them, for you to confirm · (b) Push the commit as it is to a new branch · (c) Leave it local
4. **#633 deletes the sample catalogue on live and its authority is in no ruling:**
   (a) Rule the Law 3 exception in a `RULINGS` file, then it can merge · (b) Keep the script out of `main` · (c) Later
