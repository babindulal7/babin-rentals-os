# AGENT-04 — Disaster Recovery Runbook

**Date:** December 25, 2026  
**Target RTO:** 60 minutes (DB restore measured at `11.45s` locally)  
**Target RPO:** 24 hours (daily) / 6 hours (pre-cutover)

---

## 1. Pre-Recovery Safety Rules

1. **NEVER** restore directly into Production (`sxguwvgoserhdolewibb`) or Staging (`klhmsrunqrdxjudyhnkm`) without explicit Owner authorization.
2. **ALWAYS** verify the backup SHA-256 checksum against `SHA256SUMS.txt` before decrypting or restoring.
3. **NEVER** delete or overwrite existing backups (`backups/`, `prior-backups/`).

---

## 2. Isolated PostgreSQL 17 Restore Procedure

1. **Verify host resources:** Ensure `>= 5 GB` free disk space and `< 75%` CPU load before starting.
2. **Decrypt backup (when encrypted):**
   - Current DPAPI backups require the original Windows user account (`CurrentUser`).
   - Proposed portable backups use an offline passphrase / `age` key from the Owner vault.
3. **Create isolated target database:**
   ```sql
   CREATE DATABASE babin_recovery_target;
   ```
4. **Restore roles (optional, for role parity):**
   ```powershell
   psql -U postgres -h localhost -p 5432 -d babin_recovery_target -f production_roles_<ts>.sql
   ```
5. **Restore schema & data:**
   ```powershell
   pg_restore -U postgres -h localhost -p 5432 -d babin_recovery_target --no-owner --no-privileges production_backup_<ts>.dump
   ```
   *(Expect 3 non-fatal `supabase_vault` / `vault.secrets` errors on vanilla PG17.)*
6. **Verify restored database:**
   - Check table count (`187` `public` tables), total rows (`1,103` pre-launch), RLS enabled (`0` tables without RLS), functions (`328`), `auth.users` (`5`), `storage.buckets` (`5`).
7. **Post-database recovery gaps (manual / Owner vault):**
   - Re-upload Storage object binaries (`catalogue`, `documents`, `evidence`, `problem-reports`, `request-ids`).
   - Re-apply Auth settings (SMTP, OAuth, password length `8`), Edge Function secrets, and `vault.secrets`.
