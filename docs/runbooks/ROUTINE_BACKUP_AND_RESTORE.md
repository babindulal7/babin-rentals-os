# Routine Backup & Recovery Runbook (T1-12)

**Cadence:** Weekly scripted production backup · Monthly staging restore drill  
**Authority:** Rule N-5, Rule N-8, Law 3, Ruling G10  
**Tools:** `scripts/backup-db.ps1`, `scripts/backup-db.mjs`, `scripts/check-dump.mjs`  

---

## 1. Weekly Backup Procedure (Owner / Admin)

1. **Execution via Secure Terminal:**
   Run from repository root:
   ```powershell
   .\scripts\backup-db.ps1
   ```
   *Note: Prompts for the PostgreSQL connection URI using `Read-Host -AsSecureString`. Zero credentials are written to disk, command history, or console logs (Rule N-8).*

2. **Automated Validation (`npm run check:dump`):**
   The backup script automatically executes `scripts/check-dump.mjs` on the completed dump:
   - Verifies file size exceeds threshold (`MIN_BYTES = 10MB`).
   - Asserts existence of mandatory business tables: `bookings`, `clients`, `products`, `security_deposits`.
   - Confirms trailing completion marker: `-- PostgreSQL database dump complete`.
   - Calculates cryptographic SHA-256 digest.

3. **Off-Device Preservation:**
   - Move the certified `.sql` dump file to Babin's secured Google Drive folder (`/Babin Rentals/Backups/Database/`).
   - Copy the SHA-256 hash alongside the dump file.
   - Retain 8 weekly rolling snapshots.

---

## 2. Monthly Staging Restore Drill (T1-02 Validation)

1. **Restore Target:**
   Restore exclusively into the isolated **Staging Supabase project** (`babin-staging`). **NEVER restore against production**.
2. **Execution Steps:**
   - Verify staging project ref is NOT `sxguwvgoserhdolewibb` (production ref check in `verify-staging-readonly.mjs`).
   - Restore into a **disposable local database first**, never straight into staging: the dump is made with `--clean`, so `psql -f` drops and recreates every object it holds and would overwrite staging. Create a throwaway database (for example a local PostgreSQL 17 container) and run `psql -f <dump-file.sql> "<disposable database URL>"`, then compare it with the source as in `docs/release/duet/06_BACKUP_RECOVERY.md`. Restoring over staging itself is a separate step that needs Babin's yes. *(Corrected 21 Dec 2026, Duet; found by the bug-review thread.)*
   - Execute row-count comparison script comparing staging vs production counts across `bookings`, `clients`, `products`, and `invoices`.
3. **Audit Evidence:**
   Record completion in `PROGRESS.md`: Date, dump file name, byte size, SHA-256 hash, and staging restore verification verdict.
