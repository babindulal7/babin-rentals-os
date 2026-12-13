# CODESPACE Backend & Database Hardening — 12 December 2026

## Scope

Autonomous backend/database hardening on `overnight/codespace-backend-hardening-20261212`.
No live Supabase, Booqable, Cloudflare, paid service, credential, customer data or production write was used.

## Repository identity

- Starting implementation commit: `bcc9b80`
- Migration-integrity implementation commit: `4dfdf27`
- Ending verified code commit: `173618282be67603c560a20b579220193ba8c1eb`
- Exact-head CI commit: `7fcf147e93d14cec4b37b59428c892541b6ba386` (workflow run 48891990359, success)
- Branch: `overnight/codespace-backend-hardening-20261212`
- Working surface: local disposable PGlite, synthetic datasets and repository mocks

## PR and overlap review

Reviewed open PRs #594 through #599 and excluded frontend/Desktop overlap.

| Finding | Status |
|---|---|
| #594 and #597 both proposed migration 0274, using different slugs | Confirmed migration collision. #599 moves #594's morning-digest candidate to 0284 and preserves #597's production 0274–0277 blobs. |
| #598 and #599 overlap release/security review content | No duplicate implementation added; #599 is the migration-collision reconciliation candidate. |
| #594–#599 security tests overlap | Independent verification only; no SEC-01 through SEC-07 implementation was duplicated. |
| Legacy 0188 duplicate pair | Preserved as the documented exception: 0188 smart reservation holds and 0188 staff renting gear. |

## CS-01 / CS-02 — Architecture and migration integrity

Added `scripts/migration-integrity.mjs` and `scripts/migration-integrity.test.mjs`.

The PGlite gate now fails before database initialization when:

- any new numeric migration prefix has more than one SQL file;
- the migration ledger is missing.

The documented 0188 duplicate pair is the only repository allowlisted duplicate, and the gate checks the exact two filenames so a third migration using 0188 fails.

No migration, migration number or ledger claim was changed during this audit.

## CS-03 / CS-04 — Transaction and race verification

Verified existing PGlite and Vitest coverage:

- lifecycle 102/102
- partial return 58/58
- server contracts 68/68
- last-unit race invariants pass
- offline queue focused suites 30/30

No additional transaction repair was required after these tests; no confirmed atomicity defect was found in the audited main-branch surfaces.

## CS-05 / CS-06 — RLS and function security

PGlite security checks passed:

- 49 public views checked, 0 readable by anon
- 22 public RPC executables checked, 0 unauthorized anon executables
- 254 SECURITY DEFINER functions checked, 0 unpinned search paths
- 3 staff-only tables checked, 0 RLS/ACL violations
- 7 public-catalogue privacy cases, 0 violations
- 18 Phase 0 SQL regressions passed
- operations grants and cancellation branch boundaries passed

Hosted JWT, PostgREST and Supabase Storage acceptance remain unverified and require an authorized staging environment.

## CS-07 / CS-08 — Financial and inventory integrity

Existing server-contract, partial-return, lifecycle and last-unit race verification passed. No confirmed main-branch database defect was found in these surfaces.

The synthetic PGlite scale smoke passed 1,000 clients, 5,000 equipment, 10,000 bookings, 20,000 payments and 50,000 movements. Count queries and a 100-row indexed join completed in 37.4 ms in the disposable process.

## CS-09 — API reliability

No confirmed API adapter defect was changed in this pass. Existing backup, offline queue, planner and migration safety suites are used as independent backend contracts.

## CS-10 — Performance

The synthetic smoke used indexed booking-client, payment-booking and movement-equipment joins. No expensive repository query or missing index could be confirmed from the synthetic check. A production-shaped EXPLAIN and staged dataset remain release acceptance work.

## CS-11 — Supabase advisory remediation

No live advisory count is claimed. Existing PGlite advisory-equivalent gates pass. Hosted Supabase advisor evidence is unavailable and must be collected by an authorized operator.

## CS-12 — Offline synchronization

Focused offline queue suites passed 30/30. This covers ownership, stranded replay, conflict, duplicate and phase-0 behavior.

## CS-13 — Backup and restore

Existing backup and restore suites passed:

- backup environment and credential suppression: 3/3
- dump validator: 8/8
- restore sandbox drill: 5/5

No additional backup implementation was required.

## CS-14 — Booqable migration validation

Migration planner classifier and safety suites passed 12 classifier checks and 5 safety tests. It refuses unknown renames and quarantined seed hazards. No real Booqable source or live project was used.

## CS-15 — Large dataset testing

The 1,000/5,000/10,000/20,000/50,000 synthetic PGlite smoke passed.

## CS-16 — Regression coverage

Added 4 migration-integrity tests, including rejection of any additional migration using the legacy 0188 prefix. No trivial count-only assertions or live fixtures were used.

## CS-17 — Full verification

Passed under Node 24.24.0:

- typecheck
- lint
- Migration integrity 4/4
- PGlite 275/275
- lifecycle 102/102
- security gates
- operations grants
- server contracts 68/68
- partial return 58/58
- migration planner safety 5/5
- race invariants
- offline queue 30/30
- backup/restore 16/16
- build
- shell lint 1016 files
- UI copy
- contrast 97/97
- unit suite 804/804 files, 8330/8330 tests
- coverage 804/804 files, 8330/8330 tests
- Follow-up strict-allowlist verification: migration integrity 4/4, PGlite 275/275, lifecycle 102/102, typecheck, lint and `git diff --check` passed.
- Exact-head CI on `7fcf147` passed all configured gates, including the full offline-mock Vitest suite and coverage, after the exact-pair allowlist edit. The dedicated migration-integrity unit tests (4/4) were run locally.

Node 26.13.0 is not a repository-supported CI runtime and produced false jsdom/window failures. Re-running under pinned Node 24 passed completely.

## Bugs fixed

- Repository migration rebuild now gates duplicate numeric migration prefixes instead of allowing collision drift.
- Repository migration rebuild now fails clearly when the migration ledger disappears.
- 0188 remains explicitly allowed rather than falsely classified.

## Remaining blockers

- Hosted Supabase JWT/PostgREST/Storage acceptance remains outstanding.
- Staging and live migration application remain BABIN/N-5 actions.
- PR #594/#597/#599 migration integration remains a Babin merge/reconciliation decision.
- PR #570 owner decisions remain open.
- PR #411 merge conflicts and legacy Cloudflare failure remain outside this backend-only branch.
- Full production advisory counts remain unclaimed until an authorized live/staging source is inspected.

## Recommended integration order

1. Integrate PR #599 migration reconciliation first, or the corresponding reviewed 0274/0284 renumbering.
2. Merge #597 only after its Babin review and exact-head CI.
3. Merge #594 only after security and migration collision review.
4. Merge this migration-integrity branch.
5. Re-run PGlite, lifecycle and exact-head CI after the combined migration chain exists.

## Owner decisions genuinely required

- No new backend business policy was invented.
- Live/staging migration apply approval remains an Owner/Babin action.
- Any hosted Supabase advisory remediation requires authorized staging evidence.
