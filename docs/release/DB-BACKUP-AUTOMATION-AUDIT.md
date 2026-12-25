# DB — Automated Backup Safety Audit (`FIX-06`)

- **Date:** 2026-12-25
- **Audited Script (Repo):** `scripts/db-backup-auto.ps1` (SHA-256: `5EDE2D9B5E0EA5AE0DCE89870E87B51CBDA222E0E8928563315FD0A4DC77F287`)
- **Registered Scheduled Task:** `BabinRentals-DB-Backup-6H` (State: `Ready`, Principal: `use`, Action: `pwsh.exe -NoProfile -ExecutionPolicy Bypass -File D:\BabinDatabaseBackups\scripts\babin-db-backup.ps1`)
- **Scheduled Script SHA-256:** `FDAC60D1F7CF3991DF54D997F0F0DE8B66C50B6ECC9D83F88915341FB1F9FE91`
- **Safe Dry-Run Result:** **PASS** (`Disk D: free = 118.3 GB`, `Disk C: free = 38.1 GB`, exit code `0`, no writes to production or backups).

## 1. Verification Matrix

| Control | Status | Evidence / Finding |
| :--- | :--- | :--- |
| Production DB identity | **PASS** | Reads `SUPABASE_DB_URL` from `.env.local` (never logged); targets `sxguwvgoserhdolewibb`. |
| Actual scheduled task execution | **FAIL / NOT YET RUN** | `LastRunTime: 11/30/1999`, `LastTaskResult: 267011` (`SCHED_S_TASK_HAS_NOT_RUN`), `NextRunTime: 2026-12-25 12:00:00 PM`. |
| Script consistency (repo vs task) | **FAIL (DRIFT)** | `D:\BabinDatabaseBackups\scripts\babin-db-backup.ps1` SHA-256 differs from `scripts/db-backup-auto.ps1`. |
| Unattended authentication | **WARN** | Uses DPAPI `CurrentUser` (`use`); requires user profile loaded and `.env.local` readable. |
| Atomic backup locking | **WARN** | Uses `Test-Path` + `Set-Content` (TOCTOU race); should use `[System.IO.File]::Open(..., FileMode.CreateNew)` atomic lock. |
| Safe interrupted backup handling | **PASS** | `try/finally` removes lock; stale lock auto-recovers after 2h; timestamped directories prevent overwriting prior backups. |
| Disk-space safeguards | **PASS** | Enforces `>= 5 GB` free on both `D:` (`118.3 GB`) and `C:` (`38.1 GB`). |
| Encryption & checksums | **WARN** | Generates SHA-256 for raw & `.enc`, but uses AES-256-CBC + DPAPI `CurrentUser` (see `DB-PORTABLE-RECOVERY.md`). |
| Off-machine sync | **GAP** | Script mirrors `D:` → `C:` only; Google Drive sync is not automated in the script. |
| Failure notifications | **GAP** | Logs to `D:\BabinDatabaseBackups\logs\` and throws, but sends no email/webhook alert on failure. |
| Retention & prior-backup protection | **PASS** | Retention only scans `$root\$Tier` subfolders; never touches `prior-backups/` or dated root backups. |

## 2. Actions Taken

- Executed safe `-DryRun` only.
- Did **not** activate additional scheduled jobs, automatic deletion, or external uploads (owner approval required).
