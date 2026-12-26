# AGENT-04 — P0 Google Drive Backup Automation Closure

**Date:** December 26, 2026 (Asia/Kathmandu)  
**Canonical Task:** `BabinRentalsOS-DBBackup-Regular-6h` (`desktop-99fc3ao\use`, Interactive)  
**Google Drive Destination:** `1W1Oh8KfVWMr1mYESLz53sssDgUpWRBd1` (`babindulal7@gmail.com`, auto-refresh OAuth token)

---

## 1. Unattended Scheduled Execution Proof (`2026-12-25T21-19-50Z`)

- **Scheduled Run Time:** `2026-12-26 03:04:47 AM` NPT (`PID 496`)
- **Final Task Result:** **`LastTaskResult: 0`** (`State: Ready`, `NextRunTime: 2026-12-26 06:00:00 AM`)
- **Dump Duration:** `130.37s` (`pg_dump` + `pg_dumpall`, credentials via `PG*` env only, ownership/grants preserved)
- **Encryption:** `AES-256-GCM + scrypt` (`BABIN-AEAD-V1`); plaintext staging deleted
- **Secondary Mirror:** Verified via download-back SHA-256 comparison
- **Retention Deletion:** **DISABLED** (`A6-21` policy)
- **Duplicate Schedule (`BabinRentals-DB-Backup-6H`):** **Disabled**

---

## 2. Google Drive Remote SHA-256 Download-Back Verification (`5/5` Artifacts)

| Artifact | Google Drive File ID | Verified Remote SHA-256 |
|---|---|---|
| `production_backup_2026-12-25T21-19-50Z.dump.enc` | `19E93VxBO_W2yDVjHhrmSg0aBej3lkYmd` | `1C47DADE3456D7F25584A0796841B2F85132D3F1EA931F19E43B3FBB85B456DE` |
| `production_roles_2026-12-25T21-19-50Z.sql.enc` | `1J_OqV0--qVy0adTjBdqzP-fs972HdeuF` | `17FA593B823C46DA335548397DF6696F48AEF6A659CB95FCEFB6023ECD86ED60` |
| `backup_key_2026-12-25T21-19-50Z.aead.json` | `1UGyLmFq728L-oA8HrHSHmiLDRP0u8YRg` | `5F292E70BA9CF102E00D8F2F1E1CCE7C012F060D92D51D5CDABA492207028D0B` |
| `manifest.json` | `1MQQfX9fyboVOEZPka0uRXdBXNs5FkLj6` | `004AC20CAA20999B45DF63305688D594117010D701D559552447C0E584B3FD1D` |
| `SHA256SUMS.txt` | `1IaOW0NMOLI6c72HwF5ShgrZOPZXHC42W` | `BDD4F2C7FC11F3A3510BC29FBF0AC7673478284CF0A68740D21C205A3089663B` |

---

## 3. Freshness, Schedules, Alerts & Regression Tests

- **`check-backup-freshness.ps1` (`C:\Users\use\worktrees\rc25-final-20261225`):**
  - `regular` (6h): **`HEALTHY`** (`ageHours: 0.61`, `2026-12-26T06-15-02Z`, `localFreshness: HEALTHY`, `offMachineFreshness: HEALTHY`, `remoteUploadVerified: true`, `mismatches: []`)
  - `daily` (24h): **`HEALTHY`** (`ageHours: 0.06`, `2026-12-26T06-48-03Z`, `LastTaskResult: 0`, `121.52s` dump, `5/5` Google Drive artifacts SHA-256 download-back verified)
  - `weekly` (168h) & `monthly` (744h): **`ALERT`** (no runs yet; scheduled `12/27/2026 3:30 AM` & `1/1/2027 4:00 AM`)

---

## 4. Daily Task Root Cause, Minimal Repair & Weekly/Monthly Verification Plan

- **Daily `267014` Root Cause (`2026-12-26 03:00:01 AM`):** No overlap with `Regular-6h` (which ran at `03:04:47 AM`); `Microsoft-Windows-TaskScheduler/Operational` logging was disabled (`IsEnabled: False`); no `backup_aead_daily_*.log` was created. `BabinRentalsOS-DBBackup-Daily` had `<LogonType>Password</LogonType>` (without `InteractiveToken`), `WindowsApps\pwsh.exe` UWP alias, and no `<ExecutionTimeLimit>PT1H</ExecutionTimeLimit>`.
- **Minimal Repair Applied:** Updated `BabinRentalsOS-DBBackup-Daily` to `<LogonType>InteractiveToken</LogonType>`, `<Command>C:\Users\use\AppData\Local\Microsoft\WindowsApps\pwsh.exe</Command>`, `<ExecutionTimeLimit>PT1H</ExecutionTimeLimit>`, `<Priority>4</Priority>`. Controlled run at `12:33:01 PM` (`PID 17272`, `2026-12-26T06-48-03Z`) exited **`0`** (`12:35:39 PM`), verifying all 5 Google Drive artifacts (`18PpMRKxS9gyLy8T8nMMQtNstB2pqAc3Q`, `1_7R5jUnIbzggR83lmt_QAKRg689-tZI_`, `1o1UwO9v7hiPnoryaXMro2wX0GPKUlQSv`, `1aa_phU-Ld47RCEGduPEhKhLUyd8w6j0o`, `1oKz92IOYqdGBoo3Fd1f8vskvJEIHbq0U`).
- **Non-Destructive First-Run Verification Plan (`Weekly` & `Monthly`):**
  1. Both `BabinRentalsOS-DBBackup-Weekly` (Sunday `3:30 AM`) and `BabinRentalsOS-DBBackup-Monthly` (1st `4:00 AM`) still carry `<LogonType>Password</LogonType>` and lack `<ExecutionTimeLimit>PT1H</ExecutionTimeLimit>` / `<Priority>4</Priority>`.
  2. Before first run, apply the same minimal XML alignment (`InteractiveToken`, `ExecutionTimeLimit PT1H`, `Priority 4`), confirm `NO LOCK` and `Regular-6h` `Ready`, run `-DryRun`, then execute one controlled run per tier and verify `LastTaskResult: 0`, `5/5` Google Drive SHA-256 download-back, and `check-backup-freshness.ps1` (`weekly` `168h` / `monthly` `744h`) `HEALTHY`.
- **External Alert Webhook (`BABIN_BACKUP_ALERT_WEBHOOK`):** `Process=False`, `User=False`, `Machine=False` (awaiting Owner notification channel approval; local structured JSON + Event Log verified).
- **`npm run test:backup` (`rc25-final-20261225`):** **5/5 suites, 31/31 tests PASS**.
