# RC-19.7 Verification

Branch `rc19/security-remediation-20261222`. Base `origin/integrate/release-rc-20261221` at `1306fcad89086c314c5de4b44617491fe78f45d7`.

## Result

- **Full repository gates (`npm run gates`) pass on `65a94dc3ca9912cf0afc7e5b181e3575fe028051`:** 18 of 18 steps, exit 0.
- **Security negatives pass on the same SHA:** 121 of 121 cases.
- **Not executed:** browser and staging acceptance (RC-19.8), and CI on this SHA. See "Not verified" below.

A passing gate does not close a security finding on its own. The findings here are closed by the negative cases, which fail on the base chain and pass on the fixed chain.

## Commits

| Item | Value |
|---|---|
| Final tested SHA (full gates and negatives) | `65a94dc3ca9912cf0afc7e5b181e3575fe028051` |
| Working tree after the full run | clean (`git status --short` empty) |
| RC-19 implementation (migrations 0331 to 0333, app gate, negatives harness, docs) | `110271a9f184c6fd1907b2d19b820cbc8a9124d9` |
| Settlement unit fixtures act as Owner (R-1220.5) | `7ede88753` |
| Verification record and browser-acceptance status (docs only) | `fda9bd54d` |
| Staging inventory tripwire expectation (test only) | `65a94dc3c` |
| Commits after `65a94dc3c` | documentation only: this file, `PROGRESS.md`, `PLAN.md`, `docs/OPEN_DECISIONS.md`. `lint:progress` re-run on the final tip |
| CI on this SHA | none. Not dispatched; needs the owner's go-ahead |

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

**Coverage totals (all files, from the step 4 report):** statements 71.10%, branches 75.57%, functions 54.08%, lines 71.05%. No coverage threshold is set in `vitest.config.ts` or `scripts/run-tests.mjs`, so step 4 passes or fails on test results alone.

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

The harness writes its JSON into the worktree root by default. The root copy was removed after the run and is not committed.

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

## Issues found and fixed during verification

These are real failures, recorded in full:

1. `0331` dropped and recreated `online_profiles_self`. The 2026 migration `20261124223115` alters that policy by name, and it sorts after `0331`, so the chain stopped at that file. Fix: the policy is kept, and `0331` revokes the write privileges instead. The privilege is the enforcement.
2. The harness created the second branch before its `created_by` user existed. Fix: seed order.
3. The harness gave both clients the same phone number, and `clients.phone` is unique. Fix: one phone each.
4. `check:pglite` reported that anon could execute the four new trigger functions, because PostgreSQL grants `EXECUTE` to `PUBLIC` by default. Fix: the 0278 pattern (`revoke execute ... from public, anon, authenticated`). A trigger fires without an `EXECUTE` check, so the triggers still work. The negatives confirm it.
5. Six `settleDeposit` unit tests acted as Accounts, which R-1220.5 now refuses. Fix: the fixture acts as Owner. The assertions are unchanged.
6. The staging inventory tripwire counted 328 migrations and failed on the full run (see gate history, item 2). Fix: the expectation is updated to 332, and the four drift entries are added.

## Not verified

- **Browser and Playwright acceptance for nine roles (RC-19.8).** Not executed. See `docs/acceptance/RC-19-BROWSER-SECURITY.md`.
- **Hosted staging.** Not run. No staging credentials are present, and the work order forbids remote migrations and staging users without separate authorization.
- **CI on `65a94dc3c`.** None exists. Not dispatched; it needs the owner's go-ahead.
- **`client_collectors_v` role matrix.** Not in the negative set (see `RC-19-IDENTITY-PRIVACY.md`).
- **The 11 definer RPCs on the NULL-safe role-guard gate's allow-list**, which the gate exempts from its caller-check requirement. Not reviewed in this pass.
- **Owner decisions RC19-1 to RC19-8.** Recorded in `docs/OPEN_DECISIONS.md` §28 and indexed in PLAN §4.2. The stricter reading of RC19-3 is not applied on this branch.

## Remaining blockers

1. Owner decisions RC19-1 to RC19-8.
2. CI dispatch on the tested SHA, which needs the owner's go-ahead.
3. Browser and staging acceptance (RC-19.8). Needs authorization and credentials.
4. The staging checker reports `BLOCKED_SOURCE_DRIFT` for this candidate against the pinned 21 November inventory. Staging apply stays blocked until a new inventory is pinned under explicit authorization.
5. Stale worktree `F:\babin-rc-verify` (partly deleted `node_modules`) is still registered. The user removes it by hand.
