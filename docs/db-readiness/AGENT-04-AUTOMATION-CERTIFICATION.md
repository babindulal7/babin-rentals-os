# AGENT-04 — Automation Certification & RPO Analysis (Task 2)

**Date:** December 25, 2026  
**Status:** **PENDING OWNER APPROVAL TO ACTIVATE PERSISTENT 6H JOB**

---

## 1. Scheduled Task State

| Task Name | State | Notes |
|---|---|---|
| `BabinRentals-DB-Backup-6H` | **Disabled** | Duplicate task exported to `D:\BabinDatabaseBackups\archived-tasks\BabinRentals-DB-Backup-6H.xml` & disabled |
| `BabinRentalsOS-DBBackup-Regular-6h` | `Ready` | Legacy DB-READINESS-01 task (uses DPAPI `db-backup-auto.ps1`, `LastRunTime: 1999-11-30`) |
| `BabinRentalsOS-DBBackup-Daily/Weekly/Monthly` | `Ready` | Legacy DB-READINESS-01 tasks |
| **Proposed Hardened 6H Job (`scripts/db-backup-proposed.ps1`)** | **Not Yet Registered** | Awaiting Owner approval to replace legacy DPAPI tasks; retention deletion remains **DISABLED** (`-EnableRetentionDeletion:$false`) |

---

## 2. Actual Achievable RPO vs `< 15 Minute` Misconception

- **Actual Achievable RPO on 6-Hour Schedule:** **`6 hours`** (up to 6 hours of transactions between scheduled `pg_dump` runs can be lost in a sudden total database failure).
- **Why `< 15 minutes` was NOT a scheduled RPO:** The `< 15 min` figure in Phase 4 reflected only the elapsed time immediately after an ad-hoc manual backup, **not** an ongoing scheduled RPO.
- **Is a Shorter RPO Necessary?**
  - **Pre-Launch / Dec 31 Internal Trial:** `6 hours` RPO is acceptable on Supabase Free (low transaction volume; `pg_dump` takes ~2 minutes).
  - **Post-Cutover / Live Financial Operations (Jan 31+):** Running `pg_dump` every 15 minutes over the network is impractical and risks connection/I/O contention. If `< 15 minute` or seconds-level RPO is required for live billing, **Supabase Pro (PITR)** is required (requires Owner plan-upgrade approval).
