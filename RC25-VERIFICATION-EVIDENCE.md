# RC25 — Verification Evidence (2026-12-25)

Branch: `rc25/final-consolidation-20261225` (worktree `C:/Users/use/worktrees/rc25-final-20261225`)  
Dependency install: genuine local `npm ci --prefer-offline` (743 packages, **no Windows junction**).  
Preserved branches: `repair/audit-20261225` (`22664d5a5`), `integrate/phase-f-20261225` (`336b0d11f`) — untouched.

## 1. All 18 Canonical Gates (`npm run gates` order)

| # | Gate Command | Exit | Result / Count |
|---|---|---|---|
| 1 | `npm run typecheck` | **0** | PASS (`tsc --noEmit`, 211.0s) |
| 2 | `npm run lint` | **0** | PASS (`eslint src --max-warnings 0`, 68.6s) |
| 3 | `npm run test:local-api-guards` | **0** | PASS (19/19 + 3/3, 2.6s) |
| 4 | `npm run test:coverage` | **0** | PASS (**911/911 test files, 9,543/9,543 tests**, 1686.7s, zero post-teardown timer failures; artifact `artifacts/coverage-runs/45f68d57-5c83-407f-8915-f9850727138b`) |
| 5 | `npm run check:pglite` | **0** | PASS (**382/382 migrations**, 0 unapproved numeric collisions, 17.7s) |
| 6 | `npm run db:plan:selftest` | **0** | PASS (6/6, 2.2s) |
| 7 | `node scripts/test-booking-financial-integrity.mjs` | **0** | PASS (16.1s) |
| 8 | `npm run check:security` | **0** | PASS — all sub-suites green (`test-direct-writes-and-retries` 22/22, `test-record-deposit` 19/19, `test-additional-bill` 14/14, `test-deposit-refund-dues` **8/8** after passing `p_override_unresolved_dues = true` on `undo and reapply`, `reconcile-booqable-backup` 9/9, `test-server-drift-repair` 10/10) |
| 9 | `npm run check:lifecycle` | **0** | PASS (**167/167 green**, 0 known-red, 0 failed) |
| 10 | `npm run test:server-contracts` | **0** | PASS (68/68) |
| 11 | `npm run test:partial-return` | **0** | PASS (58/58) |
| 12 | `npm run lint:progress` | **0** | PASS |
| 13 | `node --test scripts/test-receipt.test.mjs` | **0** | PASS (11/11) |
| 14 | `npm run lint:shell` | **0** | PASS (1076 files) |
| 15 | `npm run lint:ui-copy` | **0** | PASS (6/6) |
| 16 | `npm run check:contrast` | **0** | PASS (97/97) |
| 17 | `npm run check:fixtures` | **0** | PASS (1047 files, 0 fixture imports) |
| 18 | `npx vite build` | **0** | PASS (380 precache entries, `9293.46 KiB`) |

## 2. Targeted RC25 Suites & Rollback Proof
- `npx vitest run src/lib/__tests__/uat02PhaseC.test.ts src/lib/__tests__/uat02PhaseD.test.ts src/lib/__tests__/uat02PhaseE.test.ts`: **PASS (exit 0, 8/8 tests across 3 files)**
- `node scripts/test-audit-20261225-repairs.mjs`: **PASS (exit 0, 16/16 assertions across 382 migrations)**
- Migration rollback & reapply proof in PGlite: **`Initial apply: 382/382` → `Rollback 0388 + 0387: OK` → `Reapply 0387 + 0388: OK`**
- **Note on Gate 8 single-line edit:** After the uninterrupted Gate 1–8 run stopped at `test-deposit-refund-dues.mjs`'s `undo and reapply` step (missing `p_override_unresolved_dues = true`), that single test call was updated and re-verified alongside Gates 9–18 (`EXIT:0` on every single gate).
- **Post-teardown timer investigation:** Zero unhandled post-teardown timer failures occurred during the full `911/911` `test:coverage` run in the genuine `node_modules` install.
