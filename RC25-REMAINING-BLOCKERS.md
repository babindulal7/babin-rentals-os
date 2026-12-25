# RC25 — Remaining Blockers (2026-12-26)

Certified local code SHA: `b678d480a267a05bb5e9337d6ef2299848abc2eb`.  
All local code, backup (`31/31`), bridge (`27/27`), real PG17.12 (`12/12`), and canonical gates (`18/18` uninterrupted) **PASSED**. The remaining blockers below are **hosted / operational / policy / human acceptance items only**.

| # | Item | Status | Required Action |
|---|---|---|---|
| B-1 | **Unattended Google Drive backup auth** | **BLOCKED (infra)** | Task Scheduler lacks `agy-plugin-cli` shim; standalone `gdrive.cmd` not logged in. Configure unattended auth & verify live 6h run |
| B-2 | **External backup failure webhook** | **BLOCKED (config)** | `BABIN_BACKUP_ALERT_WEBHOOK` unset in env and `.env.local` (delivery logic tested locally in `backup-hardening.test.mjs`) |
| B-3 | **Physical independent Mac restore** | **BLOCKED (host)** | Execute restore verification on physical Mac host (AEAD & off-Windows key escrow verified) |
| B-4 | **Hosted Auth boundary enforcement (`UAT23-01/02`)** | **PENDING DEPLOYMENT** | Deploy `auth-login-gate` Edge Function & disable direct GoTrue `/auth/v1/token` password grant (or Owner-approved alternative) |
| B-5 | **Staging/live migration reconciliation** | **PENDING READ-ONLY CHECK** | Reconcile `0260`/`0261`, Batch 2/3, and `0305` service-only processor without applying migrations |
| B-6 | **Auth/Edge offline vault export** | **PARTIAL** | Repo inventory exact; verify live values stored in Owner offline vault |
| B-7 | **Nine-role practical staff acceptance (#719 / #496)** | **OPEN (0/9 last reported)** | Execute synthetic hosted positive/negative acceptance with request IDs & timestamps |
| B-8 | **Live Booqable Bridge Apps Script (15 change types)** | **OPEN** | Recover live Apps Script source, triggers, and reconcile against Booqable |
| B-9 | **Online payments & public launch (`PORT-01..04`)** | **HELD DISABLED** | Keep disabled until webhook source, provider signature, replay, Turnstile, and cancel/allocation race pass |
| B-10 | **Owner policy decisions** | **OPEN** | Confirm `Manager`/`Accounts` branch scope (B-1), `INV-04` 6h freshness threshold, `BRG-05` 1-paisa tolerance, `FIN-12` TDS rates (accountant), `WH-04` collector ID, `expenses.payment_method` structured column |
| B-11 | **Hosted CI push/dispatch** | **AWAITING OWNER APPROVAL** | No push/merge performed; request Owner approval before pushing `rc25/final-consolidation-20261225` |
