# P0 trial repair — evidence record (20 Dec 2026)

Tracker: issue #676 (master). Candidate branch `fix/p0-trial-repair-20261220`, cut from `origin/release/v1-internal-trial` at `4fcf67bf0a6f80ee126122b1c5459a7da8b71699`. **Local only: not pushed, no PR, nothing merged, deployed or applied to any hosted database.**
Every fixture here is synthetic. No personal details were copied from screenshots into logs, tests or this file.

## 1. Baseline

| Item | Finding |
|---|---|
| Release SHA | `4fcf67bf0` — unchanged since the brief was written. 6 commits ahead of `main`, 1 behind (the #670 revert squash). The branches have diverged. |
| Open PRs | #668, #669, #671, #674 (all open). #670 and #672 merged 20 Dec 2026. |
| Main checkout | `claude/ui-audit-phase-a-20261220` carries 100 uncommitted files from other work. Left untouched. All work here is in a separate worktree. |
| Deployed frontend commit | **Not verified.** The review site sits behind Cloudflare Access. Candidates: `trial-review` at `1640ec70e` (#633, contains the #666 squash) or the release SHA. |
| Staging database | `babin-staging`. Ledger: 0001–0295 and the timestamped set, then **0305** and **0322**. Absent: 0293, 0294, 0296–0303 (0299 and 0304 do not exist) and 0306–0319 (all in the release branch, none applied; N-5). See `STAGING_MIGRATION_RECONCILIATION_2026-12-20.md`. **0322 is applied on staging but is not in the release branch** — it comes from PRs #668/#669/#674. |
| Migration drift | Staging ledger lists `0188` twice and several `20261123…` rows without names. Not reconciled here. |

## 2. OS-BUG-03 — Today cockpit: `damage_findings_v.declined_at does not exist`

**Root cause (proven):** the release code reads `declined_at`, `declined_by`, `decline_reason` through `damage_findings_v`. Those columns and the view rebuild come from **migration 0303**, which is verified in the repo but never applied to staging (N-5). It is a missing migration, not a wrong query.

Evidence:
- Staging `information_schema.columns`: `damage_findings` and `damage_findings_v` have no `decline*` columns.
- Staging Postgres log, 19 Dec 17:19–20:07 UTC: `column damage_findings_v.declined_at does not exist` ×7.
- Local PG 17.12 (private throwaway cluster):
  - Staging-shaped prior schema (every file through 0295 plus the timestamped files, 297 files): applied 297/297, 0 failures. `decline*` absent.
  - Then 0303 alone: applied. View keeps every prior column and gains the three. View grants identical before and after. `decline_reason` is not selectable on the base table by `authenticated`. The exact cockpit query runs.
  - Clean install, every file: applied 319/319, 0 failures.
  - Note: `anon` holds table-level SELECT on `damage_findings` in the replay, for every column including the existing money column `estimated_cost`. RLS is the guard. This pre-dates 0303 and is unchanged by it.

**Code fix (independent of the migration):** one failed read no longer blanks the cockpit, and a failed read is never a number.
- `src/lib/queries/roleTasks.ts` — approvals, at-risk, low-stock and floor-queue reads each fail alone and are reported in `metrics.unavailable` with the reason; `approvalsWaitingCount` is `null` when unreadable. Removed `approvals.length || 3` (an empty inbox read as 3) and the swallowed errors that turned a failed at-risk, low-stock or queue read into a confident 0.
- `src/modules/today/RoleTaskCockpit.tsx` — an "Unavailable" card with the reason and Retry per section; a Retry on the whole-cockpit failure.

Tests: `roleTasks.sections.test.ts` (10), `RoleTaskCockpit.sections.test.tsx` (4). Existing `roleTasks.test.ts` and `RoleTaskCockpit.test.tsx` (18) still pass.
Fail-first, same tests on the original code (detached worktree at `4fcf67bf0`): 12 failed, 2 passed of 14. After: 14/14.

## 3. OS-BUG-02 — New Client: "carries no idempotency key"

**Root cause (proven):** the global New Client dialog (`QuickCreateDialog.handleSaveClient`) called `createClient` with no `clientUuid`; `createClient.validate` refuses that before anything is sent. The Clients page and the rental wizard already mint a key, so only this entry point was broken.

Further defects found in the same path, all fixed:
- It sent `typeParent`, `panNumber` and `address`, names `createClient` does not read, so the client type, PAN and address were silently dropped (TypeScript cannot see this: the object is not a fresh literal).
- An Organisation needs an organisation type (`clients_org_subtype_pairing`); the dialog had no field.
- Every failure, including a network error, was shown as a *phone-number* error.
- The form wiped itself on re-render when `contextData` was omitted (a fresh `{}` default re-ran the reset effect).
- No synchronous double-press guard.

Fix: `quickClientInput.ts` (pure: field mapping, identity, key policy) and `QuickCreateDialog.tsx`. One key per logical create, reused by retries and re-renders, renewed when name, phone, e-mail or type change or after confirmed creation; never the phone. The server keeps duplicate-request protection, branch/tenant authorization and its phone policy.

Fail-first on the original dialog: 7 failed, 1 passed (8 tests). After: 8/8, plus the 26 existing creation tests.
Not exercised: offline replay (the action refuses offline creates by design, unchanged); a hosted write.

## 4. OS-BUG-01 — Confirm & Next across Operations

**Reproduced starting state:** synthetic booking, Booked, Pack 1/1 ticked by hand, Confirm enabled, Handover locked.

**What the tests show on the original shell:** with every call succeeding, Pack → Handover advances and a double tap writes once. Everything else is silent. 5 of 9 click-through tests fail on the original shell, each for the same reason: a refused write, a held stage, a stale read-back, and a lost response (whether or not the write landed) show nothing beside the Confirm button. The error appears only in a banner inside the scrollable body; the footer stays quiet and Confirm looks enabled. That is the operator's "Confirm does nothing".

**Not proven:** which of these the owner's review-site attempt hit.
- Staging holds booking 99001 at `Booked` with one `Packing` session `In Progress` since 25 Nov and no stage transition.
- The `PostgreSQL` replay of the full lifecycle (`check:lifecycle` 121/121) passes the Pack and Handover gates, so the database logic is sound.
- Staging's log shows `evidence_files.file_size_bytes` (×7) and `collateral_documents_v.return_notes` (×7) errors, which break the Documents list and the booking-detail collateral list (see §5). No Pack-gate error is in the 24-hour log.
- To close this: the owner's browser console and network capture for one failing click, or authorised access to the review site.

Fix (shared by all four stages, since all register `error` the same way):
- `OperationsShell.tsx` — failures, held stages and status-read errors now show in the sticky footer beside Confirm, with Retry. A save accepted but a persisted stage that did not move is explained, and Retry only re-reads (never writes twice). An ambiguous failure is reconciled against the server first: if the stage already moved, the shell advances without a second write; if not, the draft is kept and the footer says "Not saved".
- `operationWorkspaceActions.ts` gains `held`; `PackingWorkspace.tsx` and `HandoverWorkspace.tsx` set it.
- Permission, payment, evidence, custody and incident gates are untouched.

Tests: `OperationsShell.confirmAdvance.test.tsx`, 9 click-through tests through the real packing workspace. Original shell: 4 pass / 5 fail. After: 9/9.
Not exercised in a browser or on a device (see §6). Return, Reset and the partial-return scenarios keep their existing tests and were not re-driven end to end.

## 5. Additional findings (not in the brief's three)

1. **`BookingDetail` collateral list selects `collateral_documents_v.return_notes`.** No migration on release, `main`, #668, #669, #674 or the integration branch defines it. The column was declared and selected but never displayed. Removed from both selects. Staging error ×7.
2. **Documents list selects `evidence_files.file_size_bytes`.** The real column is `size_bytes`. Now aliased (`file_size_bytes:size_bytes`) so the row shape is unchanged. Staging error ×7. Both corrected selects were run as SQL on the PG 17 clean replay and the staging-shaped replay.
3. **`settings.revision does not exist` ×99** on staging: migration 0297 not applied. Settings reads fail until it is.
4. **The Today cockpit shows invented numbers in live mode.** Coordinator, Accounts and Owner figures (for example collected 142,500, owed 182,000, late 2, blocked 3, utilisation 84%), the Manager late/blocked/movements counts, and the Warehouse early-return and reset counts are hard-coded in `roleTasks.ts` and shown as if measured. **Not changed here** — it needs real queries or a ruling on what an unmeasured figure shows. Flagged for #676.
5. **CORRECTION (20 Dec, later):** `BookingOperationsMenu.test.tsx` failed 9 of 18 on this loaded Windows machine on both the release code and this candidate; it **passes in CI** (Mac runner, run 50637072228, 870 files / 9122 tests). Not a release defect; machine-load related.
6. Repeated staging errors `Unknown record kind` / `Booking not found.` ×89 each and `invalid input syntax for type uuid: "C-9901"` ×8 look like negative probes from acceptance runs; not investigated.

## 6. Verification record

See the PROGRESS.md entry of the same date. Summary:
- Fail-first on the original code: dialog 7 failed / 1 passed (8); shell 5 failed / 4 passed (9); cockpit and loader 12 failed / 2 passed (14).
- Focused regression with the repo runner (mock data source): operations, today, rentals, clients, ui/creation, lib/queries, lib/approvals, actions/clients, actions/rentals — 269 files, 3045 of 3054 passed. The 9 failures are all `BookingOperationsMenu.test.tsx` and are identical on the untouched release code.
- `tsc --noEmit`: exit 0. `eslint --max-warnings 0` on all changed or new source files: exit 0. `lint:progress`: exit 0.
- `check:lifecycle` (PGlite, release code, migrations unchanged by this candidate): 121/121.
- PG 17.12, private cluster: staging-shaped prior replay 297/297, 0303 applied, clean replay 319/319.
- **Not run:** `npm run gates`, the full test suite, the production build, Playwright (Chromium and WebKit, phone/tablet/desktop), any physical iPhone/Android/iPad test, any hosted or review-site test, `check:rebuild` (needs Docker; the daemon is not running), the disposable Supabase stack (CLI native runtime not set up on this Windows machine). The machine was saturated by other agents' jobs (about 1.4 GB of 16 GB free), so only targeted runs were practical. **The three defects are therefore not closed:** hosted and device acceptance evidence is missing.

## 7. Authorization needed (none is assumed)

1. **Apply migrations to staging** — 0296–0304 and 0306–0319 that the release code needs, at minimum 0297 (settings revisions) and 0303 (decline columns), in the order set by `docs/plans/MIGRATION_LEDGER.md`; after the backup step. Reconcile staging's applied **0322** against the release branch first. After applying, reload the PostgREST schema cache.
2. Push this branch and open a PR (not done).
3. Any hosted or review-site test with a signed-in seat.

## 8. Reverting

Each fix is separable: the cockpit (`roleTasks.ts`, `RoleTaskCockpit.tsx`), the dialog (`QuickCreateDialog.tsx`, `quickClientInput.ts`), the shell (`OperationsShell.tsx`, `operationWorkspaceActions.ts`, `operationsShell.css`, the two `held` lines), and the two column fixes (`BookingDetail.tsx`, `documents.ts`). Reverting a file restores its prior behaviour; no migration is involved.
