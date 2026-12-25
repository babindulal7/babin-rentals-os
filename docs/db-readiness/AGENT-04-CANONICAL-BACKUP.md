# AGENT-04 — Canonical Backup Implementation

**Date:** December 25, 2026

---

## 1. Single Canonical Production Backup System

To eliminate competing backup scripts, PR `#720` standardizes on **one** canonical production backup pipeline:

| Role | Canonical File | Status |
|---|---|---|
| **Production DB Backup Script** | `scripts/db-backup-auto.ps1` | **Canonical** (replaces retired `db-backup-proposed.ps1`) |
| **Portable AEAD Crypto Engine** | `scripts/backup-crypto.mjs` | **Canonical** (`BABIN-AEAD-V1`, AES-256-GCM + scrypt DEK wrapping) |
| **Storage AEAD Backup Script** | `scripts/backup-storage-aead.mjs` | **Canonical** (updated to use `BABIN-AEAD-V1` from `backup-crypto.mjs`) |
| **Freshness & Checksum Monitor** | `scripts/check-backup-freshness.ps1` | **Canonical** |
| **Backup Verification Tests** | `npm run test:backup` (`21/21` tests) | **Canonical** |

- **Retired:** `scripts/db-backup-proposed.ps1` was removed from PR `#720` so there is zero script duplication.
- **Scheduled Task Compatibility:** Existing `BabinRentalsOS-DBBackup-Regular-6h` (and `Daily`/`Weekly`/`Monthly`) already invoke `scripts/db-backup-auto.ps1`. Duplicate `BabinRentals-DB-Backup-6H` remains **Disabled**.
- **Existing Backup Compatibility:** Prior `2026-12-12T19-47-03-117Z.sql` and `2026-12-25T03-00-06Z` backups remain preserved untouched.
