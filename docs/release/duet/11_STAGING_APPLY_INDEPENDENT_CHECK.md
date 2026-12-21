# Independent check of the staging apply plan (24 changes, QR included)

The bug-review thread wrote this on 22 Dec 2026 between 00:57 and 01:30 NPT, at Babin's request ("independently verify ... do not apply migrations").
It checks the plan in `/mnt/project-files/duet-review/staging-ledger-2026-12-21.md` §11.
Staging was only read. Nothing was applied, written or backed up, and live was not contacted.

## What was read

| Source | Read at | Result |
|---|---|---|
| Staging project `babin-staging` (ref `klhmsrunqrdxjudyhnkm`) | 21 Dec 19:15 UTC | Postgres 17.11, `ACTIVE_HEALTHY`, database 35 MB |
| `supabase_migrations.schema_migrations` on staging | 21 Dec 19:15 UTC | 314 rows. The newest is `0303_damage_finding_decline` (20 Dec 18:44 UTC). `qr_tokens` and `request_jwt_role()` are both absent. |
| Repo `main` | `343798ce` | 326 migration files |
| Release candidate | `claude/duet-a-release-20261221` at `ddaec1bc` | Adds 0328, 0329, 0330 and the guarded rollback files |

The applied set was taken from staging's ledger, one 4-digit number per row. The timestamp rows `20261123000260`–`269` map to 0260–0269, and `payment_allocation_service_only` maps to 0271. It is saved in `evidence/staging-applied-2026-12-21.txt`.

## 1. The list is exactly right

The repo files on `main` that staging has not applied are, in number order:

0298, 0300, 0301, 0302, 0306, 0307, 0308, 0309, 0310, 0311, 0312, 0313, 0314, 0315, 0316, 0317, 0318, 0319, 0321, 0323, 0324, 0325, 0326, 0327

That is the same 24 as §11 Part 1. No staging row lacks a repo file. The only duplicate number in the repo is 0188, and both of its files are applied.

## 2. The 24 apply in order on staging's starting point

Tool: `node docs/release/duet/tools/staging-replay.mjs . docs/release/duet/evidence/staging-applied-2026-12-21.txt apply`. It runs on PGlite 0.5.8 (PostgreSQL 18.3 core) with the repo's `supabase/pglite-prelude.sql`, and uses no data.

- Base: 302 of 302 of staging's applied files built, including 0303, 0305 and 0322 ahead of 0298.
- Preflight: `qr_tokens`, `request_jwt_role()` and `payment_creation_allowed()` were all absent, which matches staging.
- All 24 files applied, one at a time and in §11's order, with no errors. Each file's own post-condition blocks ran inside it.

Agent B's sign-off already covers the same SQL on PostgreSQL 17.12. This run adds the check against staging's actual applied set.

## 3. Dependencies

- **0327 needs 0302.** 0327 recreates `resolve_public_qr_token` and changes grants on `qr_tokens`, so 0302 must come first. The order does that, and the replay confirms 0327 succeeds after 0302.
- **0327 says "apply after 0296, 0298, 0302".** 0296 is already applied, and 0298 and 0302 come earlier in the list.
- **0323 says "apply after 0322".** 0322 has been applied on staging since 19 Dec.
- **0321 versus 0322.** 0321 recreates `reject_money_blind_money_write()` with the same body as 0322, so 0322 being applied first changes nothing. The guard ends up on 11 tables; §5 says 10 because it doesn't count the `clients` table from 0322.
- **The six files that #685 and the candidate edit** (0298, 0300, 0301, 0315, 0316, 0319) are identical to `main` once comments and whitespace are removed. Staging can apply `main`'s files now without falling out of step with the candidate later.

## 4. Statements that touch existing staging data

Only three statements in the 24 files run against existing rows outside a function body:

| File | Statement | Staging data (21 Dec 19:2x UTC) | Effect |
|---|---|---|---|
| 0298 | seeds `paymentHoldEnabled` = **false (hold Off)** when an Owner exists, `on conflict do nothing` | 0 rows for that key, 5 Owner users | A row is **inserted with the hold Off** (R-1219.2). Online payment RPCs stay revoked from every API role either way. |
| 0311 | marks duplicate live `external_holds` as superseded, then adds a unique index | 0 rows in `external_holds` | Nothing changes, and the index builds. |
| 0316 | adds a check constraint to `booking_discounts` | 0 rows | It builds. |

Everything else creates or replaces functions, triggers, policies and grants, or adds tables and columns.

## 5. Post-checks (§5 and §11), run on the replay

All of these passed:

- 0298: `payment_creation_allowed` exists.
- 0300: `document_access_tokens` exists.
- 0302: `qr_tokens` exists with row security on.
- 0323: `trg_invoices_server_owned_fields` is on `invoices`.
- 0325: `collateral_documents_v` exists.
- 0327:
  - `request_jwt_role()` exists.
  - `authenticated` has no TRUNCATE or INSERT on `qr_tokens` and keeps SELECT.
  - `anon` has no SELECT on `qr_tokens` but can execute `resolve_public_qr_token`.
  - `create_payment_intent` and `create_booking_payment_link` are not executable by `authenticated`.

## 6. Undo (rollback) procedures — one risk found

| | Result |
|---|---|
| Changes with an executable revert file | 6 of the 24: 0298, 0300, 0301, 0315, 0316, 0319. The other 18, including **0302 and 0327**, have only a note in the file or nothing. For those, the database backup is the undo. |
| `main`'s revert files, run newest first after all 24 | All six ran. **0298's revert silently undid part of 0327:** `payment_creation_allowed()` no longer existed, and `create_payment_intent` lost its cancelled-booking check, while `request_jwt_role()` stayed. |
| The candidate's revert files (`ddaec1bc`) | 0319, 0316, 0315, 0301 and 0300 ran. **0298's revert refused:** "0327_sweep_2026_12_18_fixes is applied; revert 0327 first". The 0327 fixes stayed intact. |
| Re-applying after those reverts | 0300, 0301, 0315, 0316 and 0319 all re-applied cleanly. |
| Data guards | The candidate's 0300, 0301 and 0316 reverts refuse while they would delete saved data (Agent B proved this for 0316 on PostgreSQL 17). On staging today, `document_access_tokens` doesn't exist yet and `booking_discounts` is empty. |

**Rule for staging until the candidate is merged:** if an undo is ever needed, use the candidate's files in `supabase/rollbacks/`, never `main`'s. To undo 0327 or 0302, restore the backup.

## 7. Backup gate (not done: waits on Babin)

Babin has not taken the staging backup yet. The checks to run on it are in `13_STORAGE_AND_BACKUP_VERIFICATION.md`, together with the source figures read today.

## 8. Still needed before running Part 1

1. Babin runs the backup, and it passes the checks in document 13.
2. **Babin explicitly says yes** to the apply. Nothing here authorizes it.
3. Run Part 1 one file at a time, stopping on the first error, then run §11's postflight checks.
4. Part 2 (0328, 0329, 0330) comes only after the candidate is merged and CI on `main` is green.
