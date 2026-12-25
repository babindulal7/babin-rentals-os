# AGENT-06 — Cross-Implementation Backup Compatibility

- **Date:** December 25, 2026
- **Canonical Tooling:** `scripts/backup-crypto.mjs` + `scripts/db-backup-auto.ps1`

---

## 1. Format Version Matrix

| Format | Magic Header | KDF & Cipher | Key Artifact | Status in `backup-crypto.mjs` |
|---|---|---|---|---|
| **Agent 06 Canonical (`BABIN-AEAD-V1`)** | `BAE1` (4 bytes) | `scrypt` (`N=16384,r=8,p=1`) wraps 256-bit DEK; AES-256-GCM with AAD | `backup_key_<ts>.aead.json` + `BABIN_BACKUP_RECOVERY_KEY` | **Encrypt + Decrypt** |
| **Agent 04 Legacy (`BABINAEAD1`)** | `BABINAEAD1` (10 bytes) | `scrypt` (`N=16384,r=8,p=1`) derives 256-bit key from 32B salt; AES-256-GCM | `C:\Users\use\BabinBackupKeys\recovery.key` or `BABIN_BACKUP_KEY` | **Auto-Detected + Decrypt** |

---

## 2. Independent Compatibility Verification

1. **Agent 04 `BABINAEAD1` Real Artifact Decryption:**
   - Target: `D:\BabinDatabaseBackups\production-aead\daily\2026-12-25T03-00-06Z\production_roles_2026-12-25T03-00-06Z.sql.enc` (existing backup untouched).
   - Command: `node scripts/backup-crypto.mjs decrypt <enc> C:/Users/use/BabinBackupKeys/recovery.key <tmp/roles.sql>`
   - Result: Auto-detected `BABINAEAD1`, decrypted `6,816` bytes (`SHA256: 4756DA863C73078016FB8B8CD95FF7A74C4FFDC49B4F2005ABDC99789FA58A15`), verified SQL role definitions.
2. **Agent 06 `BABIN-AEAD-V1` Synthetic End-to-End Restore:**
   - Target: `node scripts/synthetic-recovery-drill.mjs` (`127.0.0.1:55449`, PG `17.12`).
   - Result: Encrypted, mirrored, download-verified, decrypted without DPAPI, and restored with 100% row, financial, ownership, grant, RLS, and RPC parity.
3. **Pre-AEAD Unencrypted / DPAPI Backups:**
   - Preserved untouched in `prior-backups/` and `D:\BabinDatabaseBackups\production\2026-12-24T22-51-38Z\`.

---

## 3. Required Recovery Commands

```powershell
# 1. Detect encryption format of any .enc artifact
node scripts/backup-crypto.mjs detect <file.enc>

# 2. Decrypt (auto-detects BAE1 vs BABINAEAD1)
$env:BABIN_BACKUP_RECOVERY_KEY = "<owner-recovery-key>"
node scripts/backup-crypto.mjs decrypt <file.enc> <backup_key_ts.aead.json_or_recovery.key> <output.dump>

# 3. Restore to isolated PostgreSQL 17 database (preserving ownership, grants, RLS, RPCs)
createdb -h localhost -p 5432 -U postgres babin_recovery_target
pg_restore -w -h localhost -p 5432 -U postgres -d babin_recovery_target <output.dump>

# 4. Verify row counts, financials, ownership, grants, RLS, and RPC execution permissions
node scripts/restore-sandbox-drill.mjs <output.dump> babin_recovery_target
```
