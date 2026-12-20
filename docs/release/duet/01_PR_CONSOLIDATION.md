# DUET-02 — PR consolidation

Agent A, 21 Dec 2026. Base: `main` at `99f8fa2d5`. Read-only findings first, then what the candidate branch `claude/duet-a-release-20261221` takes. No PR is merged or closed by this work.

## Findings per PR

| PR | Finding | Candidate takes |
|---|---|---|
| #686 sweep fixes as 0327 | 0320's SQL unchanged as 0327, app fixes, R-1218.3, lifecycle L152-L154 (bug-review thread's). Clean on main. | All of it, as 0327. |
| #685 Completion Phase 1 on main | Rulings O-59 to O-64, O-66 to O-68 (`RULINGS-2026-12-20.md`), revert blocks on 0298/0300/0301/0315/0316/0319, batch-2 bundle fixes, `scripts/verify-migration-reverts.mjs`, 0305 hotfix bundle, read-only legacy-gap check. **Its 0327 duplicates main's 0321** (O-71 purchase cost trigger, O-72 ID write policies) and collides with #686's 0327. Its L147 change checks a gate key that only its 0327 raises. | Everything except its 0327 and the L147 change; main's 0321 stays the one implementation (least code, already merged and tested). |
| #682 Completion Phase 1, old base | Superseded by #685 for the rulings and guards. **Commit `aa8b8bb0` (20 Dec backend security patch) is in #682 only**: revoke TRUNCATE from anon/authenticated on all public tables and default ACL; revoke direct DML on `payment_intents` and `calendar_feed_tokens`; new `client-unsubscribe` function; CORS allow-list for send-email, morning-digest, push-send; constant-time service-key compare; fixed error text in rider-link and calendar-feed; `verify_jwt` stated per function; local auth config; planner 0319 false-positive fix; O-78 to O-81. | `aa8b8bb0`, its migration renumbered 0325 → 0328. Its note that finance keeps a direct `credit_notes` INSERT (O-80) is stale: main's 0324 revoked it (stricter wins, B-1). |
| #684 revert files 0315, 0316, 0319 | Rollback SQL only, CI green. **0316's revert drops `booking_discounts.member_item_percent` and `member_bundle_percent`**: any membership percentages written after 0316 are lost; the file says so. 0319's revert restores the staff DELETE policy on `client_message_events` (the pre-0319 state). 0315's revert re-creates function bodies only; no row deletes. | Taken as files (they apply only by hand). Recommendation in `02_DATABASE_MIGRATION_AUDIT.md`: for 0316 prefer forward recovery (drop triggers, keep the columns); dropping the columns is an owner decision (D-2). |
| #678 P0 trial repairs | Targets `release/v1-internal-trial`; conflicts again because the trial branch got the same guard fix (`f16d7e30`). | Depends on D-1. |
| #679 cockpit figures | Stacked on #678; CI green. | Depends on D-1. |
| #644 quotation PDF (closed 18 Dec) | Its five source files are byte-identical on main (landed through `991a03a4`). | Nothing to carry. |

## Superseded once the candidate merges

#682 (all its content is in #685 or the candidate), #685, #686, #684 — each only after Babin's yes.

## Candidate built (21 Dec)

Branch `claude/duet-a-release-20261221` on `main` `99f8fa2d5` (Babin chose main, D-1).

1. #686 merged as it stands (0327).
2. #685 merged without its 0327 and its L147 change (R-1221.4).
3. #682's `aa8b8bb0` cherry-picked; migration renumbered 0328.
4. #684 merged.
5. Review fixes: revert files for 0300, 0301, 0316 refuse while they would drop data; 0298's revert refuses while 0327 is applied; #685's 0319 REVERT block now also drops the two client views 0319 added, so both 0319 reverts agree and `scripts/verify-migration-reverts.mjs` passes all six blocks (it failed 0319 before).
6. O-87 (a) and O-88 (b) as 0329 (R-1221.1, R-1221.2).

`npm run gates`: PASS 18 of 18; 873 test files, 9,170 tests; lifecycle 132 of 132; check:pglite 329 migration files from scratch. See `08_TEST_EVIDENCE.md` once written, and PROGRESS.md (21 Dec).

Open on this list: the two copies of the 0316 revert still differ (the comment block keeps the columns; the rollback file drops them only when empty) — D-5 picks the one location.
