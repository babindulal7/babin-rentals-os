# Babin Rentals OS — P0-01 disaster-recovery restore drill runbook

**Document type:** owner operational runbook
**Target gate:** P0-01 / T1-01 / SEC-01 (issue #56), evidence for issue #546 DS-03
**Audience:** Babin Dulal (Owner)
**Rules:** N-5 (zero live writes) and N-8 (zero credentials in code or commits)
**Revised:** 14 December 2026 — the verifier now refuses to certify a restore it cannot see.

---

## 1. Objective

A backup file that has never been restored is an unverified file. This runbook restores the
certified production dump into an isolated local database (`babin_restore_sandbox`) and produces a
**measured** evidence report.

## 2. Target backup snapshot

| Property | Value |
|---|---|
| File | `backups/production_backup_2026-11-07T10-48-06-238Z.sql` |
| Size | 23,497,610 bytes (22.41 MB) |
| SHA-256 | `70d180d6dcac387bef4f7ede7276affdb806cb92d20a81bc3719f47890d276f7` |

`backups/` is git-ignored on purpose (a dump contains client PII). The file and its off-device copy
are owner-held; this repo cannot re-certify them on its own.

## 3. One command (owner only)

```powershell
.\scripts\restore-sandbox-drill.ps1
```

What it does, in order:

1. Puts the local PostgreSQL `bin` folder on `PATH`.
2. Prompts for the local `postgres` password with `Read-Host -AsSecureString` (never logged).
3. Drops and recreates `babin_restore_sandbox`.
4. Restores the dump with **`psql -v ON_ERROR_STOP=1`** and **stops if psql exits non-zero**.
5. Writes a **restore receipt** (`backups/restore-receipt-babin_restore_sandbox.json`) binding
   dump SHA-256 → target database → time. A verify run without this receipt is refused.
6. Runs `scripts/restore-sandbox-drill.mjs`, which measures row counts and the real money columns
   (`invoices.total_amount`, `payments.amount`, `security_deposits.received_amount`) and writes a
   timestamped `backups/restore-drill-evidence-*.md` with a verdict it derives from those
   measurements. Evidence goes beside the dump, inside the git-ignored `backups/` folder — row
   counts and money totals are client data and are never committed.

The password is wiped from the session in a `finally` block.

## 4. Manual fallback

```powershell
$env:PATH = "C:\Program Files\PostgreSQL\17\bin;$env:PATH"

dropdb.exe -U postgres --if-exists babin_restore_sandbox
createdb.exe -U postgres babin_restore_sandbox
psql.exe -U postgres -d babin_restore_sandbox -f backups\production_backup_2026-11-07T10-48-06-238Z.sql -q -v ON_ERROR_STOP=1
if ($LASTEXITCODE -ne 0) { throw "restore failed" }

$sha = (Get-FileHash -Algorithm SHA256 backups\production_backup_2026-11-07T10-48-06-238Z.sql).Hash.ToLower()
@{ restored_at = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ");
   target_database = "babin_restore_sandbox";
   dump_sha256 = $sha } | ConvertTo-Json | Set-Content backups\restore-receipt-babin_restore_sandbox.json -Encoding utf8

node scripts\restore-sandbox-drill.mjs backups\production_backup_2026-11-07T10-48-06-238Z.sql `
  --restored-into babin_restore_sandbox `
  --restore-receipt backups\restore-receipt-babin_restore_sandbox.json
```

## 5. What closes P0-01, and what does not

P0-01 is **VERIFIED** only when all of the following are true in one run:

1. `psql` exited 0 (the script stops otherwise).
2. The restore receipt's SHA-256 matches the dump being verified.
3. `bookings`, `clients` and `products` are present and not all empty.
4. Every required table is present (a missing table is a FAIL, not a blank cell).
5. Every money figure is readable (an unreadable column is a FAIL, not a zero).
6. The generated `backups/restore-drill-evidence-*.md` says **PASS** with an empty reasons list.

A `PASS` here proves the **dump restores**. It does not prove the application runs against the
restored data, and it is **not** the same thing as the synthetic rehearsal in
`npm run test:cutover-rehearsal`, which never touches a production dump.

## 6. Why the report changed on 14 Dec 2026

The previous verifier printed `DRILL PASSED — PHYSICAL RESTORE VERIFIED` and `Gate P0-01 is CLOSED`
unconditionally, and its three money queries named columns that do not exist
(`payments.amount_paisa`, `invoices.total_paisa`, `security_deposits.held_amount_paisa`), so a real
run always reported `Rs 0` as if it had measured it. Both are fixed; `scripts/restore-sandbox-drill.test.mjs`
now pins the fail-closed behaviour so the defect cannot return silently.
