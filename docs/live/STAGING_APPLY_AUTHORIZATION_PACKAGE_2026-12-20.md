# Staging apply — authorization package (20 Dec 2026)

**Status: a request. Nothing here is authorized or applied.** Applying a migration needs the owner's separate written yes (N-5). Target: `babin-staging` only. Live is out of scope.

Evidence: `docs/verification/STAGING_MIGRATION_RECONCILIATION_2026-12-20.md`.

## 1. Why
The release build reads columns that staging does not have. Staging's own error log (19 Dec) shows: `damage_findings_v.declined_at` ×7 (Today cockpit), `settings.revision` ×99 (Settings). The code in #678 makes the screens fail safely; only the migrations remove the cause.

## 2. Options (smallest first)
| Option | Migrations | Fixes | Notes |
|---|---|---|---|
| A (minimum) | 0297, 0303 | Settings reads; cockpit damage approvals | Rehearsed: applies cleanly after 0322. 0297 re-declares `set_setting`; 0293 normally precedes it, so A leaves the settings function without 0293's registry checks. Prefer B. |
| **B (recommended)** | 0293, 0294, 0296, 0297, 0303 | A plus the settings contract and booking rules the release code expects | Rehearsed: applies cleanly |
| C | B + 0298, 0300, 0301 | adds payment-hold security, document-access tokens, handover guards | 0298 and 0300 change security behaviour; review separately. Rehearsed: applies cleanly |
| D | all 23 | the release branch as written | Rehearsed: applies cleanly. **Keep 0302 out unless the owner decides otherwise: #676 lists Batch 2 as skipping 0291 and 0302.** If 0302 is excluded, D is 22 files. |

## 3. Preconditions (all must hold before any apply)
1. **Backup, taken by the owner.** I could not take one: it needs the staging database connection string, which no tool in this environment holds, and I will not handle it. Run on the owner's machine, with the string in a hidden prompt:
   `powershell -File scripts\backup-db.ps1 -BackupFile D:\backups\staging-20261220.dump`, then `npm run check:dump`. The script refuses to overwrite and prints a SHA-256; a restore has **not** been verified by it.
2. **0322.** It is applied on staging but not in the release branch. Decide which PR (#668 or #669) owns it before the release branch is rebuilt, or apply order will diverge between staging and the branch.
3. Quiet window: no one using the review site during the apply.
4. Apply in numeric order, each file in its own transaction, stop at the first error.

## 4. After apply
`notify pgrst, 'reload schema';` then re-run the OS-BUG-03 check on the review site; confirm `declined_at` in `information_schema.columns`; re-read the Postgres error log for the two messages above.

## 5. Revert
Each file's own header states its revert, except 0298, 0300, 0301, 0302, 0315, 0316 and 0319, which carry none and need a written revert before they are applied (open item O-61). 0303 and 0297 keep their columns on revert (nothing is deleted).

## 6. Owner decisions (21 Dec 2026)
- **Option B chosen** (0293, 0294, 0296, 0297, 0303; 0302 stays out).
- **PR #668 owns 0322** (`0322_law6_clients_credit_guard`). PR #669 must drop its claim to that number before either lands.
- **Still open:** precondition 1 (owner-taken backup, verified with `npm run check:dump`) and precondition 3 (quiet window). **Nothing has been applied.** I apply only after the owner confirms the backup file and its SHA-256, and a window.
- Open item: 0322's file reaches the release branch only when #668 does; until then staging has an object the branch cannot rebuild.

## 7. Applied (21 Dec 2026, staging `babin-staging` only)
Owner waived the backup ("not real data"). Applied through the Supabase connector, one transaction per file, in order; the file's own `begin`/`commit` was dropped because the connector wraps each call:
| File | Staging ledger version |
|---|---|
| 0293_settings_server_contract | 20261220183759 |
| 0294_read_booking_for_change_money_and_vat | 20261220183820 |
| 0296_booking_rules | 20261220184119 |
| 0297_settings_revisions_and_reasons | 20261220184323 |
| 0303_damage_finding_decline | 20261220184424 (+ `notify pgrst, 'reload schema'`) |

Read-back: `damage_findings_v` exposes `declined_at`, `declined_by`, `decline_reason`; `settings.revision` exists; one `set_setting` overload; 4 helper functions and 4 triggers present; `decline_reason` not selectable on the base table; the cockpit query (`declined_at is null`) runs. 0302 stays unapplied. Production untouched.
**Not yet done:** signed-in re-run of OS-BUG-03 on the review site (owner sign-in needed); the 99 `settings.revision` and the `declined_at` log errors have not been re-read after a fresh page load.
