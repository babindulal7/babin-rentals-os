# AGENT-06 — Independent Recovery Verification (`A6-30`)

- **Date:** December 25, 2026
- **Branch:** `audit/agent-06-final-cert-20261225`
- **Local PostgreSQL Engine:** PostgreSQL 17.12 (`x86_64-windows`)

---

## 1. Second Physical Computer (Mac) Verification — **BLOCKED**

- **Status:** **BLOCKED — SECOND PHYSICAL COMPUTER UNREACHABLE FROM THIS WINDOWS HOST**
- Checked host environment (`docs/db-readiness/AGENT-04-MAC-RESTORE.md`): no SSH target, Tailscale peer, or macOS runner is reachable from this Windows session.
- Per audit rules, **no PASS result is fabricated**. Portable off-machine decryption (`BABIN-AEAD-V1` + `BABINAEAD1` without Windows DPAPI) is proven on this host via `scripts/synthetic-recovery-drill.mjs` and `scripts/backup-storage-aead.mjs --restore`, while physical macOS execution remains an Owner-executed pre-cutover action.

---

## 2. Measured Local Isolated Recovery Verification (Windows PG 17.12)

### 2.1 Synthetic Populated Database Recovery Drill (`scripts/synthetic-recovery-drill.mjs`)
- **Measured End-to-End Duration:** **`26s`** (disposable PG 17.12 cluster init, populated schema + RLS + grants + RPCs, dump with `--no-password` & `PGPASSFILE`, portable `BABIN-AEAD-V1` encryption, remote download-back SHA-256 verification, independent decryption without DPAPI, isolated restore into `babin_synthetic_restored`, and full parity verification).
- **Verified Parity:**
  - `12/12` public tables (`postgres` owner), `4/4` RLS-enabled tables, `4/4` RLS policies, `92` table grants, `4` RPC execute grants, `2/2` public functions.
  - Row counts & financials exact: `bookings: 6`, `booking_lines: 18`, `booking_line_units: 10`, `clients: 5`, `products: 10`, `product_units: 12`, `security_deposits: 4`, `invoices: 4`, `payments: 3`, `operation_sessions: 3`, `damage_findings: 2`, `users: 6`; `totalPaymentsPaisa: 3,000,000`, `totalInvoicesPaisa: 4,500,000`, `totalDepositsPaisa: 1,000,000`.

### 2.2 Storage Binaries Recovery (`A4-F03`)
- Restored **`7/7`** objects (`1,448,204` bytes) from `D:\BabinDatabaseBackups\storage-aead\2026-12-25T07-39-36-460Z` using `scripts/backup-storage-aead.mjs --restore` with 100% plaintext SHA-256 match and clean temp cleanup.

### 2.3 Freshness & Production Backup Baseline
- `scripts/check-backup-freshness.ps1`: **`HEALTHY`** (`tier: daily`, `latestRun: 2026-12-25T03-00-06Z`, `ageHours: 4.78`, `mismatches: []`).
- Earlier isolated production restore drill (`production_backup_2026-12-24T22-51-38Z.dump`, `15.93s` `pg_restore` into `babin_restore_drill_20261225`) reconciled `187/187` public tables, `328/328` functions, `5/5` `auth.users`, `5/5` `storage.buckets`, `7/7` `storage.objects`.

---

## 3. Measured Recovery Time vs. Estimated Full-Service Recovery Time

| Metric | Measured (Local PG17 / Storage) | Estimated Full-Service Recovery (Hosted Supabase + App) |
|---|---|---|
| **Database Restore + Parity Check** | `15.93s` (`pg_restore` prod dump) / `26s` (full synthetic AEAD cycle) | `15–25 min` (download from Drive, decrypt, restore to target Supabase project, verify RLS/grants) |
| **Storage Objects Restore (`7` files)** | `< 2s` (`1,448,204` bytes local AEAD decrypt) | `5–10 min` (decrypt + re-upload `evidence` bucket objects via service-role API) |
| **Auth Config, Edge Secrets & Hosting** | Not measured locally (manual dashboard items) | `15–25 min` (re-apply Auth URLs/SMTP/JWT, Edge secrets, Vercel/DNS env vars, smoke test) |
| **Total RTO** | **`~28s`** (measured local DB + storage decrypt) | **`35–60 min`** (estimated full-service end-to-end RTO) |
