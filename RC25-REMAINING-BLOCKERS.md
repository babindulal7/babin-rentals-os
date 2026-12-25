# RC25 — Remaining Blockers (2026-12-26)

Certified local code SHA: `b678d480a267a05bb5e9337d6ef2299848abc2eb`.  
All local code, backup (`31/31`), bridge (`27/27`), real PG17.12 (`12/12`), and canonical gates (`18/18` uninterrupted) **PASSED**. The remaining blockers below are **hosted / operational / policy / human acceptance items only**.

| # | Item | Status | Required Action |
|---|---|---|---|
| B-1 | **Scheduled Task unattended execution** | **BLOCKED (Owner Windows password)** | Standalone `gdrive.exe` OAuth is **VERIFIED (`Logged in`, `babindulal7@gmail.com`, auto-refresh enabled)** and `2026-12-25T20-25-02Z` regular AEAD backup + 5/5 remote SHA-256 readback passed (`HEALTHY`). Remaining step: Owner enters Windows password in `taskschd.msc` (`LogonType: Password`, "Run whether user is logged on or not") for all 4 `BabinRentalsOS-DBBackup-*` tasks and verifies `LastTaskResult = 0` |
| B-2 | **External backup failure webhook** | **BLOCKED (config)** | `BABIN_BACKUP_ALERT_WEBHOOK` unset in env and `.env.local` (delivery logic tested locally in `backup-hardening.test.mjs`) |
| B-3 | **Physical independent Mac restore** | **BLOCKED (host)** | Execute restore verification on physical Mac host (AEAD & off-Windows key escrow verified) |
| B-4 | **Hosted Auth boundary enforcement (`UAT23-01/02`)** | **PENDING DEPLOYMENT** | Deploy `auth-login-gate` Edge Function, disable direct GoTrue `/auth/v1/token` password grant (or Owner-approved alternative), and verify hosted Auth dashboard matches **`DEC-UAT2-8`** (`minimum_password_length = 8`, `lower_upper_letters_digits_symbols`, no periodic expiry) |
| B-5 | **Staging/live migration reconciliation** | **PENDING READ-ONLY CHECK** | Reconcile `0260`/`0261`, Batch 2/3, and `0305` service-only processor without applying migrations |
| B-6 | **Auth/Edge offline vault export** | **PARTIAL** | Repo inventory exact; verify live values stored in Owner offline vault |
| B-7 | **Nine-role practical staff acceptance (#719 / #496)** | **OPEN (0/9 last reported)** | Execute synthetic hosted positive/negative acceptance with request IDs & timestamps |
| B-8 | **Live Booqable Bridge Apps Script (15 change types)** | **OPEN** | Recover live Apps Script source, triggers, and reconcile against Booqable |
| B-9 | **Online payments & public launch (`PORT-01..04`)** | **HELD DISABLED** | Keep disabled until webhook source, provider signature, replay, Turnstile, and cancel/allocation race pass |
| B-10 | **Owner policy decisions** | **OPEN** | Confirm `Manager`/`Accounts` branch scope (B-1), `INV-04` 6h freshness threshold, `BRG-05` 1-paisa tolerance, `FIN-12` TDS rates (accountant), `WH-04` collector ID, `expenses.payment_method` structured column, and final hosted password-length parity (`DOC-OD-12` 12-char vs `DEC-UAT2-8` 8-char) |
| B-11 | **Hosted CI push/dispatch** | **APPROVED & IN PROGRESS** | Owner-approved push of `rc25/final-consolidation-20261225` to Draft PR #724 and dispatch of Mac `Standard CI` + Windows PG17 CI (no merge/deploy) |
