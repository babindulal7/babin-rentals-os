# AGENT-06 — Final Independent Security Audit (`A6-26` to `A6-28`)

- **Date:** December 25, 2026
- **Branch:** `audit/agent-06-final-cert-20261225`
- **Base Integration:** `0b3131ae509742843af18a03b8cb465642fcc9ec` (`rc24/certified-final-20261225`) + `5b3769e016c6a6ae0161e856dd386f6acda7df5a` (PR #722)
- **Restrictions Honored:** Zero production writes, zero exposed credentials, zero backup deletion, no unauthorized key rotation, no merge/deploy.

---

## 1. A6-26 — Storage Recovery Audit (`A4-F03`)

### 1.1 Independent Encrypted & Plaintext Verification
- Inspected `D:\BabinDatabaseBackups\storage-aead\2026-12-25T07-39-36-460Z\` (`9` files: `storage_key.aead.json`, `storage-manifest.json`, and `7` `.enc` objects).
- Verified all `9` local SHA-256 digests match `docs/db-readiness/AGENT-04-STORAGE-RECOVERY.md`:
  - `storage_key.aead.json`: `430` B, SHA-256 `A1060A17FF8E0A47A80C3B66506D206274AF25507E2416D3BF4EF3B88F5F099D`
  - `storage-manifest.json`: `4,036` B, SHA-256 `97C604646F9DDE98259FB943612FFDE820A438006F6D930BC03A88A1E558047A`
  - All `7` `.enc` files (`199,295`, `473,182`, `135,083`, `6,389`, `364,983`, `5,764`, `263,732` bytes) matched their recorded encrypted SHA-256 hashes.
- Executed `node scripts/backup-storage-aead.mjs --restore D:\BabinDatabaseBackups\storage-aead\2026-12-25T07-39-36-460Z <tempDir>` into an isolated temp folder (deleted immediately after verification):
  - Restored **`7/7`** objects totaling **`1,448,204` bytes** (`BABIN-AEAD-V1`, `aadLabel = "evidence/<object_name>"`).
  - Independently computed `Get-FileHash -Algorithm SHA256` on all `7` restored plaintext files; all `7/7` matched `plaintextSha256` in `storage-manifest.json` (`199,263`, `473,150`, `135,051`, `6,357`, `364,951`, `5,732`, `263,700` bytes).
- Verified Google Drive remote folder `1W1Oh8KfVWMr1mYESLz53sssDgUpWRBd1` via `gdrive readonly tree 1W1Oh8KfVWMr1mYESLz53sssDgUpWRBd1`: all `9` artifacts (`storage_key.aead.json`, `storage-manifest.json`, and `7` `.enc` objects) are present on Google Drive.

### 1.2 Reconciliation of `7,150`-Byte Storage Inventory Discrepancy
- The exact sum of the `7` production objects in `storage.objects` (`evidence` bucket) and in the restored `BABIN-AEAD-V1` output is:
  $$199{,}263 + 473{,}150 + 135{,}051 + 6{,}357 + 364{,}951 + 5{,}732 + 263{,}700 = 1{,}448{,}204\text{ bytes}$$
- An earlier header in `AGENT-04-AUTH-EDGE-RECOVERY-INVENTORY.md` printed `1,441,054` bytes — an arithmetic typo of exactly `1,448,204 - 1,441,054 = 7,150` bytes. Reconciled to `1,448,204` bytes.

### 1.3 NTFS Staging Permissions & Plaintext Cleanup Finding
- `icacls C:\Users\use\AppData\Local\BabinBackupStaging` confirms inheritance is disabled and access is restricted exclusively to `NT AUTHORITY\SYSTEM:(OI)(CI)(F)` and `DESKTOP-99FC3AO\use:(OI)(CI)(F)`.
- `BabinBackupStaging\storage-aead\` contains `0` leftover files (cleaned up properly).
- **Finding (Non-Storage Plaintext Leftover):** Two earlier DB dump artifacts remain in `C:\Users\use\AppData\Local\BabinBackupStaging\`:
  - `2026-12-25T04-26-05Z\production_backup_2026-12-25T04-26-05Z.dump` (`3,764,039` bytes)
  - `2026-12-25T04-54-35Z\production_backup_2026-12-25T04-54-35Z.dump` (`0` bytes)
  - Per the zero-deletion restriction, these were not deleted during audit; Owner/operator should purge stale `BabinBackupStaging` subdirectories after verifying their corresponding encrypted sets.

---

## 2. A6-27 — Backup Security

- **Backup Test Suite (`node --test`):** Executed `scripts/backup-hardening.test.mjs`, `scripts/failure-injection.test.mjs`, and `scripts/restore-sandbox-drill.test.mjs`: **`18/18` test blocks passed (`0` failed)** covering `29+` failure-injection, hardening, and sandbox-drill scenarios (wrong recovery key, corrupted ciphertext, truncated artifacts, AAD metadata mismatch, incorrect checksum, interrupted upload, network drop, disk space, concurrent `O_CREAT | O_EXCL` lock, dead vs live PID stale lock, missing manifest, incomplete set, retention disabled).
- **Retention Deletion:** Confirmed `$EnableRetentionDeletion = $false` in `scripts/db-backup-auto.ps1:26` and verified via `db-backup-auto.ps1 -DryRun` (`retention deletion disabled (False)`).
- **Failure Alerting:** Executed `powershell -File scripts/db-backup-auto.ps1 -SimulateFailure`; verified structured JSON alert written to `D:\BabinDatabaseBackups\logs\alerts\failure_regular_2026-12-25T07-48-39Z.json` and non-zero exit raised.

---

## 3. A6-28 — Credential Security

- **`.env.local` Tracking:** `.gitignore:9` ignores `.env.*`; `git ls-files .env.local` returned `0` tracked files.
- **Service-Role Key Exposure:**
  - `src/` contains only `2` test-only references (`src/__tests__/notification-runtime.test.ts:73`, `src/__tests__/transactional-email-runtime.test.ts:22`) using synthetic mock values; zero production client code reads or embeds `SUPABASE_SERVICE_ROLE_KEY`.
  - Git history search (`git log --all -S "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9"`) matched only historical T1-08 error-masking unit test/docs commits (`01cba1495`, `5864d8b83`), not production Supabase secrets.
  - `vite.config.ts` keeps `sourcemap: false` pinned.
- **Recovery Key Escrow:** `C:\Users\use\BabinBackupKeys\recovery.key` exists outside the repository with owner-only NTFS ACL (`DESKTOP-99FC3AO\use:(R,W)`). No secret values were printed or committed.
