# AGENT-06 — Independent Security Review

- **Date:** December 25, 2026
- **Branch:** `audit/agent-06-final-certification` (based on `origin/infra/agent-04-database-readiness` `536bfab91`)
- **RC24 Candidate:** `rc24/certified-final-20261225` (local SHA `1af9d214f0586fba1ddd8537edf0c99153555c42`; not yet pushed to `origin`)

---

## Scope Reviewed

- [`scripts/backup-crypto.mjs`](../../scripts/backup-crypto.mjs)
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
| **Unique AES-GCM nonces** | `randomBytes(12)` per `encryptFileAEAD` and `wrapDekWithRecoveryKey` call | Verified in `failure-injection.test.mjs` (two encryptions of identical plaintext produce distinct 12-byte IVs) | **PASS** |
| **Authentication tag verification** | 16-byte GCM `authTag` stored and verified via `decipher.setAuthTag(authTag)` with AAD binding | Verified in `failure-injection.test.mjs` (bit-flip in ciphertext throws GCM auth error) | **PASS** |
| **Secure random key generation** | `randomBytes(32)` for DEKs and `generateRecoveryKey()` (`base64url`) | Code inspection + unit tests in `backup-hardening.test.mjs` | **PASS** |
| **Appropriate `scrypt` parameters** | `N = 16384, r = 8, p = 1, keyLen = 32` with `randomBytes(16)` (V1) or `randomBytes(32)` (`BABINAEAD1`) salt | Code inspection + `backup-hardening.test.mjs` + `failure-injection.test.mjs` | **PASS** |
| **Wrong-key rejection** | `unwrapDekWithRecoveryKey` & `decryptLegacyBabinAead1` throw on wrong recovery key | Verified in `backup-hardening.test.mjs` & `failure-injection.test.mjs` | **PASS** |
| **Tampered ciphertext rejection** | GCM `authTag` verification fails on any modified ciphertext byte | Verified in `failure-injection.test.mjs` | **PASS** |
| **Truncated artifact rejection** | Header length check (`< 32` bytes for `BAE1`, `< 70` bytes for `BABINAEAD1`) + GCM tag check | Verified in `failure-injection.test.mjs` | **PASS** |
| **Restricted key & plaintext permissions** | `restrictPathPermissions`: POSIX `0o600`/`0o700`; Windows NTFS-only check + `icacls /inheritance:r` (current user + `SYSTEM` only; exFAT/FAT32 rejected) | Verified in `backup-hardening.test.mjs` (`icacls` output asserts no `Everyone` or `BUILTIN\Users`) | **PASS** |
| **Credentials absent from CLI args & logs** | `Set-PgEnvFromUri` passes `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSFILE` (and clears `PGPASSWORD`); `pg_dump.exe` & `pg_dumpall.exe` run with `--no-password` | Static & runtime checks in `backup-hardening.test.mjs`; `db-backup-auto.ps1` uses restricted temporary `PGPASSFILE` | **PASS** |
| **Child-process environment cleanup** | `Clear-PgEnv` in `finally` removes `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGPASSFILE`, `PGDATABASE`, `PGSSLMODE`, `PGCONNECT_TIMEOUT` | Verified in `db-backup-auto.ps1` `finally` block | **PASS** |
| **No silent encryption or upload failures** | Every `node $cryptoMjs` and `pg_dump`/`pg_dumpall` step checks `$LASTEXITCODE` and throws on non-zero; `verifyRemoteArtifacts` fails closed | Verified in `db-backup-auto.ps1` & `failure-injection.test.mjs` | **PASS** |
| **No plaintext remnants after interrupted backup** | `finally` block removes `$stagingDir` (and temporary `pgpass.conf`) recursively on any error or exit | Verified in `db-backup-auto.ps1` `finally` block | **PASS** |
