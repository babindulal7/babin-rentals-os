# AGENT-04 — Backup Inventory

**Date:** December 25, 2026  
**Agent:** AGENT-04 (Database Backup, Recovery & Migration Readiness)  
**Branch:** `infra/agent-04-database-readiness`  
**Hold Status:** **DB-READINESS-01 hold respected** — held files were inspected for existence, size, and filesystem timestamps only (not opened, hashed, copied, or restored by AGENT-04).

---

## 1. Preserved Prior Backups (Metadata Verified Only)

| File | Location | Exists | Size (bytes) | Creation Time (UTC) | Last Write Time (UTC) | Reliability / Notes |
|---|---|---|---:|---|---|---|
| `production_backup_2026-12-12T19-47-03-117Z.sql` | `C:\Users\use\Desktop\babin-rentals-os\backups\` | Yes | `25,781,202` | `2026-12-12 19:47:03Z` | `2026-12-12 19:48:55Z` | Matches reported `25,781,202` bytes |
| `production_backup_2026-12-12T19-47-03-117Z.sql` | `F:\BabinDatabaseBackups\production\prior-backups\` | Yes | `25,781,202` | `2026-12-24 00:43:45Z` | `2026-12-12 19:48:55Z` | **F: has reported data-loss history** — treat as potentially unreliable |
| `production_backup_2026-11-06T04-45-29-638Z.sql` | `C:\Users\use\Desktop\babin-rentals-os\backups\` | Yes | `23,497,610` | `2026-11-06 04:45:29Z` | `2026-11-06 04:46:59Z` | Preserved historical dump |
| `production_backup_2026-11-06T04-45-29-638Z.sql` | `F:\BabinDatabaseBackups\production\prior-backups\` | Yes | `23,497,610` | `2026-12-24 00:43:37Z` | `2026-11-06 04:46:59Z` | Preserved copy on F: |
| `production_backup_2026-11-07T10-48-06-238Z.sql` | `C:\Users\use\Desktop\babin-rentals-os\backups\` | Yes | `23,497,610` | `2026-11-07 10:48:06Z` | `2026-11-07 10:49:50Z` | Preserved historical dump |
| `production_backup_2026-11-07T10-48-06-238Z.sql` | `F:\BabinDatabaseBackups\production\prior-backups\` | Yes | `23,497,610` | `2026-12-24 00:43:42Z` | `2026-11-07 10:49:50Z` | Preserved copy on F: |

Quarantined / prior restore-drill directories preserved untouched in `C:\Users\use\Desktop\babin-rentals-os\backups\`:
- `restore-drill-20261213` (last write `2026-12-13 20:32:05Z`)
- `restore-drill-runs` (last write `2026-12-24 01:13:09Z`)

---

## 2. Fresh Production Snapshot (`2026-12-24T22-51-38Z`, Recorded by DB-READINESS-01)

| Artifact | Size (bytes) | `D:\BabinDatabaseBackups\production\2026-12-24T22-51-38Z\` | `C:\Users\use\db-dumps-preserve-20261225\...` (per DB-01) | Google Drive `1W1Oh8KfVWMr1mYESLz53sssDgUpWRBd1` (per DB-01) |
|---|---:|---|---|---|
| `production_backup_2026-12-24T22-51-38Z.dump` | `5,122,945` | Present | Present | Encrypted `.enc` uploaded |
| `production_backup_2026-12-24T22-51-38Z.sql` | `24,674,728` | Present | Present | Encrypted `.enc` uploaded |
| `production_roles_2026-12-24T22-51-38Z.sql` | `6,816` | Present | Present | Encrypted `.enc` uploaded |
| `production_backup_2026-12-24T22-51-38Z.dump.enc` | `5,122,976` | Present | Present | Uploaded (`1K26ukraKgT4qgwP6__zgznYn6IhqdW-c`) |
| `production_backup_2026-12-24T22-51-38Z.sql.enc` | `24,674,752` | Present | Present | Uploaded (`1viC_CjHilxRAUN2RemlaUvuuieAgs2t2`) |
| `production_roles_2026-12-24T22-51-38Z.sql.enc` | `6,848` | Present | Present | Uploaded (`1f-QRYQ-ZhjgHPxaKawWeXbr9LG6Weoof`) |
| `backup_key_2026-12-24T22-51-38Z.dpapi` | `262` | Present | Present | Uploaded (`1OXFHiSuRn0hxXSgXJS68jeKBbE8nMeUR`) |
| `2026-12-24T22-51-38Z.zip` | `35,231,779` | Present (parent dir) | — | — |

---

## 3. Backup Freshness & Key Observations

- **Latest Production Backup Age:** `2026-12-24T22-51-38Z` (~3.5 hours old at 2026-12-25T02:15Z / 08:00 NPT).
- **Off-Machine Encryption Caveat:** `backup_key_2026-12-24T22-51-38Z.dpapi` is protected with Windows DPAPI (`CurrentUser`), which **cannot be decrypted on another machine (e.g., Mac) or a different Windows user**.
- **Automated Tasks:** 5 Windows Task Scheduler backup tasks exist in `Ready` state (`LastRunTime: 1999-11-30`, `LastTaskResult: 267011` — never executed yet), with two overlapping 6-hour tasks (`BabinRentals-DB-Backup-6H` and `BabinRentalsOS-DBBackup-Regular-6h`) both scheduled for 12:00 PM.
