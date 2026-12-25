# AGENT-06 — Scheduled Execution & Monitoring Evidence

- **Date:** December 25, 2026
- **Host:** `DESKTOP-99FC3AO` (Windows 11 Pro)

---

## 1. Windows Task Scheduler Inventory

| Task Name | State | Account | Schedule | LastRun | LastTaskResult |
|---|---|---|---|---|---|
| `BabinRentalsOS-DBBackup-Regular-6h` | `Ready` | `use` (Interactive) | Every 6h (next `12/25/2026 12:00 PM`) | Never (`1999-11-30`) | `267011` (`SCHED_S_TASK_HAS_NOT_RUN_YET`) |
| `BabinRentalsOS-DBBackup-Daily` | `Ready` | `use` (Interactive) | Daily `03:00 AM` | Never (`1999-11-30`) | `267011` |
| `BabinRentalsOS-DBBackup-Weekly` | `Ready` | `use` (Interactive) | Weekly Sun `03:30 AM` | Never (`1999-11-30`) | `267011` |
| `BabinRentalsOS-DBBackup-Monthly` | `Ready` | `use` (Interactive) | Monthly 1st `04:00 AM` | Never (`1999-11-30`) | `267011` |
| `BabinRentals-DB-Backup-6H` *(legacy duplicate)* | `Disabled` | `use` | Archived | — | — |

---

## 2. Verification Results (Honest Scope)

| Check | Result | Notes |
|---|---|---|
| **4 canonical tasks registered, 0 active duplicates** | **PASS** | Legacy `BabinRentals-DB-Backup-6H` is `Disabled`. |
| **Canonical script `-DryRun` execution** | **PASS** | `db-backup-auto.ps1 -Tier regular -DryRun` exited `0` (atomic lock + NTFS staging ACLs + retention disabled). |
| **Backup freshness monitor (`check-backup-freshness.ps1`)** | **PASS** | `-Tier daily -MaxAgeHours 24` returned `HEALTHY` (`latestRun: 2026-12-25T03-00-06Z`, `ageHours: 0.36`, `mismatches: []`); added `regular` tier support. |
| **Failure alert JSON generation (`-SimulateFailure`)** | **PASS** | Verified `D:\BabinDatabaseBackups\logs\alerts\failure_regular_*.json` written on failure. |
| **Live Task Scheduler execution** | **PENDING (Owner)** | `LastTaskResult = 267011` — no scheduled task has executed live yet. Requires `BABIN_BACKUP_RECOVERY_KEY` in `.env.local` / user env and Owner sign-off to trigger first live scheduled run. |
| **External notification delivery (email/webhook)** | **BLOCKED (Owner)** | `BABIN_BACKUP_ALERT_WEBHOOK` is not yet configured; local alert JSON + Event Log fallback only. |
