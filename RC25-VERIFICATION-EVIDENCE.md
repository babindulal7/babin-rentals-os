# RC25 — Verification Evidence (Certified Exact-SHA 2026-12-26)

- **Certified Code SHA:** `b678d480a267a05bb5e9337d6ef2299848abc2eb`
- **Branch:** `rc25/final-consolidation-20261225` (clean worktree during entire run)
- **Install:** genuine local `npm ci --prefer-offline` (743 packages, no Windows junction)
- **Coverage artifact:** `artifacts/coverage-runs/7657a6ee-1d57-493a-9962-2b48226a9e20`

## 1. Uninterrupted 18/18 Canonical Gates (`npm run gates` — Exit `0`, Duration `55m48s`)

| # | Gate | Duration | Exit | Key Count |
|---|---|---|---|---|
| 1 | Typecheck (`npm run typecheck`) | `195.3s` | **0** | PASS |
| 2 | Lint source (`npm run lint`) | `88.4s` | **0** | PASS (`--max-warnings 0`) |
| 3 | Local API verification safety guards | `2.8s` | **0** | PASS (`19/19` + `3/3`) |
| 4 | Unit tests and coverage (offline mock backend) | `2306.9s` | **0** | PASS (**`912/912` files, `9,544/9,544` tests**) |
| 5 | Migrations build from scratch (`check:pglite`) | `20.1s` | **0** | PASS (**`382/382` applied, `0` failed**) |
| 6 | Migration planner selftests (`db:plan:selftest`) | `2.5s` | **0** | PASS |
| 7 | Booking and invoice financial integrity | `22.3s` | **0** | PASS |
| 8 | Authenticated security & branch-Reset regressions | `518.8s` | **0** | PASS |
| 9 | Lifecycle (`check:lifecycle`) | `47.9s` | **0** | PASS (**`167/167` green**) |
| 10 | Record sections & equipment RPC contracts | `22.3s` | **0** | PASS (**`68/68`**) |
| 11 | Partial serial & quantity Return reservations | `24.6s` | **0** | PASS (**`58/58`**) |
| 12 | `PROGRESS.md` carries Completion & Remaining | `1.0s` | **0** | PASS |
| 13 | Completion receipt integrity | `0.5s` | **0** | PASS |
| 14 | Page shell design invariants | `1.7s` | **0** | PASS (**`1,076` files**) |
| 15 | Staff UI contains no developer notes | `10.6s` | **0** | PASS |
| 16 | Contrast (WCAG AA, light + dark) | `0.9s` | **0** | PASS (**`97/97`**) |
| 17 | No fixture imports in production code | `1.5s` | **0** | PASS (**`1,047` files**) |
| 18 | Production bundle (`npx vite build`) | `78.8s` | **0** | PASS (**`380` precache entries, `9293.61 KiB`**) |

## 2. Backup & Bridge Suites
- `npm run test:backup`: **PASS (exit `0`, `31/31`: `3+8+9+7+4`)** — includes local/off-machine freshness separation & webhook delivery test from `eed25734d`.
- `npm run test:bridge`: **PASS (exit `0`, `27/27`)**.

## 3. Real Disposable PostgreSQL 17.12 Concurrency & Rollback Suites (`12/12` PASS)
All executed against loopback disposable PG17.12 (`127.0.0.1`), never production or hosted staging:
- `node scripts/test-rc24-owner-concurrency-pg17.mjs`: **PASS (exit `0`, `5/5` tests, `382` migrations)** — Owner activation/promotion/deactivation locking + last-owner guard.
- `node scripts/test-rc24-financial-auth-concurrency-pg17.mjs`: **PASS (exit `0`, `4/4` tests, `382` migrations)** — concurrent full payment, deposit collection, two-party deposit release (`already_decided`), deactivated Manager refusal.
- `node scripts/test-rc25-uat-concurrency-and-rollback-pg17.mjs`: **PASS (exit `0`, `3/3` tests, `382` migrations)** — 5-fail login lockout contention, duplicate reversal approval (`already_decided`, 1 row), full **`0388..0380` rollback & `0380..0388` reapply**.

## 4. Transferred RC24 Certified Evidence (Historical Baseline — PR `#721`)

- **PR `#721` (Draft, unmerged):** `https://github.com/babindulal7/babin-rentals-os/pull/721` (`rc24/certified-repair-20261225`)
- **Exact RC24 SHA:** `7acee0c3800fdde134d39707ace4b90acff1e352` (direct ancestor of RC25)
- **Hosted `Standard CI`:** **SUCCESS** — Run [`51708448213`](https://github.com/babindulal7/babin-rentals-os/actions/runs/51708448213/job/159846541788) (`2026-12-25T02:32:30Z`)
  - `908/908` test files, `9,537/9,537` tests PASS
  - `374/374` PGlite migrations applied (`0` failed)
  - `167/167` lifecycle green · `58/58` partial-return green · `97/97` contrast green · `1,046` files / `0` fixtures
  - Security checks: `55` views (`0` anon), `23` anon functions (`0` unauth), `182` triggers (`0` anon), `334` definers pinned, `444` NULL-role-checked functions, `205` definer RPCs
  - Production bundle: PWA `380` precache entries (`9579.25 KiB`)
- **Local `npm run gates` (`gates-rc24-7acee0c38.log`):** **PASS** (`18/18`, exit `0`)
- **Note:** Preserved as transferred baseline evidence; PR `#721` is **not** independently merged. See `docs/release/RC25-RC24-BASELINE-PARITY.md`.

## 5. Additional Doc/Policy Parity Checks (2026-12-26)
- **Google Drive standalone OAuth verified (read-only):** `gdrive.exe auth status` → `Logged in` (`babindulal7@gmail.com`, auto-refresh enabled, token valid; `2026-12-25T20-25-02Z` regular backup + 5/5 remote SHA-256 readback `HEALTHY` per `AGENT-04-FINAL-CERTIFICATION-V3.md`).
- **PR `#718` & `#719` integration:** All 12 new PR `#718` docs and all 10 new PR `#719` (`AGENT-05-*.md`) docs match upstream (`1ab011f66`); overlapping policy/training docs reconciled individually.
- **Password policy (`DEC-UAT2-8` / `R-1225.8`):** Reconciled to **`8` characters**, `lower_upper_letters_digits_symbols`, no periodic expiry, 5-attempt / 30-min lockout (superseding `DOC-OD-12`'s 12-char minimum).
