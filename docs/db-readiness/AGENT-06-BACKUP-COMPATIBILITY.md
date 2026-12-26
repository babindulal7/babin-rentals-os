# AGENT-06 — Cross-Implementation Backup Compatibility

- **Date:** December 25, 2026
- **Candidate SHA:** `749ff694a7f07ae1ea85c37be5a98a7b6a1099a9` (`rc24/backup-integration-fix`)
- **Canonical Tooling:** `scripts/backup-crypto.mjs` + `scripts/db-backup-auto.ps1` + `scripts/backup-storage-aead.mjs`

---

## 1. Format Version & Storage Compatibility Matrix

| Format | Magic Header | KDF & Cipher | Key Artifact | Status in `backup-crypto.mjs` |
|---|---|---|---|---|
| **Agent 06 Canonical (`BABIN-AEAD-V1`)** | `BAE1` (4 bytes) | `scrypt` (`N=16384,r=8,p=1`) wraps 256-bit DEK; AES-256-GCM with AAD | `backup_key_<ts>.aead.json` / `storage_key.aead.json` + `BABIN_BACKUP_RECOVERY_KEY` | **Encrypt + Decrypt (DB & Storage)** |
| **Agent 04 Legacy (`BABINAEAD1`)** | `BABINAEAD1` (10 bytes) | `scrypt` (`N=16384,r=8,p=1`) derives 256-bit key from 32B salt; AES-256-GCM | `C:\Users\use\BabinBackupKeys\recovery.key` or `BABIN_BACKUP_KEY` | **Auto-Detected + Decrypt** |

---

## 2. Independent Compatibility Verification

1. **Agent 04 `BABINAEAD1` Real Artifact Decryption:**
   - Target: `D:\BabinDatabaseBackups\production-aead\daily\2026-12-25T03-00-06Z\production_roles_2026-12-25T03-00-06Z.sql.enc` (existing backup untouched) & Google Drive `1RyA7N2kXUUbFX4wkV9MwNpb6EUqVSbzi`.
   - Result: Auto-detected `BABINAEAD1`, decrypted `6,816` bytes (`SHA256: 4756DA863C73078016FB8B8CD95FF7A74C4FFDC49B4F2005ABDC99789FA58A15`), zero DPAPI.
2. **Agent 04 Storage AEAD (`BABIN-AEAD-V1`) Recovery Reconciliation (`A4-F03`):**
   - Local Backup Set: `D:\BabinDatabaseBackups\storage-aead\2026-12-25T07-39-36-460Z`.
   - Google Drive Parent `1W1Oh8KfVWMr1mYESLz53sssDgUpWRBd1`: **9/9** remote artifacts (`storage_key.aead.json`, `storage-manifest.json`, and `7` `.enc` objects) uploaded and verified via `gdrive readonly download` + SHA-256.
   - Isolated Restore: **7/7** objects restored (`1,448,204` bytes total) with original `aadLabel` metadata (`evidence/<object_name>`), zero production writes.
3. **Agent 06 `BABIN-AEAD-V1` Synthetic End-to-End Restore:**
   - `node scripts/synthetic-recovery-drill.mjs`: **PASS** (100% parity across 12 tables, financials, ownership, 92 table grants, 4 RLS policies, 4 RPC grants).
4. **Owner Off-Windows Key Escrow:**
   - Owner confirmed off-Windows recovery key escrow complete (Dec 25, 2026); `C:\Users\use\BabinBackupKeys\recovery.key` preserved without rotation (`44` bytes / `43` trimmed chars, SHA-256 prefix `295442327649863C`), never exposed in chat or Git.
5. **Physical Mac-Side Restore Drill:**
   - **BLOCKED** pending physical Mac host access (portable Node.js + PG17 procedure verified).
