# AGENT-06 — Scheduled Execution & Monitoring Evidence

- **Date:** December 25, 2026
- **Host:** `DESKTOP-99FC3AO` (Windows 11 Pro)
- **Candidate SHA:** `749ff694a7f07ae1ea85c37be5a98a7b6a1099a9` (`rc24/backup-integration-fix`)

---

## 1. Windows Task Scheduler Inventory (Reconciled)

| Task Name | State | Account | Schedule | LastRun (NPT) | LastTaskResult |
|---|---|---|---|---|---|
| `BabinRentalsOS-DBBackup-Regular-6h` | `Ready` | `use` (Interactive) | Every 6h (next `12/25/2026 6:00 PM`) | `12/25/2026 12:00:01 PM` | **`1` (FAILED)** |
| `BabinRentalsOS-DBBackup-Daily` | `Ready` | `use` (Interactive) | Daily `03:00 AM` | Never (`1999-11-30`) | `267011` (`SCHED_S_TASK_HAS_NOT_RUN_YET`) |
| `BabinRentalsOS-DBBackup-Weekly` | `Ready` | `use` (Interactive) | Weekly Sun `03:30 AM` | Never (`1999-11-30`) | `267011` |
| `BabinRentalsOS-DBBackup-Monthly` | `Ready` | `use` (Interactive) | Monthly 1st `04:00 AM` | Never (`1999-11-30`) | `267011` |
| `BabinRentals-DB-Backup-6H` *(legacy duplicate)* | `Disabled` | `use` | Archived | Never (`1999-11-30`) | `267011` |
| `BabinRentals-OS-AutoSync` | `Disabled` | `use` | Archived | `10/21/2026 11:28:01 PM` | `0` |

---

## 2. Execution Log Reconciliation (`BabinRentalsOS-DBBackup-Regular-6h` & Manual Runs)

| Timestamp (NPT) | Run ID / Log File | Trigger Type | Outcome | Root Cause / Details |
|---|---|---|---|---|
| `10:02:55` | `backup_aead_regular_2026-12-25T04-17-42Z.log` (`PID 2108`) | Manual / Pre-fix | **FAIL** | `spawnSync powershell.exe ETIMEDOUT`; `pg_dump` exit `-1`; alert JSON written. |
| `10:44:46` | `backup_aead_regular_2026-12-25T04-59-42Z.log` (`PID 9360`) | Manual (local-only) | **PASS** | `pg_dump + pg_dumpall` (151.92s), AEAD encrypted, secondary mirror SHA-256 verified (prior to Google Drive upload wiring). |
| `12:00:04` | `backup_aead_regular_2026-12-25T06-15-04Z.log` (`PID 24632`) | **Scheduled (`12:00 PM` trigger)** | **FAIL (exit `1`)** | Local dump (118.5s), AEAD encryption, and secondary mirror verification **succeeded**, **but** Google Drive upload failed: `no credentials found: run 'gdrive auth login' to log in, or set GCLI_ACCESS_TOKEN`. Wrote `D:\BabinDatabaseBackups\logs\alerts\failure_regular_2026-12-25T06-15-04Z.json`. |
| `13:31:55` | `backup_aead_regular_2026-12-25T07-46-55Z.log` (`PID 24172`) | `-DryRun` | **PASS** | Atomic lock + NTFS staging ACLs + retention disabled verified. |
| `13:33:39` | `backup_aead_regular_2026-12-25T07-48-39Z.log` (`PID 27636`) | `-SimulateFailure` | **PASS (Alert)** | Wrote `failure_regular_2026-12-25T07-48-39Z.json`. |

---

## 3. Verification Results (Honest Scope)

| Check | Status | Notes |
|---|---|---|
| **4 canonical tasks registered, 0 active duplicates** | **PASS** | Legacy `BabinRentals-DB-Backup-6H` is `Disabled`. |
| **Backup freshness monitor (`check-backup-freshness.ps1`)** | **PASS** | `-Tier daily -MaxAgeHours 24` returned `HEALTHY` (`2026-12-25T03-00-06Z`, `0.36h`, `mismatches: []`). |
| **Failure alert JSON generation** | **PASS** | Verified on both `-SimulateFailure` and the real 12:00 PM scheduled failure. |
| **Live scheduled backup end-to-end (incl. Google Drive upload)** | **FAIL / BLOCKED** | `BabinRentalsOS-DBBackup-Regular-6h` failed at `12:00 PM` (`LastTaskResult = 1`) because Antigravity's `agy-plugin-cli` shim is not present in Task Scheduler; standalone `C:\Users\use\.gemini\antigravity\bin\gdrive.cmd` reports `Authentication Status: Not logged in`. `Daily`/`Weekly`/`Monthly` have not run yet (`267011`). |
| **External alert delivery (webhook/email)** | **BLOCKED** | `BABIN_BACKUP_ALERT_WEBHOOK` is unset in both environment and `.env.local` (`ENV_LOCAL_HAS_WEBHOOK=False`). Local alert JSON (`failure_regular_2026-12-25T07-48-39Z.json`) verified; external delivery requires Owner-approved webhook. |
