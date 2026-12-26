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
  - `regular` (6h): **`HEALTHY`** (`ageHours: 0.98`, `2026-12-26T06-15-02Z`, `LastTaskResult: 0`)
  - `daily` (24h): **`HEALTHY`** (`ageHours: 0.43`, `2026-12-26T06-48-03Z`, `LastTaskResult: 0`)
  - `weekly` (168h): **`HEALTHY`** (`ageHours: 0.06`, `2026-12-26T07-10-09Z`, `LastTaskResult: 0`, `124.2s` dump, `5/5` Google Drive SHA-256 download-back verified)
  - `monthly` (744h): **`HEALTHY`** (`ageHours: 0.27`, `2026-12-26T06-57-46Z`, `LastTaskResult: 0`, `124.64s` dump, `5/5` Google Drive SHA-256 download-back verified)

---

## 4. Daily, Weekly & Monthly Repair, Retry Hardening & Logged-Out Status

- **Daily `267014` Root Cause (`2026-12-26 03:00:01 AM`):** No overlap with `Regular-6h` (which ran at `03:04:47 AM`); `Microsoft-Windows-TaskScheduler/Operational` logging was disabled (`IsEnabled: False`); no `backup_aead_daily_*.log` was created.
- **Minimal Repair Applied (Daily, Weekly, Monthly):** Pre-repair XMLs exported to `D:\BabinDatabaseBackups\archived-tasks\`; updated to `<LogonType>InteractiveToken</LogonType>`, `<ExecutionTimeLimit>PT1H</ExecutionTimeLimit>`, `<Priority>4</Priority>`, keeping `WindowsApps\pwsh.exe` and original schedules (`Regular-6h` preserved untouched). Added 3-attempt retry (3s delay) on `gdrive` upload & download-back in `scripts/db-backup-auto.ps1`.
- **Logged-In vs Logged-Out Execution Status (Honest Scope):**
  - `Daily`, `Weekly`, and `Monthly` use `<LogonType>InteractiveToken</LogonType>` — they execute **only while logged in** (will not run when logged out).
  - `Regular-6h` uses `<LogonType>Password</LogonType>`, which supports logged-out execution in principle, **but no genuine logged-out test has been executed yet**. Full logged-out unattended certification is **NOT claimed**.
- **External Alert Webhook (`BABIN_BACKUP_ALERT_WEBHOOK`):** `Process=False`, `User=False`, `Machine=False` (awaiting Owner notification channel approval; local structured JSON + Event Log verified).
- **`npm run test:backup` (`rc25-final-20261225`):** **5/5 suites, 31/31 tests PASS**.
