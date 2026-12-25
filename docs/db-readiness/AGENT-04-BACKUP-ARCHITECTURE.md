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
| **Schedule** | Daily (`03:00` local), Weekly (Sunday `03:30`), Monthly (1st `04:00`), optional 6h pre-cutover | **Caution:** 5 Windows tasks already `Ready` with duplicate 6h tasks |
| **Integrity** | SHA-256 checksums (`SHA256SUMS.txt`) + JSON manifest per run | Implemented |
| **Encryption** | AES-256-CBC per-backup random 256-bit key | **GAP:** Key wrapped with Windows DPAPI (`CurrentUser`) — **not portable off-machine!** |
| **Off-Machine Copy** | Encrypted artifacts replicated to trusted Mac / encrypted external SSD / Google Drive | Google Drive uploaded, but **cannot be decrypted off-machine due to DPAPI** |
| **Retention Policy** | Proposed: **7 daily, 4 weekly, 3 monthly** | **GAP:** `scripts/db-backup-auto.ps1` has auto-deletion **enabled**; must be disabled until Owner approval |
| **Monitoring & Alerts** | Failure/freshness alerting (>24h stale or non-zero exit) | Not yet wired to Owner notification channel |
| **Restore Drills** | Weekly integrity check + Monthly isolated PG17 restore drill (including off-machine copy) | Local drill done (`11.45s`); **off-machine drill NOT done** |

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
