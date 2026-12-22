# PR #692 compared with the verified RC-19 candidate (22 December 2026)

Evidence for the release coordinator. This is not a merge recommendation. PR #692 stays a draft and unmerged. The RC-19 verification (`docs/release/RC-19-VERIFICATION.md`) does not certify PR #692.

## Identifiers

| | Verified RC-19 candidate | PR #692 head |
|---|---|---|
| Ref | `rc19/security-remediation-20261222` | `origin/claude/trial-candidate-20261222` (PR #692, draft, base `rc19/security-remediation-20261222`) |
| Commit | `d6abf5d4f9753c1b9e582afdef56e9532a404af5` | `f662107a52be3178eb2743afa8fef8553b0c7093` |
| GitHub workflow runs | 3 on this commit, all success: CI `51016924456`, Windows PR smoke `51019150832`, Windows PG17 `51019159184` | 0 |
| Gate fingerprint (`verificationSourceHash`) | `3e350c4758bb3834050dea6eb3dccbce629a964d13555e035fa61acb56a47ab0` | `134d33921407989b74b39852b19b6c372c52eb028f8d4ce0161fc0adfd378c5e` (local gate run on the head, see section 7) |

## Bottom line

- PR #692 contains the verified RC-19 candidate in full. No candidate commit is missing from the head.
- The head is not ready for the trial on this evidence. Its password minimum contradicts the owner's latest answer, it reverses a client-visibility control that the candidate enforces, and it has unapplied migrations with a dangerous revert.
- The candidate has its own defects, found by this comparison and not covered by the RC-19 negatives or gates: a deactivated staff account can still resolve to a matching client (an incomplete fix in `0330`), and a daily-closing sign-off can replay from the offline queue after the app reports that it failed. Section 6 lists them.
- No GitHub workflow run exists for the head. The candidate's three runs do not cover it.

## 1. Missing commits

- Commits on the candidate and missing from the head: **0**. The candidate is an ancestor of the head.
- The head has 44 commits the candidate lacks: 33 non-merge and 11 merge. Every merge's second parent is an ancestor of the head, with one exception: `origin/claude/release-step3-20261221` (tip `0cde4147e`, docs only, 4 files) is not contained in the head (C-10).
- The candidate's documentation commit `06baea0fd` is not on the head. It is a documentation-only base commit, and the head should receive it through the coordinator's normal merge.
- RC-17 is not excluded by fact. `coordinator/rc17-integrated-20261222` (`e310b3541`) is on GitHub, with 39 commits beyond the head. The PR body says "RC-17 (not on GitHub)", and `RULINGS-2026-12-22-trial.md` line 17 says the same. Both premises are false (C-03). I confirmed the ref with `gh api`.
- Issue #687 is correctly excluded. The content of #678 and #679 is present through cherry-picks `7d9a3d50` and `e11cdc9d` (C-08).

## 2. Source differences (candidate to head)

- 146 files changed: 117 under `src`, 11 under `supabase`, 8 docs, 3 scripts, `package-lock.json`, `PLAN.md`, `PROGRESS.md` and 3 rulings files.
- The head fixes three defects the candidate has (SD-15). These are positive differences:
  - (a) The case and custom reports applied `rupees()` (multiply by 100) to values already in paisa, overstating report totals 100 times. The head removes the second conversion.
  - (b) The maintenance log modal showed a random `MJ-2026-NNNN` number as success when job creation failed. The head throws and shows an error.
  - (c) The new-rental price hints showed 1, 3 and 7-day prices computed as the daily rate times the days. The head removes them (commit `7e995c37e`).
- Handover custody is tightened and the one-tap receiver and driver signature is removed (SD-16). Payment-link and rider tokens are read from the URL fragment or the request body only (SD-17).
- Negative differences:
  - `src/lib/queries/__tests__/roleTasks.unmeasured.test.ts` was weakened (SD-05). Five assertions that an unsourced value is `null` were replaced with positive expectations, and a "deterministic sum" allowance was added. The test title no longer matches its assertions.
  - A `master dispatch` row was removed from an `it.each` table in `src/modules/today/__tests__/dashboardLayout.test.tsx` in commit `dcf1fc677` (SD-06). The control still renders at `Today.tsx` line 760. The removal is not recorded.
- Dependencies: six version bumps and no new packages. Two of the bumps reach runtime code (SD-18). `esbuild` 0.25.12 has a pending install script under npm's allow-scripts policy on both the candidate and the head, so that is not a difference.

## 3. Migration differences

| Migration | Change on the head | Applied anywhere? | Finding |
|---|---|---|---|
| `0319_client_message_events_hardening.sql` | Modified. Clients now read their own reminder and charge rows with amounts, under O-69 (21 December). The candidate hides them under R-1219.12. | Ledger: "written; not applied (N-5)". Content changed after the last staging read. | M-01 (critical as a control reversal), M-06 (medium) |
| `0334_purchase_request_owner_threshold.sql` | Added. Purchase requests of Rs 50,000 or more are Owner-only. The view `purchase_requests_v` shows `owner_decision_required` to floor roles. | Not applied (N-5) | M-02 (high), SD-03 (high), S-05 (medium) |
| `0335_calendar_feed_and_anon_payment_intent_revokes.sql` | Added. Revokes execute on `get_calendar_feed` from `anon`, `authenticated` and `public`. | Not applied | S-08 (low, positive) |
| `supabase/rollbacks/0335_revert.sql` | Re-grants `anon` insert, update, delete and truncate on `payment_intents` (line 5). | Never run (M-07) | M-03, S-04 (high, latent) |
| `0336_staff_profiles.sql` | Added. Staff profile table, read-only view and a revoke on the trigger function. No transaction wrapper; the create is not idempotent. | Not applied | M-05 (medium), C-09 (medium) |
| `0330` to `0333` | Byte-identical to the candidate. | | M-14 (info) |
| `0328_backend_security_hardening.sql` | Added on the head's branch, then deleted by the consolidation merge `5f1364ed7`. Part of its substance is in `0335`; the RULING comment was not moved. | | C-06 (medium) |

- Rollbacks exist for `0319`, `0334`, `0335` and `0336`. The `0335` and `0336` reverts were written but never run (M-07).
- Numbering: the head's ledger says the next free number is 0337. PR #687 holds a different `0329`, which is not in the head (M-12, low).

## 4. Security differences

Ranked by severity. Owner decisions are marked.

| # | Item | Candidate | Head | Severity | Action |
|---|---|---|---|---|---|
| 1 | Password minimum and complexity (`supabase/config.toml`) | 12, no complexity (`password_requirements = ""`) | 8, no complexity. O-78 (22 December) says 12 with lower and upper case, digits and symbols. The head matches neither the 22 December answer nor the candidate. | **critical** (S-01, SD-01) | **Owner decision.** Set the config, docs and backend security test together. |
| 2 | Client visibility of reminder and charge amounts | Hidden (R-1219.12) | Visible (O-69, 21 December) | **critical** as a control reversal (M-01, S-02) | **Owner decision.** Confirm O-69 supersedes R-1219.12, and add negatives for what a client may now read. |
| 3 | Deactivated staff whose email matches a client | Resolves to that client through `auth_client_id()` | Same | **high** (S-03, verifier-confirmed) | Fix in the candidate and the head: require an active `users` row in branches 2 and 3 of `auth_client_id()`, and add a negative case. See section 6. |
| 4 | Purchase threshold enforcement | Not present | Database only, in unapplied `0334`. `approvePurchaseRequest.ts` has no amount check (about line 193). | **high** (SD-03) | Add a fail-closed amount check in the TypeScript path. Do not claim the threshold is enforced until `0334` is applied after a backup. |
| 5 | `owner_decision_required` visible to floor roles | n/a | Visible to Warehouse, Technician and Driver through `purchase_requests_v` | **high** (M-02) | Mask it with `auth_can_view_money()`, or omit it for floor roles. **Owner decision:** whether the flag counts as money under Law 6. |
| 6 | Un-approval of an approved request of Rs 50,000 or more | n/a | Not blocked. A move out of Approved, Ordered or Received is not checked (`0334` lines 94 to 105). | **medium** (S-05) | **Owner decision:** guard it in a new migration, or correct the comment at line 157 that says it is enforced. |
| 7 | `0335` revert re-grants anon DML on `payment_intents` | n/a | Present, never run (M-03, S-04) | **high**, latent | Remove the anon grants from the revert, then run it on PGlite and compare the catalogue. |
| 8 | `staff_profile_v` shows email and mobile to same-branch Managers | n/a | Visible (`staff_directory_v` masks them) | low (S-07, M-11) | Mask it the same way. |
| 9 | `get_calendar_feed` executable by `authenticated` | Yes | Removed by `0335` | low (S-08, positive) | Keep `0335`. |

Positive differences on the head: `0335` removes the calendar-feed exposure (S-08), payment-link and rider tokens come only from the fragment or body (SD-17), and handover custody is tightened (SD-16).

## 5. Verification gaps

- **No GitHub run exists for the head** (`f662107a5`) or its branch. The candidate's three runs cover only `d6abf5d4f` (C-04). The owner's CI approval for `d6abf5d4f` does not extend to the head.
- **The head's gate record is self-reported.** `PROGRESS.md` says the gates ran on `8e2f76ca5` plus the astra change. The tree changes between that commit and the head are limited to `PROGRESS.md` and `scripts/check-astra-phase0.mjs` (C-05). Section 7 gives a local run on the head.
- **Commits say they are untested:** `49271a450` ("tests not yet run"), `db46df5eb` ("tests not yet run"), and `6189530d1` ("draft; not applied"). Each is cited with its commit (C-05).
- **Tests outside the gate runner:** `scripts/test-staff-profiles.mjs` and the negative harness run in the head's notes, but neither is in `scripts/run-gates.mjs` or `package.json` (C-09).
- **Revert scripts for `0335` and `0336` were never run** (M-07). The `0334` revert was run on PGlite (PROGRESS line 66).
- **`0319` applied state was not checked after its content changed** (M-06). The owner should run a read-only `schema_migrations` check on staging and live before any merge, and record the date and result.
- **Test integrity:** `roleTasks.unmeasured` was weakened and a dashboard row was removed (SD-05, SD-06). Section 2 has details.
- **RC-19 negatives do not cover:** the client amount rule in either direction, the password policy, the daily-closing queue, the purchase threshold, the `0334` view, or the deactivated-staff email path.

## 6. Defects in the verified candidate (`d6abf5d4f`) found by this comparison

RC-19 automated verification covers the scope it was given. These items are outside that scope, and no RC-19 test covers them:

1. **Deactivated staff resolve to a matching client (S-03, high).** `auth_user_role()` (migration `0120`, lines 32 to 49) returns `Client` for any user whose row is deactivated or inactive: "Deactivation resolves to Client immediately". `auth_client_id()` (`0330`, lines 28 to 65) then passes its role gate at line 62. Branches 2 and 3 join `users` by email with no active check, so a deactivated staff account whose email matches a client's resolves to that client. The RC-19 negatives test only an active staff account (R-EM-1). *Proposed fix:* require `u.is_active` and `u.deactivated_at is null` in branches 2 and 3, and add a negative case for a deactivated staff account with a matching email. This changes the verified source, so it needs owner approval before implementation (see the closing question).
2. **Daily-closing sign-off can replay from the offline queue (C-01, high).** `src/actions/finance/approveDailyClosing.ts` calls `idempotentInsert` (line 142) with `{ returningColumns: 'id, approved_at' }` (line 168) and no `queueOnFailure: false`. `dataAccess.ts` line 208 then queues the mutation when the network fails. The app shows "the day is NOT signed off" (line 184), but the queued insert replays when the connection returns. `recordPayment.ts` already passes `queueOnFailure: false` after commit `a44935057`. *Proposed fix:* pass `queueOnFailure: false` on the closing insert, and add a test that a network failure leaves no queued mutation. Owner approval needed, as above.
3. **Password minimum (SD-08, medium).** The candidate has 12 with no complexity. The 22 December answer (O-78) requires complexity as well, and the candidate predates that answer.
4. **Report and maintenance defects (SD-15, the three items in section 2).** These are money-report and false-success defects in the candidate. The head fixes them.

## 7. Local gates on the head (`f662107a5`)

These run in worktree `C:\Users\use\babin-work\pr692-verify`, with the same gate runner and receipts as the candidate. Logs are in `F:\babin-pr692-logs` (`full-gates.log`, `rc19-negatives.log`, `marker.txt`).

| Check | Result |
|---|---|
| `npm ci` (`--prefer-offline`) | exit 0 |
| `npm run gates` (18 steps) | **18 of 18 PASS**, exit 0. Fingerprint `134d3392…` before and after the run |
| Unit tests | 883 of 883 files; 9253 of 9253 tests passed |
| Coverage, all files | statements 71.24, branches 75.70, functions 54.38, lines 71.20 |
| `check:pglite` | 335 of 335 migrations applied (the candidate has 332). View leak: 54 views, 0 readable by anon. Function leak: 23, 0 unauthorized. Trigger RPC: 133, 0 executable by anon. Definer hygiene: 292, 0 without a pinned search path. Clash and RLS: 3, 0 violations. Catalogue privacy: 7, 0 violations. NULL-safe role guards: 367 functions, 0 unsafe; 186 definer RPCs executable by authenticated, 0 without a caller check, 11 allow-listed |
| `check:lifecycle` | 133 of 133 green, 0 known-red, 0 failed (the candidate has 130) |
| RC-19 security negatives | 335 applied; **121 of 121 cases pass**. The head keeps every RC-19 control the negatives test. The negatives do not test the defects in section 4, so this does not show the head is safe |

These are local results, not CI. The head has no CI run.

## 8. Transfer to the release coordinator

The release coordinator is not named in the repository. This document and a summary comment on PR #692 are the transfer. The owner's routing decides who acts on each item.

1. **RC-17 inclusion.** Decide on the merits and after a content comparison of the 39 commits on `coordinator/rc17-integrated-20261222`. Correct the PR body and `RULINGS-2026-12-22-trial.md` line 17 (C-03).
2. **Regressions on the head:** the password minimum (owner decision), the O-69 amount reversal (owner decision), the `0335` revert anon grants, the `0334` view exposure and the un-approval gap (section 4).
3. **Candidate defects (section 6):** the deactivated-staff path and the daily-closing queue, in both the candidate and the head.
4. **CI on the exact final head** before any merge decision (C-04). This is a write action on GitHub and needs owner authorization.
5. **Do not merge** without the owner's word, as the PR body says.

## 9. Evidence

- Workflow `wf_f0a45503-bbb`: four read-only readers (commits and verification gaps; source and tests; migrations; security), each followed by an adversarial verifier. Eight agents. Findings: 70 (commits 17, source 21, migrations 19, security 13). Verifiers confirmed 69. SD-04 (cockpit money figures from different sources) was not confirmed and is excluded.
- Full output: `F:\babin-rc19-logs\pr692-comparison-workflow-wf_f0a45503.json`.
- Orchestrator checks (read-only git and gh, reproduced by hand): the password lines in `supabase/config.toml` (12 on the candidate, 8 on the head); the RC-17 ref on GitHub; the `approveDailyClosing.ts` insert (lines 142, 168, 184); the `0335` revert (line 5); `auth_user_role()` in `0120` (lines 32 to 49); the role gate in `0330` (line 62).
