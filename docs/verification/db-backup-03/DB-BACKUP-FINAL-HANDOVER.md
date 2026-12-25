# DB-BACKUP-FINAL-HANDOVER

To: Owner (Babin Dulal) · Coordinator: Remaining OS todos · 24 Dec 2026

## Status

**24 Dec ruling:** the Owner ruled "keep it". The production backup and restore are valid under DB-BACKUP-03; the earlier hold on them is lifted. See `RULINGS-2026-12-24.md`.

**Database backup: ready. Disaster recovery: NOT ready. P0-01: stays open.**

## Where the backups are

`F:\BabinDatabaseBackups\` (external NTFS drive, encrypted, your account only)

- `production\2026-12-24T00-23-21-976Z\` — fresh production backup
- `production\prior-backups\` — copies of the 6 Nov, 7 Nov, 12 Dec dumps
- `staging\2026-12-24T00-19-56-127Z\` — fresh staging backup
- `recovery-evidence\` — both restored clusters (stopped) and logs
- `tools\` — export, restore and compare scripts

## Results

| | Staging | Production |
|---|---|---|
| Export | exit 0, no warnings | exit 0, no warnings |
| Restore | exit 1, 3 explained `supabase_vault` errors | same |
| Tables matching (count + content) | 238 / 238 | 290 / 290 |
| Numeric totals and status counts | all | all |
| Unexplained catalog differences | 0 | 0 |

## Failed or incomplete requirements

1. **Hosted service recovery not demonstrated.** Local database restore only.
2. **No managed backups or PITR** (Free plan). Dashboard page not inspected (needs your sign-in).
3. **Storage files not backed up** (production: 7 evidence files).
4. **`booqable-proxy` is deployed with no source in the repo.**
5. **Encryption key not yet exported** — single point of failure.
6. **One copy only** of today's backups, on one external drive. No off-site copy was authorized by name; none was made.
7. **No backup schedule.**
8. `supabase_vault` cannot be restored on plain PostgreSQL (0 secrets today).
9. Unencrypted production copies remain on C: and D: (see the existing-backup audit).

## Questions for you

1. Production's 7 bookings, 1 client, 4 invoices, 2 payments, 1 product and 2 units present on 12 Dec are gone, with no audit record. Did you remove them as test data?
2. May I export the Storage files and the `booqable-proxy` source into the same encrypted store?
3. May the unencrypted old copies be removed once you confirm the encrypted copies?
4. Is F: enough, or should an encrypted off-site copy go to Google Drive?

## Why P0-01 stays open

The restore-to-local requirement is met and evidenced. Not met: the runbook's expected live business rows
(production has none), and recovery of the hosted service. The 23 Dec "closed" evidence file should not be used.

## Strict holds respected

No hosted migration, production change, staging overwrite, hosted restore, ledger repair, paid service,
push, CI run, PR merge or backup deletion. Hosted databases were read only.

## Overlap to resolve

The session "Cloudflare trial audit" holds a task DB-READINESS-02 with the same scope. I messaged it and had no reply.
