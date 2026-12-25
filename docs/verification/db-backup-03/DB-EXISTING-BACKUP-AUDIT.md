# DB-EXISTING-BACKUP-AUDIT

Nothing was deleted or overwritten. Checksums: `DB-BACKUP-SHA256SUMS.txt`.

## Dumps found (production, plain SQL, repo `backups/`, git-ignored)

| File | Created (NPT) | Bytes | COPY tables | Migration rows | Coverage |
|---|---|---|---|---|---|
| `production_backup_2026-11-06T04-45-29-638Z.sql` | 6 Nov 10:31 | 23,497,610 | 235 | 156 | full database |
| `production_backup_2026-11-07T10-48-06-238Z.sql` | 7 Nov 16:34 | 23,497,610 | 235 | 156 | full database |
| `production_backup_2026-12-12T19-47-03-117Z.sql` | 13 Dec 01:33 | 25,781,202 | 289 | 292 | full database |

Format: `pg_dump --clean --if-exists` from PG 17.6. Schemas: `public`, `auth`, `storage`, `realtime`,
`vault`, `supabase_migrations`, `record_editor_private`, `bakery_archive`, `backup_2026_09_08`, `backup_2026_09_22`.
Database identity: the Dec 12 archive-schema and business counts match production lineage.

Business rows in all three: 7 bookings, 1 client, 205 products, 4 invoices, 2 payments, 6 users,
249 archived bookings.

## Copies

| Where | What | State |
|---|---|---|
| `F:\BabinDatabaseBackups\production\prior-backups\` | all three | made today, SHA-256 match, encrypted |
| Google Drive `SUPA BACKUP` (owner-only, private) | Dec 12 dump | present today, 25,781,202 bytes (metadata only; hash not re-read) |
| Google Drive CSV export, 23 Nov | 4 tables | recorded in the P0 ledger; not re-verified |

## Existing restore evidence

- 14 Dec (`backups/restore-drill-20261213/`): Dec 12 dump restored, 0 errors, 12 table counts.
- 24 Dec, another session (`backups/restore-drill-runs/20261224T150000Z-indep/`): 347 of 348 checks passed, verdict FAIL (migration-to-file mapping check).
- `docs/verification/P0-01_RESTORE_DRILL_EVIDENCE_2026-12-23.md` (untracked) declares P0-01 closed. It reports
  payments and invoices as `Rs 0` while the 14 Dec evidence for the same dump records 5,294,600 and 8,637,100 paisa.
  Do not rely on that sign-off.
- The 7 Nov dump is named in the runbook as certified; no restore of it was found.

## Exposure: unencrypted production copies still on disk

| Location | Content |
|---|---|
| `C:\Users\use\Desktop\babin-rentals-os\backups\*.sql` | the three dumps |
| `...\backups\restore-drill-20261213\` | a PG cluster and `fresh-restore-derived.sql` with production data |
| `D:\ClaudeCodeTemp\claude\s\084498495873\scratchpad\pg-drill\data` | another session's running cluster (port 55432) holding a production restore |

Left in place: deletion is on hold and the running cluster belongs to another session.
