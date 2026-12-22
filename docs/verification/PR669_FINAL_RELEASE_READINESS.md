# PR 669 final release readiness

Date: 22 December 2026. Target: internal parallel trial, 31 December 2026.

## Release decision

**NOT READY — BLOCKERS REMAIN.**

The candidate is not ready for owner review as a release candidate. Merge authorization is not
granted and is not requested. Production status stays HOLD.

## A. Repository

- Candidate branch: `consolidation-669-20261220` (local worktree `babin-rentals-os-669`).
- Candidate head: the newest commit on `consolidation-669-20261220`. Commits above the PR 669
  remote (`376d3632b`): merge `e6b0520a2`, bundle `24174f6d8`, pilot `00fa8b7c4`, P0 `45ef6dd5d`,
  verification records `92c579505`, Phase A `6f235b392` (unverified), security `710cff19d`
  (unverified).
- PR 669 on GitHub: open, head `376d3632b`. **Not pushed.** The brief allows a push only after
  the applicable gates pass.
- PR 677: closed, branch preserved on origin at `4bb9c02`.
- Main checkout: another session's branch, untouched.

## B. Migration safety

- Collisions resolved: `0188` kept (applied); `0319` canonical; `0320` and `0321` removed
  (unapplied); `0325` kept for collateral; the security patch moves to `0328`.
- Applied on staging and production: `0305` and `0322`. Their bodies are not verified equal to
  the candidate copies.
- **Blocker:** production lacks `0291`, which staging has. Owner must confirm the production
  state.
- Replay results on the final candidate: not run (see `PR669_FULL_GATE_RESULTS.md`).
- Outstanding database risks: as in `PR669_MIGRATION_RECONCILIATION.md` §6.

## C. Verification

| Area | Result |
| --- | --- |
| Bundle test | 11 of 11 pass |
| Focused pilot tests | 168 of 168 pass |
| Focused P0 tests | 40 of 40 pass; `BookingOperationsMenu` 9 fail |
| `BookingOperationsMenu` | release baseline 2 timeouts; candidate 9 failures; **blocker** |
| Phase A tests | not run |
| Security patch tests | not applied, not run |
| Typecheck and lint | not run |
| `check:pglite`, `check:lifecycle`, PG 17 replay | not run |
| Build | not run |
| Browser | not run |
| Button audit | not run |

Totals for the full unit suite: not produced.

## D. Product

- Working screens: not measured on the candidate.
- Broken buttons: not measured.
- Unfinished features: staff profiles (not in the candidate, waits for a decision and a number
  after `0328`); OS-BUG-04 full metric review; `collateral_documents_v.return_notes` and
  `evidence_files.file_size_bytes` checks.
- Outstanding P0 and P1 defects:
  - P0: `BookingOperationsMenu` failures (§C).
  - P0: production `0291` drift (§B).
  - P1: Phase A patch unverified.
  - P1: security patch unapplied; its `verify_jwt` configuration needs review before any deploy.

## E. Release blockers, in order

1. `BookingOperationsMenu.test.tsx`: two timeouts on the release baseline and nine failures on the
   candidate. The root cause of the timeouts and the source of the difference are not isolated.
2. Full gate suite not run on the final candidate. Typecheck, lint, migration replay, lifecycle,
   PostgreSQL 17 replay, build and the unit suite all need a run.
3. Phase A UI patch not yet verified.
4. Security patch committed (`710cff19d`) and renumbered to 0328; not yet tested. Its post-conditions
   and its privileges were corrected after the pre-push audit; the replay has not run.
5. OS-BUG-04 (dashboard metrics) is not on this candidate. Its commit `e49302633` is on the P0 branch
   and is not ported.
6. Production `0291` drift.
7. Applied-body equality for `0305` and `0322` not verified.
8. Browser acceptance and the button audit not done.
9. OS-BUG-04 metric review and two invalid-column checks not done.

## F. Approvals needed from the owner

- Merge authorization for PR 669. Not granted; not requested now.
- The `0291` production state, from the owner or the production database operator.
- Review of the security patch's `supabase/config.toml` (`verify_jwt`) and edge-function changes
  before any deploy. Deploy is outside this task.
- Staging rehearsal and then live approval for any unapplied migration, including `0328` (N-5).
- Whether the other session's untracked `0326_law6_floor_cost_and_id_write_guards.sql` is part
  of this release. It is not in the candidate.
- Shared `node_modules` in the main checkout lost `vitest` and `typescript`. Its owner should
  restore it. The consolidation worktree no longer depends on it.

## G. Evidence labelling

Every result in these files is labelled verified in this session, prior evidence from a named
commit, not tested, or known failure. No item is presented as passing without one of those labels.
