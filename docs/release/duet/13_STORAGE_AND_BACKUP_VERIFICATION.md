# Staging backup and photo/document backup: how to verify

This is the bug-review thread's procedure, written 22 Dec 2026. Nothing in it has been run against staging except the read-only queries under "Source figures".
Database backups were already checked on synthetic data in `06_BACKUP_RECOVERY.md`. This file is the staging-specific checklist.

## Source figures (staging, read-only, 21 Dec 2026 19:18:56 UTC)

These figures are only true until someone next uses staging. Read them again just before the backup.

| Figure | Value |
|---|---|
| `schema_migrations` rows | 314 (newest 0303) |
| Public tables | 188 |
| bookings · clients · invoices · invoice lines | 14 · 3 · 4 · 2 |
| invoice total · paid · outstanding (NPR) | 581,952.26 · 16,951.13 · 565,001.13 |
| payments · sum (NPR) | 4 · 16,951.15 |
| deposits | 0 |
| products · units · live reservations · line units | 17 · 30 · 1 · 2 |
| `auth.users` | 18 |
| `storage.objects` rows | 51 |
| Catalogue md5: functions | `b77930c6cc5eb7f0214a52a300da66ca` |
| Catalogue md5: policies | `bcb197778783a0222013ea9940ecf66a` |
| Catalogue md5: table grants | `17e866e09af42fc8d6004012bd6f10ac` |
| Catalogue md5: triggers | `3923ffa62d12c9af1affd60556bcbc3e` |
| Catalogue md5: columns | `fe7a19d1a4dadc6e335d33f679a43611` |

The payments sum is NPR 0.02 more than the amount paid on invoices. That is two NPR 0.01 test payments with no invoice. This was already in the data, it is not caused by any migration, and it shows only that the figures were read with care.

## A. Database backup (Babin runs it on his own machine)

1. Confirm the target is `babin-staging` (`klhmsrunqrdxjudyhnkm`), not live.
2. Run `.\scripts\backup-db.ps1 -BackupFile <new file name>` and paste the staging connection string when it asks.
   - Pass: it prints `validation: PASS`, a byte count and a SHA-256.
   - It also prints `restore: NOT VERIFIED`. That is expected, and step 4 is what verifies the restore.
3. Run `npm run check:dump -- <file>` a second time. Pass: header, completion marker, core tables and row data. A SUSPECT on size is expected, because staging is small.
4. **Restore into a disposable PostgreSQL 17, never into staging or live.**
   - `docs/runbooks/ROUTINE_BACKUP_AND_RESTORE.md` line 38 (§2) still says `psql -f <dump> "$BABIN_STAGING_DB_URL"`. The dump was made with `--clean --if-exists`, so following that line overwrites staging. Use the disposable database from `06_BACKUP_RECOVERY.md`.
5. On the restore, run `docs/release/duet/tools/snapshot.sql`, `catalogue.sql` and `counts.sql`. On staging, run the same three, read-only, at backup time.
   - Pass: every figure and every md5 matches.
6. Keep the SHA-256, the two sets of outputs and the time it took. Encrypting the dump is decision D-9, which is still open.

**Gate passes when** steps 2, 3 and 5 pass on the same file.

## B. Photos and documents (Supabase Storage): not covered by any script today

A database dump holds only the `storage.objects` rows, which are names and sizes. The file contents are not in it, so a restore brings back records pointing at missing files.

Staging buckets on 21 Dec 2026, read-only:

| Bucket | Public | Files | Size | Newest |
|---|---|---|---|---|
| `catalogue` | yes | 0 | 0 | — |
| `documents` | no | 38 | 2.4 kB | 19 Dec |
| `evidence` | no | 11 | 3.7 MB | 20 Dec |
| `problem-reports` | no | 0 | 0 | — |
| `request-ids` | no | 2 | 174 B | 11 Dec |

Procedure. It needs Babin's yes on D-9 for the encryption and storage location, and someone signed in to his Supabase account:

1. List the objects in each private bucket: bucket, name, size, `created_at` and `metadata->>'mimetype'`. Save the list.
2. Download every object. Either use the Supabase CLI (`supabase storage cp -r ss:///<bucket> <folder> --experimental`; check the flags with `supabase storage cp --help` first) while signed in as Babin, or the dashboard for a bucket this small.
3. For each file, compute the SHA-256 and compare the size with the listing.
   - Pass: the file count per bucket equals the listing (38, 11 and 2 today), and every size matches.
4. Encrypt the folder as for the database dump (D-9), and keep it apart from the database dump.
5. Restore test: upload one file from each bucket into a **disposable** project or bucket, download it again, and compare the SHA-256.

`documents` and `request-ids` can hold client ID images, so these copies are sensitive. Encrypt them before they leave Babin's machine.

**Gate passes when** every private bucket's file count and sizes match the listing, and one file per bucket has made the round trip.

## What blocks these gates now

- A: Babin needs to run the backup. Agents have no staging connection string, and Babin keeps it that way (N-8).
- B: D-9 is open, the storage copy needs Babin's Supabase sign-in, and no script exists yet. An agent could write one, read-only against Storage, if Babin asks.
