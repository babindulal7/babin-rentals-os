# AGENT-04 — Owner Approval Package & Remaining Actions

**Date:** December 25, 2026

---

## 1. Automated Backup Activation Package (Awaiting Explicit Owner Approval)

- **Canonical Script Path:** `C:\Users\use\Desktop\babin-rentals-os\scripts\db-backup-auto.ps1`
- **Canonical Scheduled Task Name:** `BabinRentalsOS-DBBackup-Regular-6h` (duplicate `BabinRentals-DB-Backup-6H` disabled)
- **Schedule:** Every **6 hours** (target backup interval: `6 hours`; achievable scheduled RPO: `6 hours` once verified)
- **Expected Storage Usage:** ~`6 MB` per `.dump.enc` + `roles.sql.enc` (~`24 MB/day`, ~`720 MB/month` without retention deletion)
- **Encryption Configuration:** `BABIN-AEAD-V1` (`AES-256-GCM + scrypt` DEK wrapping via `scripts/backup-crypto.mjs`), `BABIN_BACKUP_RECOVERY_KEY` stored separately from backup files
- **Remote Checksum Verification:** Download-back SHA-256 comparison (`verifyRemoteArtifacts`) against `SHA256SUMS.txt`
- **Failure Notification Destination:** `D:\BabinDatabaseBackups\logs\alerts\failure_*.json` + Windows Application Event Log + optional `BABIN_BACKUP_ALERT_WEBHOOK`
- **Retention Deletion:** **DISABLED** (`-EnableRetentionDeletion:$false`)

---

## 2. Remaining Owner Actions

1. **Storage Recovery (`TASK 3` — DONE / `A4-F03` PASS):** Backed up all 7 `evidence` objects (`1,448,204` B; reconciled from earlier `1,441,054` B typo) via `scripts/backup-storage-aead.mjs` (`2026-12-25T07-39-36-460Z`), verified `9/9` Google Drive artifacts via download-back SHA-256, and verified isolated restore (`7/7`).
2. **Off-Windows Recovery Key Escrow (`TASK 5`):** Preserve the existing key in `C:\Users\use\BabinBackupKeys\recovery.key` (`43` chars, SHA-256 prefix `295442327649863C`, **do not rotate**) and store a copy in Owner's off-Windows password manager / hardware vault.
3. **Approve Persistent 6h Schedule (`TASK 4`):** Authorize enabling `BabinRentalsOS-DBBackup-Regular-6h` with `BABIN_BACKUP_RECOVERY_KEY` configured and verify its first live scheduled run + alert delivery.
4. **Independent-Computer / Mac Restore (`Item 6`):** On any independent Windows/Linux/macOS host with PostgreSQL 17 and Node.js: download `.enc` + `SHA256SUMS.txt` from Google Drive (`1W1Oh8KfVWMr1mYESLz53sssDgUpWRBd1`), verify SHA-256, decrypt via `BABIN_BACKUP_RECOVERY_KEY` + `scripts/backup-crypto.mjs`, and restore into isolated PG17.
5. **Hosted CI for RC24 (`1af9d214f`):** Push `rc24/certified-final-20261225` to `origin` and run `gh workflow run ci.yml --ref rc24/certified-final-20261225`.
