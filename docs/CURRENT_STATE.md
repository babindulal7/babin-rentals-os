# Babin Rentals OS — Current State

> **7 November — T0-12 merged; glossary 0225 applied with live DB checks passed.** Local main includes the verified source fingerprint b35cf9a4c4ede51249c09da7da52b7d851513d6844a12de5f46b4b491e84b3c0: all 17 gates, 6,839 tests in 573 files with coverage rerun, 221 migration rebuilds, 64 lifecycle checks and 12 browser checks passed. Only glossary migration 0225 was applied, version 20261107105159, after a fresh validated backup; Owner approval/retry/audit and Client/anon refusal passed in a rolled-back live probe. Hosted Auth/PostgREST/Realtime and physical-device acceptance remain pending; Nepali activation and production release remain HOLD. Rebase/renumber the separate root T5-13 draft that also calls itself 0225 before merging it. See [integration and application evidence](verification/CONFLICT_MAIN_INTEGRATION_2026-11-06.md).

> **6 November 2026 — T0-12 locally verified, ready for Babin review/merge.** All 17 full gates passed on unchanged source `793cb9cd83febec62351182842635b854240b90069943d3af17e6e2f345fdf52`: 6,718 tests in 553 files, full V8 coverage run, 219 migration rebuilds, 64 lifecycle checks, security/financial integrity, 58 server contracts, 58 partial-return assertions, 106 contrast pairs and build/PWA. Whole-app Nepali acceptance, per-account language and Owner-only immediate glossary approvals are repaired. Migration 0222 is WRITTEN + VERIFIED locally, NOT APPLIED or PRODUCTION-VERIFIED. Production remains HOLD; hosted and physical-device acceptance are pending. See [repair evidence](verification/CONFLICT_RESOLUTION_2026-11-05.md) and the newest `PROGRESS.md` entry. Older banners below are historical source checkpoints.

> **26 October 2026 — shadcn on main:** committed integration `2a4b032d` matches the isolated candidate with all 14 local gates passing: 5739 tests with V8 coverage in 463 files, 174 migrations, 33 lifecycle steps, 58 RPC contracts and 58 partial Return assertions; security, financial integrity, lint, 106 contrast pairs and production build/PWA pass. Source `b594f9948385f7426d5c39fc43889a2f4629bbf0fb798daf3d0db3592a03ed42`. Unrelated uncommitted primary drafts are outside this proof. Return migrations 0176/0177 are WRITTEN + VERIFIED locally only; hosted/device/offline acceptance and production HOLD remain. [Integration report](verification/SHADCN_MAIN_INTEGRATION_2026-10-26.md).

> **26 October 2026 — fresh measurement on a clean clone of `main` `34cce2d` (Linux, Node 22), and a
> new roadmap.** `tsc --noEmit` 0 errors · `check:pglite` 174/174 migrations, 0 anon-readable views,
> 0 unauthorized anon RPCs, 93 definer functions pinned · `check:lifecycle` 33/33 · full suite
> **5,739 / 5,739** in 463 files with `VITE_DATA_SOURCE=mock` (as CI runs it; without it 132 files
> fail on missing environment, not on code) · completion counter: actions 55/58, routes on the
> database 50/60, capabilities 48/48. Not run: lint, contrast, build, coverage. **GitHub CI has not
> passed since 15 Oct 19:23 UTC** — the run on PR #29 shows GitHub refusing to start the job for a billing
> reason; Babin ruled CI stays off and local checks are the gate (`RULINGS-2026-10-26-workflow.md` W75). Release stays
> **HOLD**: per the 17 Oct ledger, live stops at 0164 with 19 files pending. **The plan (12 Dec update: internal launch 31 Dec 2026, day X 31 Jan 2027,
> Booqable not renewed on 18 Feb 2027, R-1212.1–4) is [`PLAN.md`](../PLAN.md); Babin's rulings
> of the day are in [`RULINGS-2026-10-26.md`](../RULINGS-2026-10-26.md).**

> **25 October 2026 — Gemini review repairs:** all current local gates pass on unchanged source `5e8f03c877d51a07e8b11ba162641c920a7a835f3a2305220159cb55f4090372`: 5653 tests with V8 coverage in 459 files, 173 migration rebuilds, 32 lifecycle steps, security/financial integrity, 58 RPC contracts, 58 partial Return assertions, lint, 106 contrast pairs and production build/PWA. Section drafts/retries, stock/membership, reports and actual Operations guidance/receipts are repaired. Migration 0177 (branch-local 0175, renumbered at merge; 0176 is the partial-Return release) is WRITTEN + VERIFIED locally, NOT APPLIED or PRODUCTION-VERIFIED. Unsupported capture/persistence remains explicitly unavailable; hosted/device/offline acceptance and production HOLD remain. [Repair report](verification/GEMINI_FIXES_2026-10-25.md).

> **24 October 2026 — New Rental / Operations local continuation:** 5380/5380 tests in 429 files and all eight local verification steps pass on unchanged source `a758bf1f03509acdd318dcb36d3aacad423de8465808bbc15ded0506b49e97f9`: typecheck, suite, 170 migration rebuilds, security, 31 lifecycle checks, lint, contrast and build. Search controls now share coss input groups; Operations follows persisted stage and handles partial sessions/read failures honestly. [Current local receipt](verification/coss-booking-search-2026-10-24/current-gates.json). Coverage is historical; hosted Auth/PostgREST/Storage, real-device and offline acceptance remain open. No hosted changes; production HOLD remains.

> **24 October 2026 — guarded pair approved and integrated into shared source:** Babin selected “Integrate the guarded pair.” 0171 Admin superior/self-target guards and 0172 direct Reset queue/task boundaries are integrated, preserving current privilege revocation and unrelated edits. Security/CI wiring now requires the regressions. Fresh shared-source gates are running; older candidate receipts do not certify this source. iPhone 17 Pro and M4 iPad Pro availability is confirmed, not hardware acceptance. Migrations WRITTEN, NOT APPLIED or PRODUCTION-VERIFIED; production HOLD. [Current integration report](verification/OPERATIONS_BRANCH_INTEGRATION_2026-10-24.md).

> **23 October 2026 — Reset candidate follow-up:** Babin resolved the unbooked Reset site as the unit's current warehouse branch. Candidate 0172 is WRITTEN + VERIFIED locally in the attached isolated worktree (170 migrations, 31 lifecycle, 5,339 tests plus separate coverage and security checks green), not restored into shared primary and not applied remotely. The prior direct-write gap is closed in that candidate, not certified for primary/production. Broader 0171 model/integration, permanent CI wiring, isolated staging and physical-device acceptance remain open. See [candidate evidence](verification/RESET_BRANCH_CANDIDATE_2026-10-23.md). Production HOLD.

> **23 October 2026 — isolated fixed-source checkpoint, release HOLD:** commit `14dbbe3a` / fingerprint `878b229b72e1094d0b9bc894fb9d42ccb66a04cf8ed74babf30eac470d1f9b72` passed all standard local gates, 5,320 tests and a separate coverage run, 169 migrations and 31 lifecycle steps on unchanged source. Newer primary edits are NOT certified. An additional negative probe found that the candidate's Reset branch restriction does not prevent a direct cross-branch queue assignment, and its early action assertion is not wired. The candidate is absent from the newer primary checkout and remains unapproved. Hosted and physical-device acceptance are still blocked on target access/user decisions. See [the checkpoint and acceptance report](verification/RELEASE_CHECKPOINT_2026-10-23.md); no hosted mutation or deployment was performed.

> **23 October 18:23 NPT — current checkout NOT VERIFIED:** a tested 0171 superior-target security repair is preserved in recovery, but the draft migration is currently absent from the active checkout after repeated external changes. Candidate database proof: 169 migrations / 31 lifecycle / 18 security groups passed. Owned full suite 5316/5320, 4 failed, 0 skipped, source changed; Calendar recheck 7/7 passed. Latest global receipts and current-source gaps are in the newest PROGRESS.md entry and docs/verification/ASTRA_CURRENT_MAIN_2026-10-23.json. Canonical checkout choice pending; production launch remains HOLD.

> **ASTRA, 2026-10-23 02:49 NPT:** Reset cleaner repair reverified 52/52 after concurrent restoration; current broad suite/coverage/build remain NOT VERIFIED. Status: 6 targeted local / 5 pending staging / 5 blocked / 8 remaining. NOT READY; PRODUCTION LAUNCH HOLD. See docs/verification/ASTRA_MASTER_REPAIR_2026-10-21.md.


> **21 October 2026 — confirmation completeness continuation, release HOLD:** the saved `ASTRA_UI_STABLE_CHECKPOINT_2026-10-21.json` records 5,162 passing tests and all required local gates on fingerprint `f25235ddda98a55ef6b10a2cf9f03963200685b06d0b35f40e5b6b68b1cebd1b`. Subsequent local source edits are not certified by that checkpoint. Pre-commit confirmation now reads complete ordered booking-line pages and refuses incomplete/invalid results before any transition; nine new regressions failed against the prior source. Current checks: `docs/verification/ASTRA_CONFIRM_LINES_2026-10-21.json`. Earlier entries below are historical; hosted, physical-device and full offline acceptance remain open.

> **ASTRA master repair continuation, 21 October 2026:** outbox, report completeness and modal/date/Today/Finance repairs are prepared with focused regressions. Full current-source gates are pending; earlier source receipts do not certify these newer edits. See root AUDIT_WORKTREE_PROGRESS.md and artifacts/astra-20261021-024418. Production launch remains HOLD; hosted and device acceptance remain open.

> **21 October 2026 continuation — release HOLD:** the clean single-shell/L1 merge at `5d26cf8d` supersedes earlier source checkpoints. The previous run passed 4,948 tests but changed during verification and does not certify this merge. Post-confirmation reservation readback now distinguishes unknown counts from genuine zero without reporting a committed booking as failed; seven regressions were red before the fix. Fresh checks are underway in `ASTRA_LOCAL_2026-10-21.json`. Earlier results below are retained as history. No hosted application is implied.

> **Later local edits — booking inputs:** booking-line and product tracking/stock reads now load complete ordered pages and refuse missing/later-failed datasets. Eight regressions failed before the fix; 200 focused checks pass afterward. The completed later run changed during verification (`ASTRA_LOCAL_2026-10-20.json`); the 4,931-test checkpoint below is preserved as `ASTRA_AVAILABILITY_CHECKPOINT_2026-10-20.json` and does not certify these edits. Release remains HOLD.

> **Historical stable checkpoint, 20 October 2026:** all required local checks independently match source fingerprint `ae78994762597f7fd9df832378ef184b77eed5f5a2cbf7402882c1bbc4adb0f8`: **4,931 tests / 387 files**, lint, 168 migrations, financial integrity, 15 security groups, 31 lifecycle steps, 82 contrast checks, final typecheck and production build PASS. An early changed-source typecheck is retained and superseded by the final stable typecheck; its computed assessment is preserved in `docs/verification/ASTRA_AVAILABILITY_CHECKPOINT_2026-10-20.json`. This does not certify later source. Migration 0170 was locally VERIFIED, NOT APPLIED or PRODUCTION-VERIFIED. Main bundle measured 704.47 kB; later performance acceptance remains open.

> **Earlier checkpoint history:** the unchanged-source financial run passed 4,879 tests; the subsequent 4,899-test run recorded source changes during lint/tests and could not certify newer source. Both receipts are retained separately. The final current-source checkpoint above supersedes them. See [`PROGRESS.md`](../PROGRESS.md) and [`../archive/AUDIT_WORKTREE_PROGRESS.md`](../archive/AUDIT_WORKTREE_PROGRESS.md). Live local-only tools remain explicitly unavailable pending shared backends, preserving existing local entries. Older readiness percentages below are historical.

> **14 October 2026 live verification notice — DO NOT USE THE FIGURES BELOW AS CURRENT RELEASE STATUS.** GitHub CI passed for the initial clean-source commit, but actual production release has **not** been verified. Live Supabase project `sxguwvgoserhdolewibb` had 133/133 public tables with RLS enabled and 0/30 public views selectable by `anon`, but six privileged business RPCs were anonymously executable and the security advisor raised additional view/function findings. Source contains 160 existing migrations through `0162`; live ledger had 155 entries and does not record the six latest names. Migration `0163` is proposed on a review branch, **not applied live**. Deployment stays **HOLD** pending backups, reconciliation, staging, real-JWT smoke tests and owner-approved N-5 cutover. See [the current evidence and action register](release/2026-10-14/LIVE_SECURITY_AUDIT.md). The report below is preserved as a historical snapshot dated 4 October.

---

## ⚠ Everything below this line is the 4 October 2026 snapshot — SUPERSEDED, do not cite as current

The "100% of runtime gates", "150 migrations", "3,938 tests", "Phase 7", "P0 blockers: 0" and "Next Implementation Priorities" below describe the codebase on 4 October only (00_READ_FIRST Rules 3–4). Current status is the banners at the top of this file and the newest `PROGRESS.md` entry. Production launch is HOLD.

**Evidence Date:** 4 October 2026  
**Last Verified Status:** Full Audit Remediation Complete (G1–G4 Operational Closures, Security Leaks D1–D7 Closed, A1 Schema Guard Mounted, Cross-Tab Synchronization Active, All Gates Certified)  
**Verification Environment:** Local PGlite 0.5.8 (WASM), Node v24+, Vitest v3.2.7  
**Canonical Documentation:** [`docs/CURRENT_STATE.md`](docs/CURRENT_STATE.md) · [`docs/00_READ_FIRST.md`](docs/00_READ_FIRST.md)

---

## 1. Current Phase
**Phase 7 — Pre-Deployment Production Verification & Migration Cutover**

---

## 2. Production Readiness Statement
**Readiness: 100% of Runtime Gates Certified — Awaiting Live Supabase Migration Cutover.**

All runtime suites, typechecks, ESLint checks, database constraint verifications, view/function anon leak gates, and lifecycle tests are green. All 52 backend actions are fully implemented with verified permissions mappings (including `SETTLE_DEPOSIT` / `deposit.release`). All 150 migrations have been authored and verified from scratch under PGlite with zero failures, with anon view access revoked across all 30 views and unauthorized RPC execution blocked. The remaining prerequisite for live release is executing the Docker-free production backup (`scripts/backup-db.ps1`) and applying the ordered pending set per [`../archive/BACKUP_PROTOCOL.md`](../archive/BACKUP_PROTOCOL.md) and [`docs/live/APPLY_PLAN_2026-10-03.md`](live/APPLY_PLAN_2026-10-03.md) (Rule N-5).

---

## 3. Current Merge & Release Gates
All gates verified clean on 4 Oct 2026:

| Gate | Command | Result |
|---|---|---|
| **Typecheck** | `npm run typecheck` (`tsc --noEmit`) | **PASS (0 errors)** |
| **Lint** | `npm run lint` (`eslint src --max-warnings 0`) | **PASS (0 errors, 0 warnings)** |
| **Migrations Rebuild** | `npm run check:pglite` (`node scripts/check-pglite.mjs`) | **PASS (150/150 applied, 0 failed; 30/30 views closed; 0 unauthorized RPCs; definer paths pinned)** |
| **Lifecycle Verification** | `npm run check:lifecycle` (`node scripts/e2e-lifecycle.mjs`) | **PASS (24/24 green, 0 known-red)** |
| **Test Suite** | `npm run test` (`vitest run`) | **PASS (291 test files, 3,938 passing tests)** |
| **Contrast Verification** | `npm run check:contrast` (`node scripts/check-contrast.cjs`) | **PASS (54/54 WCAG AA passed)** |
| **Page Shell Lint** | `npm run lint:shell` (`node scripts/check-page-shell-lint.mjs`) | **PASS (580 files checked, 0 violations)** |
| **Production Build** | `npm run build` (`tsc --noEmit && vite build`) | **PASS (exit code 0, clean build, PWA precache)** |

*Completion Dimensions (`node scripts/completion.mjs`):*  
Backend: **52/52 (100%)** · Real Data: **51 DB-only / 51 (100%)** · DB Enforcement: 9/9 (100%) · Permissions: 42/42 (100%) · Lifecycle: 24/24 (100%) · **Overall: ≈ 100%**

---

## 4. Open P0 / P1 / P2 Status
- **P0 Blockers:** **0**
  - **G1 (Deposit Settlement - Law 5 & RL-05):** Resolved. Implemented `SETTLE_DEPOSIT` action (`deposit.release`), registered capability in `core.ts` & `rbac.ts`, and wired `handleConfirmSettlement` in `BookingDetail.tsx` + `ReturnSettlementModal.tsx`.
  - **D1 (`audit_logs` anon leak):** Closed in migration `0148`.
  - **A1 (App ahead of live DB):** Boot-time `SchemaGuardBanner` mounted in `src/App.tsx` layout shell.
  - **D4 (Anon booking cancellation):** Closed in migration `0150` with role gate, `auth_user_id()` derivation, and revoked anon execute.
- **P1 Issues Resolved:**
  - **G2 (Returned / Reset UI State):** Resolved. `getRentalPrimaryAction` returns `'QC Done · Awaiting Close'` (disabled, view) for non-closers when cleaning/reset has completed.
  - **G3 (Missing Event Subscriptions):** Resolved. Subscribed `RentalsList`, `OperationsQueues`, and `Calendar` to lifecycle events (`RENTAL_RETURNED`, `RENTAL_RESET_COMPLETED`, `DEPOSIT_SETTLED`, etc.).
  - **B1 (Stale CURRENT_STATE docs):** Synchronized to 149 migrations and verified metrics.
  - **B2 & B3 (Completion numbers & report assumptions):** Formatters moved to `src/lib/intel/`; exact optional types resolved.
  - **D2 (`staff_directory_v` anon access):** Closed in `0148`.
  - **D3 (`product_units_service_v` anon access):** Closed in `0148`.
  - **D5 (`extend_booking` column error):** Repaired in `0150` by dropping invalid `updated_at` on `inventory_reservations`; verified green in lifecycle L23.
  - **D6 (`void_invoice` type mismatch):** Repaired in `0150` by casting `auth_user_role()::text` and `actor_role::system_role`; verified green in lifecycle L24.
  - **D7 (Anon RPC execution):** Revoked execute from anon/public on all mutating and financial RPCs in `0150`; gated in `check-pglite.mjs`.
- **P2 Issues Resolved:**
  - **G4 (Fake Closed Status in Operations Modal):** Resolved. Changed `STATUS_AFTER.Reset` from `'Closed'` to `'Returned'` in `src/modules/operations/OperationsShell.tsx`.
  - **C6 (Anon key hardcoded in test scripts):** Switched to environment lookup in test scripts.
  - **C8 (Runtime console.log):** Replaced with `console.debug` in `src/events/auditLogger.ts`.
  - Search path pinned on `enforce_inventory_reservation_capacity` in `0150`.

---

## 5. Next Implementation Priorities
1. **Live Database Backup:** Execute `scripts/backup-db.ps1` per [`../archive/BACKUP_PROTOCOL.md`](../archive/BACKUP_PROTOCOL.md) against remote Supabase project `sxguwvgoserhdolewibb`.
2. **Apply Live Migrations:** Apply pending migrations (`0125` through `0151`) in filename order per `BACKUP_PROTOCOL.md` and `docs/live/APPLY_PLAN_2026-10-03.md`.
3. **Smoke Verification on Live Instance:** Validate Owner, Coordinator, and Warehouse roles against live RLS.
4. **Babin's Decision on Staff Roster Scope:** (`docs/OPEN_DECISIONS.md` §7).
