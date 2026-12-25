# AGENT-06 — Independent Database Audit Remediation & RC24 Recovery Evidence

- **Date:** 2026-12-25 (Asia/Kathmandu)
- **RC24 Candidate:** `rc24/certified-final-20261225` (`1af9d214f0586fba1ddd8537edf0c99153555c42`, `2026-12-25 08:27:40 +0545`, `374` migrations in `supabase/migrations/`)
- **Scope:** Findings `A6-18` through `A6-25`
- **Production / Staging Impact:** None (read-only / isolated local PostgreSQL 17.12 verification only; all existing backups preserved; retention deletion disabled)

---

## Findings Disposition Summary

| Finding / Requirement | Implementation & Verification | Status |
|---|---|---|
| **1. Independent recovery-key access without original Windows computer** | Replaced Windows-only DPAPI key wrapping with portable AES-256-GCM + `scrypt` DEK wrapping (`scripts/backup-crypto.mjs`), using independent `BABIN_BACKUP_RECOVERY_KEY`. Tested encrypt/decrypt with zero DPAPI calls; wrong key rejected. | **VERIFIED** |
| **2. Local plaintext dumps protected with restricted permissions & encryption** | Plaintext dumps stage only on NTFS (`C:\Users\use\AppData\Local\BabinBackupStaging`, exFAT/FAT32 rejected) with owner-only NTFS ACLs (`icacls /inheritance:r`, current user + `SYSTEM` only), encrypted via AES-256-GCM, and plaintext staging removed immediately after encryption. | **VERIFIED** |
| **3. Atomic backup locking** | Replaced `Test-Path` + `Set-Content` with OS-level atomic `FileMode.CreateNew` (`O_CREAT \| O_EXCL`) in `scripts/db-backup-auto.ps1` and `acquireAtomicLock` in `scripts/backup-crypto.mjs`, with dead-PID stale-lock recovery (>2h). | **VERIFIED** |
| **4. Retention restricted to completed, verified sets; deletion disabled** | Added `isVerifiedBackupSet()` (`manifest.json` `status = COMPLETED`, `CHECKSUM_VERIFIED`, and `SHA256SUMS.txt` match) and kept `$EnableRetentionDeletion = $false` (deletion disabled). | **VERIFIED** |
| **5. No database credentials in process arguments** | `Set-PgEnvFromUri` passes `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`, `PGSSLMODE` via child process environment only (cleared in `finally`); `pg_dump.exe` and `pg_dumpall.exe` run with `--no-password`. | **VERIFIED** |
| **6. Remote upload verification via download-back & checksum comparison** | `verifyRemoteArtifacts()` downloads uploaded/mirrored artifacts to a temporary directory and compares SHA-256 against `SHA256SUMS.txt` before marking `upload_verified = true`. | **VERIFIED** |
| **7. Preserve & verify ownership, grants, RLS, and RPC execution permissions** | Removed `--no-owner --no-privileges` from `pg_dump.exe` in `scripts/db-backup-auto.ps1`; added `verifySecurityAndPermissions()` in `scripts/restore-sandbox-drill.mjs` checking table/function owners, RLS flags/policies, table grants, and RPC `EXECUTE` grants. | **VERIFIED** |
| **8. Populated synthetic database recovery tests** | Executed `scripts/synthetic-recovery-drill.mjs` on an isolated disposable PG 17.12 cluster (`127.0.0.1:55449`) with populated core tables, financials, RLS, grants, and RPCs. 100% parity verified after AEAD encrypt -> remote verify -> portable decrypt -> restore. | **VERIFIED** |
| **9. Scheduled backup execution & failure notifications** | Verified all 4 Windows Task Scheduler jobs (`BabinRentalsOS-DBBackup-Regular-6h`, `Daily`, `Weekly`, `Monthly`), ran `db-backup-auto.ps1 -Tier regular -DryRun` (exit 0), and verified `-SimulateFailure` emits structured alert JSON (`D:\BabinDatabaseBackups\logs\alerts\failure_*.json`). | **VERIFIED** |
| **10. Recovery evidence updated against latest RC24 candidate** | Updated against `rc24/certified-final-20261225` (`1af9d214f`). | **VERIFIED** |

---

## Populated Synthetic Recovery Drill Measurements

Executed via `node scripts/synthetic-recovery-drill.mjs` against disposable PostgreSQL `17.12` (`127.0.0.1:55449`):

- **Core Tables Restored (12/12):** `bookings` (6), `booking_lines` (18), `booking_line_units` (10), `clients` (5), `products` (10), `product_units` (12), `security_deposits` (4), `invoices` (4), `payments` (3), `operation_sessions` (3), `damage_findings` (2), `users` (6).
- **Financial Invariants:** `totalInvoicesPaisa = 4,500,000` (Rs 45,000), `totalPaymentsPaisa = 3,000,000` (Rs 30,000), `totalDepositsPaisa = 1,000,000` (Rs 10,000).
- **Ownership, Grants, RLS & RPCs Preserved:**
  - `publicTablesCount`: `12` (`tableOwners`: `postgres: 12`)
  - `rlsEnabledTables`: `4`, `rlsPoliciesCount`: `4`
  - `tableGrantsCount` (`anon`/`authenticated`/`service_role`): `92`
  - `rpcExecuteGrantsCount` (`anon`/`authenticated`/`service_role`): `4`
  - `publicFunctionsCount`: `2` (`functionOwners`: `postgres: 2`)

---

## Automated Test Suite Results

- `npm run test:backup` (`backup-db.test.mjs`, `check-dump.test.mjs`, `restore-sandbox-drill.test.mjs`, `backup-hardening.test.mjs`): **21/21 PASS**
- `node scripts/synthetic-recovery-drill.mjs`: **PASS**
- `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/db-backup-auto.ps1 -Tier regular -DryRun`: **PASS (exit 0)**
