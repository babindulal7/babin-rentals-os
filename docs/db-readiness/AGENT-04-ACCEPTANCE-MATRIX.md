# AGENT-04 — Acceptance Matrix (Updated 2026-12-26)

**Branch:** `infra/agent-04-database-readiness` (PR `#720`)

| Requirement | Status | Evidence / Blocker |
|---|---|---|
| Standalone Google Drive authentication works | **PASS** | `gdrive.exe auth status`: Logged in as `babindulal7@gmail.com`, auto-refresh token present (`token.json`) |
| Scheduled-task identity can access credentials | **PASS** | `BabinRentalsOS-DBBackup-Regular-6h` (`desktop-99fc3ao\use`, Interactive) read `.env.local`, key, and `token.json` unattended |
| Unattended scheduled backup succeeds (`LastTaskResult: 0`) | **PASS** | `2026-12-26 03:04:47 AM` (`2026-12-25T21-19-50Z`), `LastTaskResult: 0`, `130.37s` dump |
| Remote encrypted artifacts & SHA-256 readback verified | **PASS** | All 5 artifacts (`dump.enc`, `roles.sql.enc`, `aead.json`, `manifest.json`, `SHA256SUMS.txt`) verified on Google Drive |
| Local & remote backup freshness healthy (`regular` 6h) | **PASS** | `check-backup-freshness.ps1 -Tier regular -MaxAgeHours 6`: `HEALTHY` (`ageHours: 0.13`, `mismatches: []`) |
| All backup schedules verified (`regular`, `daily`, `weekly`, `monthly`) | **PARTIAL (`regular` + `daily` PASS)** | `regular` (`0`, `0.61h`) & `daily` (`0`, `0.06h`, `2026-12-26T06-48-03Z`) verified `HEALTHY`; `weekly`/`monthly` pending first run |
| Duplicate scheduled task disabled | **PASS** | `BabinRentals-DB-Backup-6H` `State: Disabled` |
| Backup regression suite (`npm run test:backup`) | **PASS** | **31/31 tests** (5/5 suites) pass in `C:\Users\use\worktrees\rc25-final-20261225` |
| External failure notification (`BABIN_BACKUP_ALERT_WEBHOOK`) | **PENDING OWNER** | `Process=False`, `User=False`, `Machine=False`; local JSON + Event Log verified; awaiting Owner webhook URL |
| Independent physical-machine (Mac) restore drill | **BLOCKED** | Mac unreachable from Windows host |
| RC24 migration rehearsal (`1af9d214f`) | **PASS** | `76/76` pending migrations applied cleanly on isolated PG17 (`babin_rc24_rehearsal_1af9d214f`) |
