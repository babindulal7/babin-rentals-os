# Babin Rentals OS — P0-01 Disaster Recovery Restore Drill Runbook

**Document Type:** Owner Operational Runbook (`.md`)  
**Target Gate:** [P0-01 Master Blocker Ledger](../plans/P0_BLOCKER_LEDGER.md#2-master-p0-blocker-ledger) (SEC-01 / T1-01 / Issue #56)  
**Target Launch:** Thursday, 31 December 2026  
**Audience:** Babin Dulal (Owner)  
**Security Rules:** Rule N-5 (Zero live writes) & Rule N-8 (Zero credentials in code/commits)  

---

## 1. Objective

Before the December 31, 2026 controlled internal launch can be certified, the live database backup dump must be proven restorable through an isolated restore exercise. A backup file that has never been restored is an unverified file.

This runbook provides the one-command drill script that restores the verified production dump into an isolated local sandbox database (`babin_restore_sandbox`) and executes automated row-count and financial consistency queries.

---

## 2. Target Backup Snapshot

The latest certified production dump is located in the repository:
- **File:** `backups/production_backup_2026-11-07T10-48-06-238Z.sql`
- **Size:** `23,497,610 bytes` (22.41 MB)
- **SHA-256 Digest:** `70d180d6dcac387bef4f7ede7276affdb806cb92d20a81bc3719f47890d276f7`
- **Integrity Validation:** Pass (`npm run check:dump` and `npm run test:backup` 16/16 tests pass)

---

## 3. One-Command Execution (Owner Only)

Open PowerShell in the project root (`c:\Users\use\Desktop\babin-rentals-os`) and run:

```powershell
.\scripts\restore-sandbox-drill.ps1
```

### What Happens Automatically:
1. **Bin detection:** adds the PostgreSQL `bin` folder to `PATH`.
2. **Password prompt:** hidden input, never logged, wiped afterwards.
3. **Sandbox:** drops and recreates `babin_restore_sandbox`, and adds the Supabase role names (as no-login roles on your local PostgreSQL) so permissions and access rules can restore.
4. **Restore:** runs the dump with `psql` and counts every `ERROR:` line.
5. **Verification:** row counts, money totals, access policies and row-level security compared with the dump.
6. **Result:** PASS only with no unexpected errors and no missing tables or access rules. Errors from Supabase-only extensions are listed but allowed. The report is saved as `docs/verification/P0-01_RESTORE_DRILL_EVIDENCE_<date>.md`.

---

## 4. Manual Fallback Steps

If you prefer to execute the drill manually step-by-step:

```powershell
# 1. Set PATH to PostgreSQL 17
$env:PATH = "C:\Program Files\PostgreSQL\17\bin;$env:PATH"

# 2. Restore and verify (set PGPASSWORD first; clear it afterwards)
node scripts\restore-sandbox-drill.mjs backups\<your backup>.sql babin_restore_sandbox
```

---

## 5. Acceptance Criteria to Close P0-01

The P0-01 blocker is marked **VERIFIED** when:
1. `babin_restore_sandbox` restores with no errors other than the Supabase-only extensions, and keeps its access policies and row-level security.
2. `public.bookings` has non-zero rows (expected ~246 bookings).
3. `public.clients` has non-zero rows (expected ~40 clients).
4. `public.products` has non-zero rows (expected ~70 products).
5. `public.security_deposits` rows exist and remain separate from rental revenue (Law 5).
6. Evidence report `docs/verification/P0-01_RESTORE_DRILL_EVIDENCE_<date>.md` is committed.
