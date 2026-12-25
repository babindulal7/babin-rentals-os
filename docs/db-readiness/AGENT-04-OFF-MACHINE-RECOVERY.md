# AGENT-04 — Portable Off-Machine Recovery Assessment

**Date:** December 25, 2026

---

## 1. Current Off-Machine Status & Critical Findings

1. **Same-Machine Mirrors Are Insufficient:** Copying backups between `D:` and `C:` on the same Windows laptop protects against single-partition failure, **not** laptop theft, motherboard/PSU failure, ransomware, or OS corruption.
2. **F: Drive Reliability Warning:** `F:\BabinDatabaseBackups\` has a reported history of data loss and must **never** be treated as a sole or authoritative backup copy.
3. **PORTABLE AEAD ENCRYPTION IMPLEMENTED (DPAPI DEFECT RESOLVED):**
   - Implemented `scripts/backup-crypto.mjs` using cross-platform Node.js `crypto` (**AES-256-GCM + scrypt**, format `BABINAEAD1`).
   - Recovery key stored separately in `C:\Users\use\BabinBackupKeys\recovery.key` — **never** uploaded to Google Drive and **never** committed to GitHub.
   - `scripts/db-backup-proposed.ps1` uploads **only** `.enc` files + `SHA256SUMS.txt` + `manifest.json` (zero plaintext, zero keys).
4. **Google Drive Off-Machine Restore Drill PASSED (`2026-12-25T02-29-23Z`):**
   - Downloaded `.enc` artifacts from Google Drive (`1W1Oh8KfVWMr1mYESLz53sssDgUpWRBd1`), verified SHA-256 checksums, decrypted with separate key, and restored into `babin_offmachine_drill_20261225` in **`23.49s`**.
   - **Mac Secondary Destination:** Portable AEAD format is Mac-ready (`node scripts/backup-crypto.mjs decrypt`); physical Mac-side restore execution awaits Mac host access.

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
