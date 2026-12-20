# DUET-08 — Backup and recovery

Agent A, 21 Dec 2026. Disposable PostgreSQL 17.12 container on 127.0.0.1, synthetic corpus only (the `duet_upgrade` database from `05_POSTGRES_REHEARSAL.md`). No hosted project was dumped, and no customer data left any system.

## Existing tooling (read)

| Item | What it does | Gap |
|---|---|---|
| `scripts/backup-db.mjs` / `.ps1` | `pg_dump --clean --if-exists --quote-all-identifiers` into a new file (mode 0600, refuses to overwrite), credentials only in the child environment (N-8), `sslmode` must be require/verify; then `check-dump.mjs`; prints SHA-256; reports `restore: NOT VERIFIED` | **No encryption step.** The runbook keeps the dump and its SHA-256 together but says nothing about encrypting it or where it is stored. The dump holds client names, phones and ID numbers. |
| `scripts/check-dump.mjs` | header, completion marker, core tables, row data; warns when the size looks like a seeded database | proves the file is whole, not that it restores (it says so) |
| `scripts/restore-sandbox-drill.mjs` | reads the restored database and counts 12 core tables, writes an evidence report | **counts only the restored side**; nothing compares them with the source, and it expects at least 10 MB |
| Runbook `docs/runbooks/ROUTINE_BACKUP_AND_RESTORE.md` | backup, SHA-256, restore to staging, record in PROGRESS | no restore-time figure, no source-vs-restore comparison, no encryption |

## Restore drill (measured, not hard-coded)

1. Dump: `pg_dump` with the same flags as `backup-db.mjs` → 8,566,033 bytes, SHA-256 `c632dd18d7dda916be32e27b68b5cf8d1bbfa13b45bd55330a23038f98bb26e2`, 0.4 s. `check-dump.mjs`: PASS on header, completion marker, core tables and row data; SUSPECT on size (expected: synthetic data).
2. Restore into an empty database with `psql -v ON_ERROR_STOP=1`: exit 0, 0 errors, 1.7 s.
3. Compare source and restore:
   - **Every table's row count:** 189 tables, 5,775 rows — identical.
   - **Money and stock** (`snapshot.sql`): invoices 120 / total 7,846,892.00 / paid 3,154,425.40 / outstanding 4,692,466.60; payments 93 / 3,154,425.40; deposits 89 / received 582,500.00; products 70; units 220; live reservations 210; booking line units 18 — identical.
   - **Catalogue** (`catalogue.sql`: functions, policies, table and column grants, triggers, columns) — identical hashes.

## Recovery runbook additions (proposed; Babin approves)

1. After `backup-db.ps1`, **encrypt the dump** before it leaves the machine (for example a 7-Zip AES-256 archive with a passphrase kept apart from the file) and record the SHA-256 of both files. *Open as D-9: which tool and where copies are kept.*
2. Restore into a disposable PostgreSQL 17 first, never into staging or live directly. The database needs the Supabase roles (`anon`, `authenticated`, `service_role`, `supabase_admin`, `authenticator`) and the `auth` schema to exist, or the grants in the dump fail.
3. Run `docs/release/duet/tools/snapshot.sql`, `catalogue.sql` and the per-table count on the source (read-only) and on the restore; every figure must match. Keep both outputs with the dump's SHA-256.
4. Recovery time on this data: under 3 seconds dump plus restore. A real staging or live dump is larger; time it once in the drill.

## Data-loss risks

- Anything written after the last dump is lost on restore; the trial needs a dump before each migration batch (already in the apply plan) and at the end of each trial day.
- Storage objects (ID photos, evidence, documents) are **not** in a database dump. They need their own copy from Supabase Storage. Not covered by any script today (gap).
- A revert that drops data is refused by the guards in `supabase/rollbacks/` (R-1221.3), so forward recovery is the default.
