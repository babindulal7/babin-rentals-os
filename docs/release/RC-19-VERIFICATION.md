# RC-19.7 Verification

Branch `rc19/security-remediation-20261222`. Base `origin/integrate/release-rc-20261221` at `1306fcad89086c314c5de4b44617491fe78f45d7`.

## Result

- **RC-19 automated verification is complete for the verified source `d6abf5d4f9753c1b9e582afdef56e9532a404af5`, within the scope of its negatives and gates.** Three CI runs on that commit all succeeded (see "CI and Windows verification"). Local full gates pass on `65a94dc3ca9912cf0afc7e5b181e3575fe028051`, a commit whose verification fingerprint equals that of `d6abf5d4f`. Security negatives pass 121 of 121 on the same fingerprint.
- **The PR #692 comparison found defects in this source that those negatives and gates do not cover.** They are listed under "Defects found after verification". Two are high severity, and fixing them changes the verified source, so they need owner approval.
- **Not executed:** browser acceptance for nine roles and hosted staging acceptance (RC-19.8). See "Not verified" below.
- **Owner decisions remain open:** RC19-1 to RC19-8 (`docs/OPEN_DECISIONS.md` §28).

A passing gate does not close a security finding on its own. The findings here are closed by the negative cases, which fail on the base chain and pass on the fixed chain.

## Commits and evidence SHAs

| Item | Value |
|---|---|
| Verified source SHA (tested by CI and both Windows runs) | `d6abf5d4f9753c1b9e582afdef56e9532a404af5` |
| Local full gates and negatives tested SHA | `65a94dc3ca9912cf0afc7e5b181e3575fe028051`. Same verification fingerprint as `d6abf5d4f` (below) |
| Documentation evidence SHA | the commit that introduces this record's CI section. It is recorded in the issue #676 update and in the commit message, not inside this file |
| CI on the verified source | three runs, all `success`: CI `51016924456`, Windows PR smoke `51019150832`, Windows PG17 concurrency `51019159184` |
| RC-19 implementation (migrations 0331 to 0333, app gate, negatives harness, docs) | `110271a9f184c6fd1907b2d19b820cbc8a9124d9` |
| Settlement unit fixtures act as Owner (R-1220.5) | `7ede88753` |
| Verification record and browser-acceptance status (docs only) | `fda9bd54d` |
| Staging inventory tripwire expectation (test only) | `65a94dc3c` |
| Commits after `65a94dc3c` | `d6abf5d4f` (docs only: `PLAN.md`, `PROGRESS.md`, `docs/OPEN_DECISIONS.md`, this file). Then the documentation commit that adds the CI section |

## Gate fingerprint

Gates and receipts identify the tested source with `verificationSourceHash` (`scripts/test-receipt.mjs`). It hashes every tracked or untracked-but-not-ignored file under `src`, `scripts`, `supabase`, `packages`, `package.json`, `package-lock.json`, `tsconfig*.json`, `vite.config.ts`, `vitest.config.ts` and `.github/workflows`. It does not hash documentation, `PLAN.md`, `PROGRESS.md` or the rulings files.

| Point | Fingerprint |
|---|---|
| Recorded by the local gate run on `65a94dc3c` (`.lifecycle-result.json` and `.pglite-result.json`) | `3e350c4758bb3834050dea6eb3dccbce629a964d13555e035fa61acb56a47ab0` |
| Computed on `d6abf5d4f`, before the documentation commit | `3e350c4758bb3834050dea6eb3dccbce629a964d13555e035fa61acb56a47ab0` (equal) |
| Computed after the documentation commit | recorded in the issue #676 update, with the commit SHA |

The documentation commit changes no file the fingerprint covers, so the gates do not need to rerun. `lint:progress` reads `PROGRESS.md`, which the fingerprint does not cover, and it was re-run on the final tree.

## CI and Windows verification (`d6abf5d4f`)

All three runs were manual dispatches on branch `rc19/security-remediation-20261222`. Each job's checkout log shows the runner first reset a stale workspace, then fetched `origin/rc19/security-remediation-20261222` and checked out `d6abf5d4f`. The Windows smoke job also printed `git rev-parse HEAD` as `d6abf5d4f9753c1b9e582afdef56e9532a404af5`.

| Run | Workflow | Runner | Job conclusion | Mandatory steps | Tests and gates | Database isolation | Duration |
|---|---|---|---|---|---|---|---|
| `51016924456` | CI (`ci.yml`) | `BABIN-MAC-01` (self-hosted, macOS, ARM64) | success | 13 of 13 success, none skipped | Unit: 880 of 880 files; 9223 of 9223 tests passed, 0 skipped. Coverage: statements 71.29%, branches 75.82%, functions 54.36%, lines 71.26%. Migrations 332 of 332 applied. Lifecycle 130 of 130 green. Every PGlite gate reports 0 violations, with the same counts as the local run | PGlite in-process per gate. No hosted database | 4 min 58 s (09:00:50 to 09:05:48 UTC) |
| `51019150832` | Windows PR smoke (`mac-pr-verification.yml`) | `BABIN-WIN-01` (self-hosted, Windows, X64) | success | 9 of 9 success, none skipped | Node-only tests: 28 of 28 pass, 0 fail, 0 skipped, 0 todo. PowerShell script syntax validated | None needed (dependency-free) | 1 min 11 s (09:12:12 to 09:13:23 UTC) |
| `51019159184` | Windows · PG17 concurrency verification (`windows-pg17-concurrency.yml`) | `BABIN-WIN-01` | success | 7 of 7 success, none skipped | 4 of 4 PASS: blocked concurrent over-pickup rejected; pickup waits for a correction and records the released quantity; stale Missing update rejected after final pickup; serial pickup and correction atomically update the assigned unit | Disposable PostgreSQL 17 cluster bound to `127.0.0.1:55487`, data directory in the runner temp folder. Prelude and 332 migrations applied. Stopped and data directory removed in the final step ("Cluster stopped") | 6 min 1 s (09:13:27 to 09:19:28 UTC) |

No mandatory check failed or was skipped in any of the three runs. The Windows runs and the CI run used different runners, so the local coverage figures (71.10, 75.57, 54.08, 71.05) differ slightly from CI's. Both pass; no coverage threshold is configured.

## Full gate run on `65a94dc3c`

Command: `npm run gates` (FULL, 18 steps, CI order verified). Started 06:04:34 and finished 07:35:20, local time (+05:45). Exit 0. Log: `F:\babin-rc19-logs\full-gates-65a94dc3c.log`. Marker: `F:\babin-rc19-logs\full-gates-65a94dc3c.txt`.

| # | Step | Result | Runner time |
|---|---|---|---|
| 1 | Typecheck | PASS | 420.7 s |
| 2 | Lint source | PASS | 203.0 s |
| 3 | Local API verification safety guards | PASS | 8.0 s |
| 4 | Unit tests and coverage, one pass (offline mock backend) | PASS: 880 of 880 files, 9223 of 9223 tests | 4145.7 s |
| 5 | Migrations build from scratch (`check:pglite`) | PASS | 51.4 s |
| 6 | Migration planner fail-closed and regression selftests | PASS | 7.0 s |
| 7 | Booking and invoice financial integrity | PASS | 29.8 s |
| 8 | Authenticated security and branch-Reset regressions (`check:security`) | PASS | 249.7 s |
| 9 | Lifecycle (`check:lifecycle`) | PASS | 52.9 s |
| 10 | Record sections, equipment lifecycle and membership RPC contracts | PASS | 33.3 s |
| 11 | Verified partial serial and quantity Return reservations | PASS | 33.9 s |
| 12 | `PROGRESS.md` carries Completion and Remaining | PASS | 3.5 s |
| 13 | Completion receipt integrity | PASS | 1.4 s |
| 14 | Page shell design invariants | PASS | 4.7 s |
| 15 | Staff UI contains no developer notes | PASS | 16.8 s |
| 16 | Contrast (WCAG AA, light and dark) | PASS | 3.2 s |
| 17 | No fixture imports in production code | PASS | 3.5 s |
| 18 | Production bundle (`vite build`) | PASS | 169.5 s |

**Coverage totals (all files, from the step 4 report):** statements 71.10%, branches 75.57%, functions 54.08%, lines 71.05%.

**Database gates in the same run (PGlite, not Supabase):**

| Gate | Result |
|---|---|
| Migration integrity | 332 files, 0 unapproved numeric collisions |
| Migrations applied | 332 of 332, 0 failed |
| View leak | 53 public views checked, 0 readable by anon |
| View write | 0 view write grants for anon or authenticated; 0 required `security_invoker` views missing the option |
| Function leak | 23 public functions executable by anon, 0 unauthorized |
| Trigger RPC | 131 public trigger functions checked, 0 executable by anon |
| Definer hygiene | 291 definer functions checked, 0 without a pinned `search_path` |
| Clash and RLS | 3 staff-only tables checked, 0 violations |
| Public catalogue privacy | 7 anonymous cases checked, 0 violations |
| NULL-safe role guards | 364 public functions checked, 0 NULL-unsafe role guards; 186 definer RPCs executable by authenticated, 0 without a caller check, 11 allow-listed |
| Lifecycle | 130 of 130 green, 0 known-red, 0 failed |

Receipts written by the gates in the worktree: `.pglite-result.json` and `.lifecycle-result.json`, both `sha` `65a94dc3c`, `success` true.

## Completion (counted by `npm run completion` on `65a94dc3c`)

- Backend: 119 / 119 (100%)
- Real data: 60 DB-only, 0 mixed, 0 seed, 14 none (of 74)
- DB enforcement: 9 / 9 (100%)
- Permissions: 90 / 90 (100%)
- Lifecycle: 130 / 130 (100%)
- Overall (structural mean of the five): about 96%

This counts structure only. Functional, hosted, integration and device acceptance are not verified by this counter.

## Targeted security negatives (121 of 121)

Harness: `scripts/rc19-security-negatives.mjs`, run on `65a94dc3c`, exit 0. Chain built: 332 applied, 0 skipped. Result: **121 of 121 cases passed**. Evidence: `F:\babin-rc19-logs\negatives-65a94dc3c.log` and `F:\babin-rc19-logs\rc19-negatives-65a94dc3c.json`.

The harness writes its JSON into the worktree root by default. The root copy was removed after the run and is not committed. Set `RC19_OUT` to write it elsewhere.

### Baseline: the defects

With migrations `0330` to `0333` skipped, the same harness fails 20 of 121 cases. Those failures are the defects the work order names:

- Coordinator reads full customer ID numbers from the `online_profiles` base table (R-OP-4).
- A client can update and physically delete its own profile (D-OP-1, D-OP-2).
- Accounts and a client can insert and update collectors (D-CC-1, D-CC-3).
- A staff account whose email matches a client resolves to that client (R-EM-1).
- Warehouse and Technician can link evidence to a booking in another branch (D-EV-1).
- A locked file and its reference can still be changed or soft-removed (D-EV-5, D-EV-6, D-EV-8, D-EV-9).
- Admin, Manager, Accounts and Coordinator can release a deposit (D-DEP-1).
- Accounts and Owner can approve their own expense (D-EXP-1, D-EXP-2).

Log: `F:\babin-rc19-logs\rc19-negatives-BASE.log` (101 pass, 20 fail).

### Mutation check

Every denied write runs inside `begin` and `rollback`. The target table is hashed before and after. A denied case passes only if the statement is refused or affects zero rows, and the table hash is unchanged.

## Gate history on this branch

1. **`7ede88753`, subset run:** `check:pglite` exit 0, `check:lifecycle` exit 0, typecheck exit 0, four touched unit-test files 106 of 106, negatives 121 of 121.
2. **`fda9bd549`, full `npm run gates`: FAILED, exit 1.** Step 4 failed after 6459 s and 14 later steps did not run. Cause: `src/lib/__tests__/stagingInventory20261121.test.ts`, test "reports every migration added after this snapshot as blocked drift". The test pins the local migration count at 328. The branch has 332, because RC-19 adds `0330` to `0333`, and the checker correctly lists those four as absent from the 21 November pinned inventory. The same run also logged one unhandled `[vitest-worker]: Timeout calling "onTaskUpdate"`, which the next run did not reproduce.
3. **`65a94dc3c`, full `npm run gates`: PASS, exit 0.** Fix: the expectation is updated to 332, and the four drift entries are added in checker order. No assertion is removed. The checker still returns `BLOCKED_SOURCE_DRIFT`, with `databaseConnected` false, `sqlExecuted` false and `approvalToApplyStaging` false. The second run's vitest output shows no errors and no timeouts.
4. **`d6abf5d4f`, CI and both Windows workflows: all `success`** (see "CI and Windows verification").

## Issues found and fixed during verification

These are real failures, recorded in full:

1. `0331` dropped and recreated `online_profiles_self`. The 2026 migration `20261124223115` alters that policy by name, and it sorts after `0331`, so the chain stopped at that file. Fix: the policy is kept, and `0331` revokes the write privileges instead. The privilege is the enforcement.
2. The harness created the second branch before its `created_by` user existed. Fix: seed order.
3. The harness gave both clients the same phone number, and `clients.phone` is unique. Fix: one phone each.
4. `check:pglite` reported that anon could execute the four new trigger functions, because PostgreSQL grants `EXECUTE` to `PUBLIC` by default. Fix: the 0278 pattern (`revoke execute ... from public, anon, authenticated`). A trigger fires without an `EXECUTE` check, so the triggers still work. The negatives confirm it.
5. Six `settleDeposit` unit tests acted as Accounts, which R-1220.5 now refuses. Fix: the fixture acts as Owner. The assertions are unchanged.
6. The staging inventory tripwire counted 328 migrations and failed on the full run (see gate history, item 2). Fix: the expectation is updated to 332, and the four drift entries are added.

## Defects found after verification (PR #692 comparison)

Found by `docs/release/PR-692-COMPARISON-20261222.md`. The RC-19 negatives and gates do not cover them, and none is fixed on this candidate. A fix changes the verified source, so each needs owner approval first.

1. **Deactivated staff whose email matches a client resolve to that client (high).** `auth_user_role()` (migration `0120`, lines 32 to 49) returns `Client` for an inactive user. `auth_client_id()` (`0330`) then passes its role gate at line 62, and its email branches (2 and 3) do not check the `users` row. The RC-19 negatives test only an active staff account. Proposed fix: require an active `users` row in branches 2 and 3, and add a negative case for a deactivated staff account with a matching email.
2. **A daily-closing sign-off can replay from the offline queue after the app reports that it failed (high).** `src/actions/finance/approveDailyClosing.ts` inserts without `queueOnFailure: false` (lines 142 and 168), and the app shows "the day is NOT signed off" (line 184). Proposed fix: pass `queueOnFailure: false`, and add a test that a network failure leaves no queued mutation. `recordPayment.ts` already does this after commit `a44935057`.
3. **The password minimum is 12 with no complexity (medium).** The 22 December owner answer (O-78) requires lower and upper case, digits and symbols. The candidate predates that answer.
4. **Fixed on PR #692 only (medium):** the case and custom reports overstate totals 100 times, the maintenance modal shows a false success when job creation fails, and the new-rental price hints are wrong.

## Not verified

- **Browser and Playwright acceptance for nine roles (RC-19.8).** Not executed. See `docs/acceptance/RC-19-BROWSER-SECURITY.md`.
- **Hosted staging.** Not run. No staging credentials are present, and the work order forbids remote migrations and staging users without separate authorization.
- **`client_collectors_v` role matrix.** Not in the negative set (see `RC-19-IDENTITY-PRIVACY.md`).
- **The 11 definer RPCs on the NULL-safe role-guard gate's allow-list**, which the gate exempts from its caller-check requirement. Not reviewed in this pass.
- **Owner decisions RC19-1 to RC19-8.** Recorded in `docs/OPEN_DECISIONS.md` §28 and indexed in PLAN §4.2. The stricter reading of RC19-3 is not applied on this branch.
- **PR #692.** It is a separate candidate. This record does not certify it. The comparison and its verification gaps are recorded separately (see `docs/release/PR-692-COMPARISON-20261222.md` once it is committed).

## Remaining blockers

1. Owner decisions RC19-1 to RC19-8.
2. Browser acceptance for nine roles (RC-19.8), which runs locally and is not yet executed.
3. Hosted staging acceptance. It needs separate authorization and credentials. The staging checker reports `BLOCKED_SOURCE_DRIFT` for this candidate against the pinned 21 November inventory, so staging apply stays blocked until a new inventory is pinned under explicit authorization.
4. The defects listed under "Defects found after verification". Items 1 and 2 need owner approval before a fix, because a fix changes the verified source and its CI.
5. Stale worktree `F:\babin-rc-verify` (partly deleted `node_modules`) is still registered. The user removes it by hand, after checking for junctions.
