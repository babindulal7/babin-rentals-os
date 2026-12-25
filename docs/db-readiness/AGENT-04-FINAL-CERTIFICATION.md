# AGENT-04 — Final Disaster Recovery Certification

**Date:** December 25, 2026  
**Branch:** `infra/agent-04-database-readiness` (PR `#720`)  
**Repository Baseline SHA:** `80404736e` (`origin/main`)  
**Production Instance:** `sxguwvgoserhdolewibb` (`PostgreSQL 17.6`, `ap-southeast-1`)  
**Staging Instance:** `klhmsrunqrdxjudyhnkm` (`PostgreSQL 17.11`, `ap-southeast-1`)

---

## 1. Verified Backup & Restore Evidence (`2026-12-25T03-00-06Z`)

- **Full-ACL Backup (`A4-F01`):** `scripts/db-backup-proposed.ps1 -Tier daily -UploadOffMachine` completed in `122.62s` using `PGPASSFILE` (zero CLI-arg credentials) and restrictive Windows ACLs (`icacls`).
- **Remote Integrity Verified (Download-Back SHA-256):**
  - `production_backup_2026-12-25T03-00-06Z.dump.enc` (`1EgjJJyADyKPvsuc-8gfwDzQeSUREGyxq`, `5,691,957` B) — remote SHA-256 `63CBEF78C2A28CA9239DD99A3855C13CBBF59DA47EBBBA53BE17BE6FB8FF5028` verified.
  - `production_roles_2026-12-25T03-00-06Z.sql.enc` (`1RyA7N2kXUUbFX4wkV9MwNpb6EUqVSbzi`, `6,886` B) — remote SHA-256 `230F6AFA636B7DE08E53BCFA07F29095FF4DF49CABBDD8E86853EA5ED9F4B309` verified.
  - `SHA256SUMS.txt` (`18HJXAw-UkoTHnVe9093WxQy455Hlf8Xl`) & `manifest.json` (`1hkQ7CNlYGJJxWr9Z8Wqf_KsITlBQP0Mp`) — remote SHA-256 verified.
- **Full-ACL Isolated Restore (`A4-F02`):** Restored from Google Drive AEAD copy into `babin_cert_drill_20261225` (PG `17.12`) in **`22.58s`** (measured RTO).
  - **Parity:** `13` schemas, `187` `public` tables, `1,103` exact `public` rows, `382` RLS policies (`0` tables without RLS), `5` `auth.users`, `7` `storage.objects`, `309` `schema_migrations`.
  - **Grants & Ownership Parity:** `anon EXECUTE: 21`, `authenticated EXECUTE: 292`, `postgres EXECUTE: 328`, `service_role EXECUTE: 326` — **100% match to live Production**.
  - **Auth/Unauth & Synthetic Checks:** `anon` read on `clients`/`products` gated by RLS (`0` rows); `authenticated TRUNCATE public.products` denied (`permission denied`); populated synthetic `clients` (`C-9999`) + `bookings` (`99990001`) passed all check/FK constraints inside rolled-back transaction.
- **Recovery Point Objective (RPO):** `< 15 min` at certification (`2026-12-25T03-00-06Z`); `24h` under daily schedule.

---

## 2. Outstanding Risks & Blockers

1. **Storage Binaries (`A4-F03` — PASSED):** All 7 production `evidence` objects (`1,448,204` B; reconciled from earlier `1,441,054` B typo) backed up via `scripts/backup-storage-aead.mjs` (`2026-12-25T07-39-36-460Z`), `9/9` artifacts uploaded to Google Drive & download-back SHA-256 verified, and isolated restore `7/7` verified (`AGENT-04-STORAGE-RECOVERY.md`).
2. **RC24 Migration Rehearsal (`A4-F06` — WAITING ON AGENT 1):** PR `#721` (`7acee0c3`) fixes `0380` and `0330`/`0331` duplicates, but currently reports `mergeable: CONFLICTING` against `main`.
3. **Mac Secondary Restore:** Portable AEAD format (`scripts/backup-crypto.mjs`) is Mac-ready; physical Mac-side restore execution remains pending Mac host access.
4. **Unidentified `A6-18`–`A6-25` (`A4-F07`):** Original `A6-18..A6-25` definitions were not found in available project records; **not marked as passed**.
5. **Managed Supabase Limitations:** `supabase_vault` extension/functions and non-superuser event-trigger ownership cannot be restored onto vanilla local PG17 and must be re-applied manually on a hosted Supabase target.

---

## 3. Certification Verdict

- **December 31, 2026 Internal Trial:** **GO (Database Backup & Restore Certified)** — Full-ACL AEAD backup, remote SHA-256 verification, and isolated PG17 restore (`22.58s`, 100% grants/RLS/data parity) are verified.
- **January 31, 2027 Production Cutover:** **HOLD** — Pending `A4-F06` (conflict-free RC24 SHA rehearsal), `A4-F07` (`A6-18..A6-25` resolution), off-Windows recovery-key escrow confirmation, and Mac secondary restore (`A4-F03` Storage binary backup & isolated restore is **PASSED**).
- **February 18, 2027 Public Launch:** **HOLD** — Pending January 31 blockers + UAT-02 (`0381+`) migration rehearsal.
