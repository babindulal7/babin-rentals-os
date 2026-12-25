# AGENT-04 — Recovery Key Safety Verification (Task 6)

**Date:** December 25, 2026

---

## 1. Key Storage & Access Controls

- **Local Key Path:** `C:\Users\use\BabinBackupKeys\recovery.key` (stored **separately** from `D:\BabinDatabaseBackups\` and **never** uploaded to Google Drive or committed to GitHub).
- **Windows ACLs Verified (`icacls`):** `DESKTOP-99FC3AO\use:(R,W)` only (inheritance disabled).
- **Encryption Format:** `BABINAEAD1` (`AES-256-GCM` authenticated encryption + `scrypt` `N=16384, r=8, p=1`, 32B random salt, 12B random IV, 16B GCM auth tag).

---

## 2. Non-Exposing Key Recovery Test (PASSED)

- Tested decryption via environment variable `BABIN_BACKUP_KEY` (loaded from `recovery.key` in memory, immediately cleared, zero key material printed) against `production_roles_2026-12-25T03-00-06Z.sql.enc`:
  - Output SHA-256: `4756DA863C73078016FB8B8CD95FF7A74C4FFDC49B4F2005ABDC99789FA58A15` (exact match).

---

## 3. Off-Windows Recovery Key Escrow & Independent Recovery Verification

- **Accessibility & ACL Verification (Dec 25, 2026):**
  - `C:\Users\use\BabinBackupKeys\recovery.key` preserved without rotation (`exists=True`, `44` bytes / `43` trimmed chars, SHA-256 prefix `295442327649863C`).
  - Windows ACLs (`icacls`): `DESKTOP-99FC3AO\use:(R,W)` only.
  - Verified against both `BABINAEAD1` (`production_roles_2026-12-25T03-00-06Z.sql.enc`) and `BABIN-AEAD-V1` (`storage_key.aead.json` + `7` `evidence` objects, `1,448,204` bytes).
- **Owner Escrow Confirmation (Dec 25, 2026 — RECORDED):**
  - Owner confirmed off-Windows recovery key escrow is complete (stored independently off-Windows; key preserved without rotation, never requested or exposed in chat or Git).
- **Independent Portable Recovery Verification (Zero DPAPI):**
  - Downloaded `production_roles_2026-12-25T03-00-06Z.sql.enc` (`1RyA7N2kXUUbFX4wkV9MwNpb6EUqVSbzi`) from Google Drive into a clean temporary directory, auto-detected `BABINAEAD1`, decrypted via `scripts/backup-crypto.mjs` using `BABIN_BACKUP_RECOVERY_KEY` only (zero DPAPI), verified SHA-256 `4756DA863C73078016FB8B8CD95FF7A74C4FFDC49B4F2005ABDC99789FA58A15`, and deleted temporary files.
  - Physical Mac-host execution remains pending physical Mac access (portable Node.js + PG17 procedure verified).
