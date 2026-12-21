# RC-19.7 Verification

Branch `rc19/security-remediation-20261222`. Base `origin/integrate/release-rc-20261221` at `1306fcad89086c314c5de4b44617491fe78f45d7`.

## Tested commit

| Item | Value |
|---|---|
| Tested SHA (all gates below) | `7ede8875306396c7ac92f797ee5afe4c53d09b3f` |
| Implementation commit | `110271a9f184c6fd1907b2d19b820cbc8a9124d9` (RC-19 migrations, code, docs, negatives) |
| Fixture commit | `7ede8875306396c7ac92f797ee5afe4c53d09b3f` (settleDeposit fixtures act as Owner, R-1220.5) |
| Working tree at the gate run | clean (`git status --short` empty) |
| CI on this SHA | none. Not dispatched; needs the owner's go-ahead |

## Gate run on the tested SHA

The gates ran in one background job against the committed tree, one step after another, each with its exit code recorded in `F:\babin-rc19-logs\gates-rc19-7ede88753.txt`.

| Step | Command | Exit | Result |
|---|---|---|---|
| Migration integrity | `check:pglite` (first step) | 0 | 332 files, 0 unapproved numeric collisions |
| PGlite chain | `npm run check:pglite` | 0 | 332/332 applied, 0 failed (PostgreSQL 18.3, PGlite 0.5.8) |
| View leak | same | 0 | 53 public views checked, 0 readable by anon |
| View write | same | 0 | 0 view write grants for anon or authenticated; 0 required security_invoker views missing the option |
| Function leak | same | 0 | 23 public functions executable by anon, 0 unauthorized |
| Trigger RPC | same | 0 | 131 public trigger functions checked, 0 executable by anon |
| Definer hygiene | same | 0 | 291 definer functions checked, 0 without a pinned search_path |
| Clash and RLS | same | 0 | 3 staff-only tables checked, 0 violations |
| Public catalogue privacy | same | 0 | 7 anonymous cases checked, 0 violations |
| Lifecycle | `npm run check:lifecycle` | 0 | 130/130 green, 0 known-red, 0 failed |
| Lifecycle ids | same | - | 130 steps, 130 distinct ids (the duplicate `L68` is now `L68` and `L68b`; both tests kept) |
| Typecheck | `tsc --noEmit` | 0 | no errors |
| Touched unit tests | `vitest run` on `rbac.test.ts`, `settleDeposit.test.ts`, `idAndCollectors.test.ts`, `manageCollector.test.ts` | 0 | 4 files, 106 tests passed |
| Security negatives | `scripts/rc19-security-negatives.mjs` | 0 | 332 applied, 0 skipped; **121/121 cases passed** |

`check:pglite` and `check:lifecycle` both exit 0 in the same run on the same SHA, which is the R-35 condition. Both run on PGlite, not Supabase. They prove the chain builds and the view and function gates hold. They do not prove production RLS.

Receipts written by the gates: `.pglite-result.json` and `.lifecycle-result.json` in the worktree, both `success: true` for `7ede8875`.

## Baseline: the defects

The same negative harness, run with migrations `0330` to `0333` skipped, fails 20 of 121 cases. Those failures are the defects the work order names:

- Coordinator reads full customer ID numbers from the `online_profiles` base table (R-OP-4).
- A client can update and physically delete its own profile (D-OP-1, D-OP-2).
- Accounts and a client can insert and update collectors (D-CC-1, D-CC-3).
- A staff account whose email matches a client resolves to that client (R-EM-1).
- Warehouse and Technician can link evidence to a booking in another branch (D-EV-1).
- A locked file and its reference can still be changed or soft-removed (D-EV-5, D-EV-6, D-EV-8, D-EV-9).
- Admin, Manager, Accounts and Coordinator can release a deposit (D-DEP-1).
- Accounts and Owner can approve their own expense (D-EXP-1, D-EXP-2).

Logs: `F:\babin-rc19-logs\rc19-negatives-BASE.log` (101 pass, 20 fail).

## Mutation check

Every denied write is run inside `begin` and `rollback`. The target table is hashed before and after. The case passes only if the statement is refused or affects zero rows and the table hash is unchanged. All denied cases on the post-fix chain pass that check.

## Issues found and fixed during verification

These are recorded because each one is a real failure, not a cosmetic one:

1. `0331` dropped and recreated `online_profiles_self`. The 2026 migration `20261124223115` alters that policy by name, and it sorts after `0331`, so the chain stopped at that file. Fix: the policy is kept, and `0331` revokes the write privileges instead (the privilege is the enforcement).
2. The harness created the second branch before its `created_by` user existed. Fix: seed order.
3. The harness gave both clients the same phone number, and `clients.phone` is unique. Fix: one phone each.
4. `check:pglite` reported that anon could execute the four new trigger functions, because PostgreSQL grants `EXECUTE` to `PUBLIC` by default. Fix: the 0278 pattern (`revoke execute ... from public, anon, authenticated`). A trigger fires without an `EXECUTE` check, so the triggers still work; the negatives confirm it.
5. Six `settleDeposit` unit tests acted as Accounts, which R-1220.5 now refuses. Fix: the fixture acts as Owner. The assertions are unchanged.

## Not run in this pass

- **`npm run gates` (full).** The full script includes the complete unit suite and `test:coverage`. On this machine, with other sessions running their own gates, `test:coverage` failed on the same code earlier (Windows worker timeouts, recorded in RC-14). It was not run for this SHA, so no coverage total is reported.
- **Full unit suite.** Only the four touched test files ran.
- **CI on this SHA.** None exists. The CI-links line of the work order is therefore empty. Dispatch needs the owner's go-ahead.
- **Browser and Playwright acceptance** (RC-19.8). See RC-19-BROWSER-SECURITY.md.
- **`client_collectors_v` role matrix.** Not in the negative set.
- **Evidence read scope and job-level linking.** Owner decisions (RC-19-EVIDENCE-SECURITY.md).
- **Refund gating, expense approver configuration, branch rule for money actions.** Owner decisions (RC-19-FINANCIAL-AUTHORITY.md).

## Remaining blockers

1. Owner decisions listed in RC-19-CANDIDATE-IDENTITY.md (candidate line; the RC-16 rulings; Warehouse on `online_profiles_v`).
2. Owner decisions in RC-19-EVIDENCE-SECURITY.md and RC-19-FINANCIAL-AUTHORITY.md.
3. CI on the tested SHA.
4. `npm run gates` (full) and coverage on this SHA.
5. Staging and browser acceptance, which need credentials not present here.
