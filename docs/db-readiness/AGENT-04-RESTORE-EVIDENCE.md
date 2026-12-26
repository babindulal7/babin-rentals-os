# AGENT-04 — Restore Evidence

**Date:** December 25, 2026

---

## 1. Local Isolated Restore Drill (DB-READINESS-01 Evidence)

- **Target Instance:** Local Windows PostgreSQL `17.12`, database `babin_restore_drill_20261225` (confirmed present via `psql -lqt`).
- **Source Snapshot:** `production_backup_2026-12-24T22-51-38Z.dump` (`5,122,945` bytes).
- **Duration:** `11.45s` (recorded in `DB-03-RESTORE-EVIDENCE.md`).
- **Errors:** `3` non-fatal cloud-extension errors (`supabase_vault` / `vault.secrets` unavailable in vanilla PG17); `0` errors in `public`, `auth`, `storage`, RLS policies, functions, triggers, sequences, or constraints.
- **AGENT-04 Independent Local `psql` Verification:** Queried `babin_restore_drill_20261225` directly via `psql`: `187` `public` tables, `204` `products`, `28` `product_units`, `0` `clients`, `0` `bookings`, `0` `payments`, `309` `schema_migrations` — exact match to live Production (`sxguwvgoserhdolewibb`). Also verified `scripts/db-backup-proposed.ps1 -DryRun` (`DryRun=True RetentionDeletion=False`, exit `0`).
- **Resource Guard Note:** AGENT-04 did **not** re-run a heavy `pg_restore` on this host because CPU load remained at `100%` (free RAM `3.55 GB`) with 20+ `postgres` processes and multiple agent sessions running.

---

## 2. Off-Machine Restore Drill (Google Drive AEAD Copy — PASSED)

- **Status:** **PASSED (`2026-12-25T02-29-23Z`)**
- **Source:** Google Drive folder `1W1Oh8KfVWMr1mYESLz53sssDgUpWRBd1` (`production_backup_2026-12-25T02-29-23Z.dump.enc`, ID `1_l_SQ8mCW_2PuQtLpE5ffciqXs9iDNTr`, `4.9 MB`; `production_roles_2026-12-25T02-29-23Z.sql.enc`, ID `1EikeWo3tdom-p93I2BYoxLU2x8ltzGQk`, `6.7 KB`).
- **Download SHA-256 Verification:**
  - `dump.enc`: `4A767B3DF0A707381DD42D2BA51CE87452D61D8444FAF9EC9431FA0A13A2135D` (exact match to `SHA256SUMS.txt`).
  - `roles.sql.enc`: `8DDB3B5FCA138E4995C25483B66A3E472590DB03574FE72093CA79F858AB00D8` (exact match to `SHA256SUMS.txt`).
- **Decryption:** `AES-256-GCM + scrypt` (`scripts/backup-crypto.mjs`) using separate key `C:\Users\use\BabinBackupKeys\recovery.key`:
  - Decrypted `dump` (`5,122,946` bytes): SHA-256 `09EEE7A8EE81837DD31FB0BCCDA31D9CCFCD3606DFF6CF23F6EF4E8AD660E1EB` (exact match).
- **Restore Target & Duration:** Isolated local PostgreSQL `17.12` (`babin_offmachine_drill_20261225`) in **`23.49s`** (3 expected `supabase_vault` / `vault.secrets` errors; `0` errors in `public`, `auth`, `storage`, functions, constraints, triggers, or RLS).
- **Reconciliation & Functional Verification:**
  - `13` schemas, `187` `public` base tables, `1,103` exact `public` rows, `328` functions, `1,442` constraints (`4` GiST exclusion constraints), `382` RLS policies (`33` `auth_can_view_money` policies, `0` tables without RLS), `5` `auth.users`, `5` `storage.buckets`, `7` `storage.objects`, `309` `schema_migrations`, `204` active `products`, `28` `product_units`, `13` `number_sequences`, `1` `settings`, `4/4` critical RPCs (`create_booking`, `apply_booking_stage_transition`, `next_document_number`, `auth_can_view_money`), `0` `clients`/`bookings`/`payments`.
- **Mac Secondary Destination:** Pending physical Mac host transfer & restore execution.

---

## 3. Phase 3 Hardening: Grants/Ownership, Freshness Monitor & Populated Synthetic Check

- **Grants & Ownership Finding:** Inspection of `production_backup_2026-12-25T02-29-23Z.dump` (`pg_restore -l | Select-String "ACL"`) found `0` `ACL` entries because `--no-owner --no-privileges` was active, which stripped `anon`/`authenticated`/`service_role` grants (`21`/`292`/`326` routine `EXECUTE` grants on live Production) down to `PUBLIC`/`postgres` only on the drill DB. **Fixed:** `scripts/db-backup-proposed.ps1` now dumps **with** owner and privileges (`pg_dump --format=custom`) alongside `pg_dumpall --roles-only`.
- **Freshness & Integrity Monitor:** `scripts/check-backup-freshness.ps1` verified `2026-12-25T02-29-23Z` as `HEALTHY` (`ageHours: 0.2`, `mismatches: []`, exit `0`).
- **Hardened Locking & Credentials:** `scripts/db-backup-proposed.ps1 -DryRun` verified OS named Mutex (`Global\BabinRentalsDBBackupLock`), `PGPASSFILE` zero-CLI-arg credentials, and `gdrive readonly info --json` remote size verification.
- **Populated Synthetic Recovery Check:** Inside a rolled-back transaction on `babin_offmachine_drill_20261225`, inserted synthetic `public.clients` (`C-9999`) and `public.bookings` (`99990001`), confirming `clients_client_code_format`, `bookings_booking_no_is_digits`, and foreign-key integrity (`INSERT 0 1` each, clean `ROLLBACK`).
