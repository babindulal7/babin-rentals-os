# DUET-03 — Database migration audit

Agent A, 21 Dec 2026. Candidate `claude/duet-a-release-20261221`. Ledgers read with Supabase `list_migrations` (read-only) at about 23:10 UTC 20 Dec; nothing was applied, written or backed up. Agent B's and the staging task's notes (`/mnt/project-files/duet-review/`) were used as leads and checked again here.

## 1. Chain on the candidate

- 329 files. Numbers 0291 to 0329 present except **0299 and 0304** (documented skips) and **0320** (reverted by #670; its SQL returns as 0327).
- Duplicate number: only the documented 0188 pair. The 0327 clash between #685 and #686 is resolved in the candidate (R-1221.4).
- Four timestamp-named files (`20261124223021`, `20261124223053`, `20261124223115`, `20261125150654`) sort **after** every 03xx file in a from-scratch build, but were applied on live and staging in November and December between 0270 and 0279. Checked for drift:
  - `20261125150654` defines `cancel_booking` and three cancel guards. No 03xx file redefines them; 0329 adds `cancel_booking_with_fee` and calls `cancel_booking`, so it does not depend on order.
  - `20261124223021` sets `search_path` on seven functions with `alter function`. Only `trg_prevent_sign_in_events_mutation` is redefined later (0273). On **staging**, 0273 ran after the alter, so that function keeps 0273's own setting there; live and a fresh build end with the alter. Low risk (P3): both settings are pinned.
  - The other two touch policies, indexes and one constraint that no later file changes, except `calendar_feed_tokens` (0276), which ran before them on every database.

## 2. Applied state (read-only `list_migrations`)

| Project | Ref | Applied of 0291-0329 |
|---|---|---|
| Staging | `klhmsrunqrdxjudyhnkm` | 0291, 0292, 0293, 0294, 0295, 0296, 0297, 0303, 0305, 0322 |
| Live | `sxguwvgoserhdolewibb` | 0292, 0295, 0305, 0322 |

The 20 Dec staging applies (0293, 0294, 0296, 0297, 0303 at 18:37-18:44 UTC) are not yet in `MIGRATION_LEDGER.md`. Everything before 0291 is applied on both (some older rows under earlier names or timestamp versions; nothing foreign since 19 Dec).

## 3. Checks on 0291-0329

| Check | Result | How |
|---|---|---|
| Builds from scratch | Pass | `npm run check:pglite` on the candidate: all files apply; definer `search_path` pinned for every definer function; no view readable by anon; no unauthorised anon RPC |
| Security definer `search_path` | Pass | same gate (catalogue check, not a text grep) |
| Transaction boundaries | 0292, 0295, 0305 have no `begin/commit`; each is a small set of statements and the Supabase migration runner wraps a file in one transaction. Every other file has exactly one `begin` and one `commit`; none uses `concurrently`. | text scan |
| Idempotency | 0301 is not re-runnable (four triggers, one index and two views created without a prior drop or `if not exists`); a second run fails inside its transaction and changes nothing. Every other policy and trigger is preceded by `drop ... if exists`. P3. | text scan |
| Functions, grants, RLS | Pass for the paths the gates cover | `check:security` (phase 3 13/13, null-role gate 0 unguarded), lifecycle 132/132 including L145-L156 |
| 0327 restrictions | `qr_tokens` read-only to `authenticated` (TRUNCATE and DML revoked), public resolver shows public items only and never a unit tag, payment checks use `cancelled_at`, counter sales skip staff booking rules | lifecycle L152-L154, phase 3 QR test |
| 0328 | TRUNCATE revoked from anon/authenticated on every public table and in default privileges; direct DML revoked on `payment_intents` and `calendar_feed_tokens`; post-conditions inside the file pass in the build | `check:pglite` |
| 0329 | see §5 | lifecycle L155, L156 |
| 0330 | redefines `enforce_inventory_reservation_capacity` (0310) and `confirm_booking_atomic` (0318) with only the lock clauses changed | two-connection race on PG 17.12 (05): 0 deadlocks in 150 rounds |

## 4. Dependencies that set the order

- **0303 before the app:** `src/lib/queries/approvals.ts`, `decideApproval.ts` and `declineDamage.ts` read `damage_findings.declined_at`, which 0303 adds. Staging has 0303 since 20 Dec; **live does not**, so an app build from main on live fails those reads until 0303 is applied. (#678's OS-BUG-03 traced the staging cockpit error to this.)
- **0327 before any booking-rule setting:** staging has 0296 without 0327, whose §2 fixes 0296's system-write bypass. Do not set a minimum rental above 1 day on staging until 0327 is applied.
- **0321 before 0323-0326:** 0321 creates `reject_money_blind_money_write()`; 0322 (already applied) re-creates it with the same body, so 0321 changes nothing for clients when it lands after 0322.
- **0329 after 0327 and 0328:** no object dependency; numbered order.
- **0330 after 0310 and 0318:** it replaces their function bodies, so it must come later or an older body wins.
- Batch-2 exclusions (O-59, O-60): **0302 is held** out of batch 2 until tokens can be created; **0291 is not applied on live** (live keeps identical trigger functions). 0327 recreates `resolve_public_qr_token` from 0302, so **0327 needs 0302** on a database. Either apply 0302 with 0327, or hold both — Babin's decision D-6.
- 0305 hotfix bundle: matches the migration byte for byte, and **0305 is already applied on staging and live** (19 Dec). The bundle must not be run again.

## 5. Exact execution order (not run; Babin applies, N-5)

**Staging** (pending, in order): 0298, 0300, 0301, [0302 — D-6], 0306, 0307, 0308, 0309, 0310, 0311, 0312, 0313, 0314, 0315, 0316, 0317, 0318, 0319, 0321, 0323, 0324, 0325, 0326, 0327 [needs 0302 — D-6], 0328, 0329, 0330.

**Live**: as staging, plus first 0293, 0294, 0296, 0297, 0303 in numbered order among them (0291 stays off, O-60). Live goes only after the same list has passed on staging.

Per database: fresh backup with `scripts/backup-db.ps1` (runbook `ROUTINE_BACKUP_AND_RESTORE.md` §1, keep the SHA-256), then apply one file at a time.

### Preflight (read-only)

```sql
select version, name from supabase_migrations.schema_migrations order by version desc limit 15;
select count(*) from supabase_migrations.schema_migrations;
select exists (select 1 from pg_proc where proname = 'reject_money_blind_money_write') as has_0322_guard;
select to_regclass('public.qr_tokens') is not null as has_0302;
```

### Postflight (read-only, after each file)

Each of 0321 to 0329 ends with a `do $post$` block that raises if its grants, policies or triggers are missing, so a clean apply is itself the first check. Then:

```sql
select version, name from supabase_migrations.schema_migrations order by version desc limit 3;
-- after 0328:
select count(*) from information_schema.table_privileges
 where table_schema = 'public' and privilege_type = 'TRUNCATE' and grantee in ('anon', 'authenticated');  -- expect 0
-- after 0329:
select has_function_privilege('anon', 'public.cancel_booking_with_fee(jsonb)', 'execute');  -- expect false
select tgname from pg_trigger where tgname = 'trg_floor_tiered_product_line';                -- expect one row
```

## 6. Revert files

| File | Refuses when | Data it would drop |
|---|---|---|
| `rollbacks/0298_revert.sql` | 0327 is applied (`request_jwt_role()` exists) | none |
| `rollbacks/0300_revert.sql` | `document_access_tokens` has rows | the token table |
| `rollbacks/0301_revert.sql` | `booking_stage_transitions.handover_session_id` holds values | that column |
| `rollbacks/0315_revert.sql` | — | none |
| `rollbacks/0316_revert.sql` | `booking_discounts` holds membership item or bundle percentages | two columns |
| `rollbacks/0319_revert.sql` | — | none (restores the pre-0319 staff delete policy) |
| `rollbacks/0322_revert.sql` | (existing) | — |
| 0327 | **no revert file yet**; 0298's revert refuses while it is applied | — |

*(21 Dec, D-5 answered, R-1221.7: the in-file REVERT blocks are removed; the rollbacks file is the one copy. The rest of this paragraph describes the earlier state.)* Each migration from 0298 to 0319 also carried #685's REVERT comment block; both copies agree except 0316 (the block keeps the columns, the file drops them only when empty). D-5 picks one location.
