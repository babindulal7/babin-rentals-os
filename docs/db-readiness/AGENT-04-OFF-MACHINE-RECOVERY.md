# AGENT-04 — Portable Off-Machine Recovery Assessment

**Date:** December 25, 2026

---

## 1. Current Off-Machine Status & Critical Findings

1. **Same-Machine Mirrors Are Insufficient:** Copying backups between `D:` and `C:` on the same Windows laptop protects against single-partition failure, **not** laptop theft, motherboard/PSU failure, ransomware, or OS corruption.
2. **F: Drive Reliability Warning:** `F:\BabinDatabaseBackups\` has a reported history of data loss and must **never** be treated as a sole or authoritative backup copy.
3. **CRITICAL ENCRYPTION PORTABILITY DEFECT (DPAPI):**
   - `scripts/db-backup-auto.ps1` and `D:\BabinDatabaseBackups\scripts\babin-db-backup.ps1` wrap the AES-256 backup key using `ProtectedData::Protect(..., CurrentUser)` (`backup_key_*.dpapi`).
   - Although encrypted `.enc` files and `backup_key_2026-12-24T22-51-38Z.dpapi` were uploaded to Google Drive (`1W1Oh8KfVWMr1mYESLz53sssDgUpWRBd1`), **a `.dpapi` file CANNOT be decrypted on a Mac, Linux, or any other Windows machine/user!**
   - If the primary Windows laptop is lost, the Google Drive `.enc` backups are **unrecoverable**.
4. **Off-Machine Restore Not Executed:** No restore drill has been executed from the Google Drive copy or on the Mac. Therefore, **DEC-UAT2-10 requirement #2 remains OPEN**.

---

## 2. Proposed Off-Machine Destinations (Pending Owner Selection)

| Option | Pros | Cons |
|---|---|---|
| **A. Trusted Mac Computer (Recommended for independent PG17 verification)** | Physically separate hardware; can run native PG17 `pg_restore` independently | Requires portable key encryption (e.g. `age` / OpenSSL PBKDF2 passphrase) |
| **B. Encrypted External SSD (BitLocker / VeraCrypt, stored separately)** | Fast local restore, zero cloud egress | Requires physical discipline (rotation/off-site storage) |
| **C. Authorized Cloud Storage (Google Drive / Cloudflare R2)** | Automatic off-site durability | Requires portable client-side encryption **without** DPAPI coupling |

---

## 3. Integrity Manifest Schema (Required for Every Off-Machine Copy)

Every off-machine backup transfer must record:
- `backup_filename`
- `creation_timestamp_utc`
- `file_size_bytes`
- `sha256_checksum` (verified to match source before & after transfer)
- `database_version` (e.g. `PostgreSQL 17.6`)
- `backup_format` (`custom` / `plain` / `roles-only`)
- `encryption_status` (e.g. `AES-256-CBC + portable passphrase/age`, **NOT** DPAPI-only)
- `storage_destination`
- `verification_status` (`CHECKSUM_VERIFIED` / `RESTORE_VERIFIED`)
