# PR 669 full gate results

Status: **INCOMPLETE. The full gate suite has not been run on the final candidate.**

## 1. What ran, and on which commit

Each result is labelled V (verified in this session on the candidate or the named commit), P
(prior evidence from the named commit, earlier session), or N (not run).

| Check | Commit or tree | Result | Evidence |
| --- | --- | --- | --- |
| Bundle test `batch2StagingBundle.test.ts` | `00fa8b7c4` (with the 0293 and 0297 sync) | 11 of 11 pass | V |
| Focused pilot tests: `settingsStore`, `core.test`, `BookingDetail.layout`, `RentalIntelligencePilotControl` | `00fa8b7c4` | 168 of 168 pass (4 files) | V |
| Focused P0 tests: `QuickCreateDialog.client` (8), `roleTasks.sections` (10), `RoleTaskCockpit.sections` (4), `OperationsShell.confirmAdvance` (9), `BookingDetail.quickActionsPayment` (9) | `45ef6dd5d` | 40 of 40 pass | V |
| `BookingOperationsMenu.test.tsx` | `45ef6dd5d` | 9 fail, 9 pass (18) | V — see §2 |
| `BookingOperationsMenu.test.tsx` | `e6b0520a2` (merge, before pilot) | 2 fail, 16 pass | V |
| `BookingOperationsMenu.test.tsx` | `00fa8b7c4` (pilot) | 9 fail, 9 pass | V |
| `BookingOperationsMenu.test.tsx` | `d85abc3c2` (release branch, untouched) | 2 fail, 16 pass | V |
| Full `npm run gates` (18 gates) | candidate | **not run** | N |
| `npm run typecheck`, `npm run lint` | candidate | **not run in this session** | N |
| `check:pglite` (migration replay), `check:lifecycle` | candidate | **not run** | N |
| PostgreSQL 17 replay | candidate | **not run** | N |
| `vite build` | candidate | **not run** | N |
| Browser tests | candidate | **not run** | N |

Earlier evidence, not from this candidate. Recorded at `e6b0520a2` in an earlier session
(PROGRESS.md): `check:pglite` 325 of 325 and `check:lifecycle` 127 of 127. The full gate suite is not
recorded as green at that commit. The pilot port and the P0 port change SQL and tests, so that
evidence is stale for the final candidate.

## 2. BookingOperationsMenu: classification

The brief lists these nine failures as a known baseline on the untouched release branch.
Reproduction on the release branch gives **two** failures, not nine. Both are 5- to 7-second
timeouts:

- `opens the selected booking operation in-place`
- `opens next actionable stage in one click via quick action button without opening menu`

The candidate reproduces those two timeouts and seven more failures, all with assertion errors
in a few milliseconds:

- `suppresses quick action button for anonymous (not signed in) users`
- `shows quick action button for Technician when stage is Packed per Ruling D3 (T2-05)`
- `shows quick action button for Warehouse role on permitted stages`
- `renders responsive mobile drawer on phone viewport vs desktop menu`
- `disables Handover for Coordinator role who lacks client-facing handover grant (P0-B, D3)`
- `permits Handover for Technician role per Ruling D3 (T2-05)`
- `keeps all four choices visible but unavailable before a new booking is saved`

Findings so far:

1. The first failure is a timeout in both trees. The run logs show an `act()` overlap warning.
   A pending async `act()` from the timed-out test is the likely cause of the seven fast
   failures that follow it. This is a cascade, not seven separate defects.
2. The regression first appears at the pilot commit (`00fa8b7c4`). Before it, at the merge
   (`e6b0520a2`), the file gives the same two timeouts as the release branch. The
   consolidation's merge with `main` does not cause it.
3. The release branch already contains the pilot code and still gives two timeouts. Comparing
   the source that the failing file reaches, between the release branch and `00fa8b7c4`, shows only
   comment-level differences in `rbac.ts` and `settingsStore.ts`. That is a narrower claim than
   "the source is identical": 36 files differ between `d85abc3c2` and `00fa8b7c4`, 11 of them
   tests. The vitest configuration and `node_modules` are the same. **The difference that turns two
   timeouts into nine failures is not yet isolated.** This is an open question, not a finding.
   The brief's nine-failure baseline is not what this run reproduces on the release branch.
4. Root cause of the two timeouts (the operations dialog does not open within 5 seconds) is not
   isolated.

Classification: **release blocker, unresolved.** The brief says a failure of this kind is not
dismissed as a harmless baseline. It stays a blocker until the timeouts are fixed and the
cascade is gone.

## 3. Install state during this session

The shared `node_modules` in the main checkout lost `vitest` and `typescript` in the early hours
of 22 December. Another session's work is the likely cause. The consolidation worktree was
switched off that shared folder onto its own install. That install did not finish in this
session. The machine was also saturated by other sessions' gates and test runs. No full gate
was run. Nothing was stopped.

## 4. Known failures in this run

- `BookingOperationsMenu.test.tsx`: 9 failures on the candidate (§2). Blocker.
- Install incomplete in the consolidation worktree: typecheck, lint, replay and build could not
  be run until the install completes.

## 5. Node-only checks on the candidate (22 Dec 2026)

Run on the candidate after the pilot, P0, Phase A and security commits. These need only Node, not the
installed packages. Each line is verified in this session on the candidate.

| Check | Command | Result |
| --- | --- | --- |
| Progress log lint | `node scripts/lint-progress.mjs` | exit 0 (newest entry carries Completion and Remaining) |
| Migration planner self-test and safety tests | `node scripts/plan-migrations.mjs --selftest`, `node --test scripts/plan-migrations-safety.test.mjs` | exit 0; safety tests 6 of 6 pass |
| Fixtures check | `node scripts/check-no-fixtures.mjs` | PASS: 1027 production files, 0 fixture imports |
| Page shell lint | `node scripts/check-page-shell-lint.mjs` | exit 0: 1056 files checked |
| Contrast check | `node scripts/check-contrast.cjs` | PASS |
| Completion counter | `node scripts/completion.mjs` | Backend 119 / 119 (100%); Real data DB-only 60, mixed 0, seed 0, none 14, of 74; Permissions 90 / 90 (100%); DB enforcement not measured; Lifecycle not measured; Overall not measured. Exit 1: the receipts for `check:pglite`, the coverage suite and the lifecycle are historical or invalid for this source. |

Not run: the node checks that need installed packages (typecheck, lint, the vitest suites, `check:pglite`,
`check:lifecycle`, the build, the browser tests).
