# RC25 — Remaining Blockers & Infrastructure Acceptance (2026-12-25)

Every item below is **NOT completed in source/PGlite** and remains honestly tracked as open/blocked until verified with authorized access.

| # | Blocker / Acceptance Item | Current Status | Owner / Next Action |
|---|---|---|---|
| G3-1 | **Real PG17 concurrency & migration rehearsal** (`0380`–`0388`, 5 simultaneous login failures, owner count lock, split-tx race) | **PASS (12/12 on PG 17.12)** | Verified on disposable PG 17.12 (`test-rc24-owner-concurrency-pg17.mjs` 5/5, `test-rc24-financial-auth-concurrency-pg17.mjs` 4/4, `test-rc25-uat-concurrency-and-rollback-pg17.mjs` 3/3 + `0388..0380` rollback & reapply) |
| G3-2 | **Unattended Google Drive backup verification** | **FAIL / BLOCKED** (`0c67dd6b1`) | Task Scheduler lacks `agy-plugin-cli` shim; standalone `gdrive.cmd` reports `Not logged in`. Authenticate unattended credential & verify live 6h run |
| G3-3 | **External backup failure notification** | **BLOCKED** | `BABIN_BACKUP_ALERT_WEBHOOK` unset in env and `.env.local` (local JSON alert verified) |
| G3-4 | **Independent Mac restore verification** | **BLOCKED** | Requires physical Mac host access (portable AEAD & off-Windows key escrow already evidenced in PR #722) |
| G3-5 | **Auth/Edge offline recovery inventory** | **PARTIAL** | Repo inventory exact in `0c67dd6b1` (`minimum_password_length = 12`, Edge env keys); live Owner vault copy verification pending |
| G3-6 | **Hosted authentication boundary enforcement** | **PENDING DEPLOYMENT** | Deploy `auth-login-gate` Edge Function & close direct GoTrue `/auth/v1/token` password grant (UAT23-01/02) |
| G3-7 | **Staging migration reconciliation** | **PENDING READ-ONLY CHECK** | Reconcile `0260`/`0261`, Batch 2/3, and `0305` service-only processor on staging/live without applying migrations |
| G3-8 | **Nine-role practical acceptance (#719 / #496)** | **OPEN (last reported 0/9)** | Execute synthetic hosted positive/negative acceptance with request IDs & timestamps |
| G3-9 | **Live Booqable Bridge verification** | **OPEN** | Recover live Apps Script source, triggers, and verify all 15 change types (`BRG-01..03`) |
| G3-10 | **Online payments & public launch (`PORT-01..04`)** | **HELD DISABLED** | Keep disabled until webhook source, provider signature, replay, Turnstile, and cancel/allocation race pass |
| G3-11 | **Owner policy decisions** | **OPEN** | Confirm `Manager`/`Accounts` branch scope (B-1), `INV-04` 6h feed freshness threshold, `BRG-05` 1-paisa tolerance, `FIN-12` TDS rates (accountant), `WH-04` collector ID, `expenses.payment_method` structured column |
