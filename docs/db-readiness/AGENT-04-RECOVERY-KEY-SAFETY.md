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

## 3. Off-Windows Recovery Key Escrow & Verification

- **Accessibility & ACL Verification (Dec 25, 2026):**
  - `C:\Users\use\BabinBackupKeys\recovery.key` preserved without rotation (`exists=True`, `44` bytes / `43` trimmed chars, SHA-256 prefix `295442327649863C`).
  - Windows ACLs (`icacls`): `DESKTOP-99FC3AO\use:(R,W)` only.
  - Verified against both `BABINAEAD1` (`production_roles_2026-12-25T03-00-06Z.sql.enc`) and `BABIN-AEAD-V1` (`storage_key.aead.json` + `7` `evidence` objects, `1,448,204` bytes).
- **Windows Disk Failure Risk (Owner Action):**
  - `recovery.key` exists **only on local `C:`** on this Windows computer until the Owner completes off-Windows escrow.
  - **Owner Escrow Procedure:** Copy the exact 43-character key from `C:\Users\use\BabinBackupKeys\recovery.key` (**preserve existing key; do not rotate**) into an independent password manager (accessible from macOS/mobile) or hardware/offline encrypted USB vault.
