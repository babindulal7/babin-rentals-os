# AGENT-04 — Backup Architecture for Supabase Free

**Date:** December 25, 2026  
**Plan:** Supabase Free (`sxguwvgoserhdolewibb` & `klhmsrunqrdxjudyhnkm`)

---

## 1. Supabase Free Plan Reality Check

On **Supabase Free**, Point-in-Time Recovery (PITR) and automated downloadable daily Postgres backups are **not** included. Relying on Supabase Free alone provides **zero self-service database restore capability**. Therefore, an external `pg_dump` / `pg_dumpall` architecture is mandatory.

---

## 2. Proposed Zero-Additional-Cost Backup Architecture

| Component | Design | Current Status |
|---|---|---|
| **Backup Engine** | PostgreSQL 17 `pg_dump --format=custom` + `--format=plain` + `pg_dumpall --roles-only` | Implemented in `scripts/db-backup-auto.ps1` |
| **Schedule** | Daily (`03:00` local), Weekly (Sunday `03:30`), Monthly (1st `04:00`), optional 6h pre-cutover | Duplicate `BabinRentals-DB-Backup-6H` **exported & disabled** (`D:\BabinDatabaseBackups\archived-tasks\BabinRentals-DB-Backup-6H.xml`) |
| **Integrity** | SHA-256 checksums (`SHA256SUMS.txt`) + JSON manifest per run | Implemented & verified |
| **Encryption** | Portable **AES-256-GCM + scrypt** (`scripts/backup-crypto.mjs`) | Implemented; recovery key stored separately (`C:\Users\use\BabinBackupKeys\recovery.key`) |
| **Off-Machine Copy** | Google Drive primary (`1W1Oh8KfVWMr1mYESLz53sssDgUpWRBd1`) + Mac secondary | Google Drive `.enc`-only upload & restore **verified**; Mac secondary pending host access |
| **Retention Policy** | Owner-approved: **7 daily, 4 weekly, 3 monthly** | Auto-deletion remains **DISABLED** (`-EnableRetentionDeletion:$false`) until final Owner activation |
| **Monitoring & Alerts** | Failure/freshness alerting (>24h stale or non-zero exit) | Not yet wired to Owner notification channel |
| **Restore Drills** | Weekly integrity check + Monthly isolated PG17 restore drill (including off-machine copy) | Local (`11.45s`) & Google Drive AEAD (`23.49s`) drills **PASSED** |

---

## 3. Explicit Coverage Gaps (A `pg_dump` Is NOT a Full App Recovery)

| Component | Covered by `pg_dump`? | Recovery Gap & Mitigation |
|---|---|---|
| `public` schema & data | **Yes** | Covered |
| `auth.users` & `auth` schema | **Yes** (rows/hashes) | Auth **SMTP, OAuth client IDs/secrets, JWT secret, site URL, password length (`8`)** are NOT in `pg_dump` — must be backed up in an offline Owner vault |
| `storage.buckets` & `storage.objects` | **Metadata only** | **Actual file binaries** (`7` objects in prod, `55` in staging) are NOT in `pg_dump` — require separate Supabase Storage API sync |
| `supabase_vault` / `vault.secrets` | **Partial / Fails on local PG17** | `supabase_vault` extension is Supabase-hosted; re-create secrets manually on target project |
| Edge Functions & Secrets | **No** | Code is in Git (`supabase/functions/`); secrets (`RESEND_API_KEY`, etc.) must be in Owner vault |
| External Services (Booqable, Fonepay, DNS, Vercel) | **No** | Must be documented in Owner disaster recovery vault |
