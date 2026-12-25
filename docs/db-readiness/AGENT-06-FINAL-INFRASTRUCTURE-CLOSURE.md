# AGENT-06 — Final Infrastructure Closure Report

- **Date:** December 25, 2026
- **Preserved Certified Commit:** `725373daafcc526f6c6b288bcbd72495a28b12c2` (`audit/agent-06-final-cert-20261225`)
- **Restrictions Honored:** Zero production writes, zero exposed credentials, zero backup deletion, no unauthorized key rotation, no competing migrations, no merge/deploy.

---

## 1. Closure Checklist & Exact Evidence

| # | Task | Status | Exact Evidence |
|---|---|---|---|
| 1 | Coordinate authorized disposable PG 17.12 access | **DONE** | Disposable local PostgreSQL 17.12 clusters on `127.0.0.1:55488` / `55489` (and `55487` per `setup-pickup-race-cluster.mjs`), isolated in `%TEMP%` and dropped cleanly in `finally{}`. |
| 2 | Multi-session financial & auth concurrency tests | **DONE** | `scripts/test-rc24-owner-concurrency-pg17.mjs` (**5/5 PASS**: Owner activation, promotion, deactivation, >= 50k purchase self-approval) + `scripts/test-rc24-financial-auth-concurrency-pg17.mjs` (**4/4 PASS**: concurrent full-balance payment `GATE:gate.payment.over_invoice`, concurrent `record_security_deposit` `GATE:gate.deposit.over_required`, concurrent `Released` deposit refund `GATE:gate.deposit.over_release`, deactivated Manager refused purchase approval `rowCount=0, status=Submitted`). |
| 3 | Unattended scheduled Google Drive backup under scheduled-task identity | **BLOCKED (Auth)** | `BabinRentalsOS-DBBackup-Regular-6h` (`State=Ready`, `Principal.UserId=use`) ran at `12:00:04` (`backup_aead_regular_2026-12-25T06-15-04Z.log`) and `18:00:01` (`LastResult=267014`). Local `pg_dump` + `BABIN-AEAD-V1` + secondary mirror SHA-256 succeeded in `123s`, but `gdrive mutate upload` failed in non-interactive Task Scheduler context: `ERROR: no credentials found: run 'gdrive auth login' to log in, or set GCLI_ACCESS_TOKEN`. Requires Owner to configure persistent `gdrive` auth / `GCLI_ACCESS_TOKEN` for the scheduled-task user. |
| 4 | Encrypted upload & remote SHA-256 readback | **DONE** | Downloaded all `9/9` artifacts from Google Drive `1W1Oh8KfVWMr1mYESLz53sssDgUpWRBd1` via `gdrive readonly download` in interactive session; all `9/9` SHA-256 digests matched local `D:\BabinDatabaseBackups\storage-aead\2026-12-25T07-39-36-460Z\` (`storage_key.aead.json`: `A1060A17FF8E0A47A80C3B66506D206274AF25507E2416D3BF4EF3B88F5F099D`, `storage-manifest.json`: `97C604646F9DDE98259FB943612FFDE820A438006F6D930BC03A88A1E558047A`, plus all `7` `.enc` files). |
| 5 | Configure Owner-approved external backup failure notification channel | **BLOCKED (Owner Input)** | `BABIN_BACKUP_ALERT_WEBHOOK` is unset in both User and Process environments. Requires Owner-approved webhook URL (Slack/Discord/Teams/PagerDuty/email relay). |
| 6 | Demonstrate actual external notification delivery | **BLOCKED (Depends on #5)** | Local alert JSON (`D:\BabinDatabaseBackups\logs\alerts\failure_regular_2026-12-25T07-48-39Z.json`) verified via `-SimulateFailure`; live external HTTP delivery awaits `BABIN_BACKUP_ALERT_WEBHOOK` from #5. |
| 7 | Offline Auth configuration & Edge secret recovery inventory | **DONE** | Verified all `8` Edge Functions (`calendar-feed`, `client-unsubscribe`, `morning-digest`, `pay-init`, `pay-verify`, `push-send`, `rider-link`, `send-email`) use `5` env/secret names (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`, `ALLOWED_ORIGINS`, `RESEND_API_KEY`). Auth Dashboard config (Site URL, Redirect URLs, min password length `8`, SMTP, JWT secret, TOTP/MFA) documented in `AGENT-04-AUTH-EDGE-RECOVERY-INVENTORY.md` (not in `pg_dump`). |
| 8 | Document two stale plaintext dumps, sensitivity, & safe cleanup procedure | **DONE (Awaiting Owner Approval)** | Documented in §2 below; not deleted per zero-deletion restriction. |
| 9 | Prepare independent Mac restoration instructions | **DONE (Exec Blocked)** | Written in `docs/db-readiness/AGENT-06-MAC-RESTORE-RUNBOOK.md`; execution awaits reachable macOS host. |
| 10 | Reconcile certification evidence with RC25/integration | **DONE** | Reconciled in `AGENT-06-RC24-RECONCILIATION.md` and this closure report; no `rc25` remote branch exists yet (`725373da` + `test-rc24-financial-auth-concurrency-pg17.mjs` is the latest consolidated local state). |
| 11 | Verify final unified SHA through 18 canonical gates & hosted CI | **PASS (Local `725373da`) / PENDING (Hosted CI)** | `725373da` passed `18/18` canonical gates (`46m 11s`). Hosted CI on `725373da`/new closure commit awaits Owner-authorized push/dispatch. |

---

## 2. Stale Plaintext Dumps — Sensitivity & Safe Cleanup Procedure

Two stale plaintext PostgreSQL dump files remain on NTFS inside `C:\Users\use\AppData\Local\BabinBackupStaging\` (ACL-restricted to `NT AUTHORITY\SYSTEM` and `DESKTOP-99FC3AO\use`):
1. `C:\Users\use\AppData\Local\BabinBackupStaging\2026-12-25T04-26-05Z\production_backup_2026-12-25T04-26-05Z.dump` — **`3,764,039` bytes** (aborted/incomplete run from `10:12 AM`).
2. `C:\Users\use\AppData\Local\BabinBackupStaging\2026-12-25T04-54-35Z\production_backup_2026-12-25T04-54-35Z.dump` — **`0` bytes** (aborted run from `10:41 AM`).

- **Sensitivity:** `2026-12-25T04-26-05Z\production_backup_2026-12-25T04-26-05Z.dump` is an **unencrypted** partial `pg_dump` custom archive containing schema, table metadata, and any dumped rows prior to abort. Although NTFS ACLs restrict it to the local user and `SYSTEM`, unencrypted plaintext dumps violate `A6-19` cleanup policy.
- **Safe Cleanup Procedure (Execute ONLY After Explicit Owner Approval):**
  ```powershell
  # 1. Confirm newer complete encrypted daily/regular backups exist first:
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\check-backup-freshness.ps1
  # 2. Remove only the two aborted staging subdirectories (never touch D:\BabinDatabaseBackups):
  Remove-Item -Recurse -Force "C:\Users\use\AppData\Local\BabinBackupStaging\2026-12-25T04-26-05Z"
  Remove-Item -Recurse -Force "C:\Users\use\AppData\Local\BabinBackupStaging\2026-12-25T04-54-35Z"
  # 3. Verify 0 plaintext files remain in BabinBackupStaging:
  Get-ChildItem "$env:LOCALAPPDATA\BabinBackupStaging" -Recurse -File
  ```
