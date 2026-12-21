# DUET-10 — Test evidence

Agent A, 21 Dec 2026. Candidate `claude/duet-a-release-20261221`. Each line names where it ran. Nothing below is copied from another agent.

## Local gates (`npm run gates`, cloud workspace, Node 22.23, PGlite)

Final run on the candidate after the F-11 fix: **PASS, 18 of 18, exit 0.**

| Step | Result |
|---|---|
| Typecheck | PASS |
| ESLint (`lint`) | PASS |
| Local API verification guards | PASS |
| Unit tests and coverage | PASS — 873 files, 9,173 tests |
| Migrations from scratch (`check:pglite`) | PASS — all files; anon, definer and catalogue gates 0 violations |
| Migration planner self-tests | PASS |
| Booking and invoice financial integrity | PASS — 12 named checks (discounts, VAT, ceilings, cancellation keeps records) |
| Security (`check:security`) | PASS — null-role gate 360 functions, 0 unsafe; 187 authenticated-executable definer RPCs, 0 without a caller check; cancellation boundary 34/34; phase 3 13/13; reset branch 14/14 |
| Lifecycle | PASS — 132/132 (L155 cancellation fee, L156 floor tiered lines new) |
| Server contracts | PASS |
| Partial-return reservations | PASS |
| PROGRESS completion blocks, receipt integrity | PASS |
| Page shell, UI copy, WCAG contrast, fixture restrictions | PASS |
| Production build | PASS |

Also run: `scripts/verify-migration-reverts.mjs` on the six REVERT blocks — 6 PASS (0319 failed before the view fix). After D-5 (21 Dec) it runs the rollbacks files instead: 6 of 6 PASS, each with 0 catalogue differences between before-the-migration and after-the-revert.

## CI (owner's self-hosted macOS runner, "Standard CI", manual dispatch)

- `46b9f658` (candidate after 0329): run 50691035667 — **success**.
- `3b45543d` (docs and F-09): run 50693329320 — **success**.
- Final head after F-11: dispatched once; result in `00_MASTER_STATUS.md`.
- Windows runner: not used (one CI job by policy, R-1218.2).

## PostgreSQL 17.12 (disposable container)

See `05_POSTGRES_REHEARSAL.md` and `06_BACKUP_RECOVERY.md`: fresh build, upgrade from the staging baseline, failure injection, revert files, two-connection race, dump and restore with source-vs-restore comparison. All ran on PostgreSQL 17.12 in a container started after DUET-01 (see `05`).

**Race correction (21 Dec):** this file first said the race passed with the stock refusal every time. Before 0330 it did not: 61 of 150 rounds ended in "deadlock detected" (never a double booking). After 0330: 150 of 150 stock refusals, 0 deadlocks, 0 over-booked (3 × 50 rounds, `race.mjs duet_race 50`).

## Not run (reported as not run, not as passed)

- **Browser acceptance:** no browser runner here; Playwright browsers are not installed (installing them needs Babin's yes). Needs the owner's Mac or Windows runner.
- Edge Functions in a Deno runtime or deployed.
- Anything against staging or live data beyond read-only catalogue and aggregate counts.
