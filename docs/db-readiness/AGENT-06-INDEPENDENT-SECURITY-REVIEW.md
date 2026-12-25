# AGENT-06 — Independent Security Review

- **Date:** December 25, 2026
- **Branch:** `rc24/backup-integration-fix` (PR `#722`)
- **Verified Candidate SHA:** `749ff694a7f07ae1ea85c37be5a98a7b6a1099a9` (RC24 `1af9d214f` + AGENT-04 + AGENT-06)

---

## Scope Reviewed

- [`scripts/backup-crypto.mjs`](../../scripts/backup-crypto.mjs)
- [`scripts/backup-storage-aead.mjs`](../../scripts/backup-storage-aead.mjs)
- [`scripts/db-backup-auto.ps1`](../../scripts/db-backup-auto.ps1)
- [`scripts/backup-db.mjs`](../../scripts/backup-db.mjs)
- [`scripts/restore-sandbox-drill.mjs`](../../scripts/restore-sandbox-drill.mjs)
- [`scripts/synthetic-recovery-drill.mjs`](../../scripts/synthetic-recovery-drill.mjs)
- [`scripts/backup-hardening.test.mjs`](../../scripts/backup-hardening.test.mjs)
- [`scripts/failure-injection.test.mjs`](../../scripts/failure-injection.test.mjs)

---

## Security Control Verification

| Control | Implementation Details | Verification Evidence | Result |
|---|---|---|---|
| **Unique AES-GCM nonces** | `randomBytes(12)` per `encryptFileAEAD` and `wrapDekWithRecoveryKey` call | Verified in `failure-injection.test.mjs` (distinct 12-byte IVs on identical plaintext) | **PASS** |
| **Authentication tag verification** | 16-byte GCM `authTag` stored and verified via `decipher.setAuthTag(authTag)` with AAD binding | Verified in `failure-injection.test.mjs` & storage restore test | **PASS** |
| **Secure random key generation** | `randomBytes(32)` for DEKs and `generateRecoveryKey()` (`base64url`) | Code inspection + `backup-hardening.test.mjs` | **PASS** |
| **Appropriate `scrypt` parameters** | `N = 16384, r = 8, p = 1, keyLen = 32` with random salt | Code inspection + `backup-hardening.test.mjs` + `failure-injection.test.mjs` | **PASS** |
| **Wrong-key rejection** | `unwrapDekWithRecoveryKey` & `decryptLegacyBabinAead1` throw on wrong recovery key | Verified in `backup-hardening.test.mjs` & `failure-injection.test.mjs` | **PASS** |
| **Tampered ciphertext & metadata rejection** | GCM `authTag` + `aadLabel` verification fails on modified ciphertext or metadata | Verified in `failure-injection.test.mjs` (DB + Storage AEAD) | **PASS** |
| **Truncated artifact rejection** | Header length check (`< 32` B `BAE1`, `< 70` B `BABINAEAD1`) + GCM tag check | Verified in `failure-injection.test.mjs` | **PASS** |
| **Restricted key & plaintext permissions** | `restrictPathPermissions`: POSIX `0o600`/`0o700`; Windows NTFS-only check + `icacls /inheritance:r` (user + `SYSTEM` only; exFAT/FAT32 rejected); `recovery.key` ACLs `DESKTOP-99FC3AO\use:(R,W)` | Verified in `backup-hardening.test.mjs` + `AGENT-04-RECOVERY-KEY-SAFETY.md` | **PASS** |
| **Credentials absent from CLI args & logs** | `Set-PgEnvFromUri` passes `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`, `PGSSLMODE` via child-process env only (`--no-password` CLI); `SUPABASE_SERVICE_ROLE_KEY` read from gitignored `.env.local` in memory only | Verified in `backup-hardening.test.mjs` + `AGENT-04-STORAGE-RECOVERY.md` | **PASS** |
| **Child-process environment cleanup** | `Clear-PgEnv` in `finally` removes all `PG*` env vars | Verified in `db-backup-auto.ps1` `finally` block | **PASS** |
| **No silent encryption or upload failures** | Every `pg_dump`, `pg_dumpall`, `backup-crypto.mjs`, and `gdrive` call checks `$LASTEXITCODE`; 12:00 PM NPT scheduled failure (`gdrive` auth missing) failed loudly with exit `1` and alert JSON | Verified in `db-backup-auto.ps1` & `failure_regular_2026-12-25T06-15-04Z.json` | **PASS** |
| **No plaintext remnants after interrupted backup** | `finally` block removes `$stagingDir` recursively on any error or exit | Verified in `db-backup-auto.ps1` `finally` block | **PASS** |
| **External alert delivery** | `BABIN_BACKUP_ALERT_WEBHOOK` is unset in environment and `.env.local` | Verified (`ENV_LOCAL_HAS_WEBHOOK=False`); local alert JSON only | **BLOCKED** |
