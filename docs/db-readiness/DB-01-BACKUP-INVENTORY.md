# DB-01 — Backup Inventory

- **Date:** December 25, 2026
- **Production Project:** `sxguwvgoserhdolewibb` (`PostgreSQL 17.6`, `ap-southeast-1`)
- **Staging Project:** `klhmsrunqrdxjudyhnkm` (`PostgreSQL 17.11`, `ap-southeast-1`)
- **Disk Space Verified:** `D:` 118.33 GB free | `C:` 38.45 GB free | `F:` 334.99 GB free (F: not used as sole destination due to prior data-loss history)

## Existing Backups (Preserved Unchanged)
| Filename | Timestamp (UTC) | Size (bytes) | Locations | Status |
| :--- | :--- | ---: | :--- | :--- |
| `production_backup_2026-12-12T19-47-03-117Z.sql` | `2026-12-12T19-47-03Z` | `25,781,202` | `C:\Users\use\db-dumps-preserve-20261225\BabinDatabaseBackups\production\prior-backups\`<br>`C:\Users\use\Desktop\babin-rentals-os\backups\`<br>`F:\BabinDatabaseBackups\production\prior-backups\` | **VERIFIED (3 identical copies)** |

## Fresh Production Backups (`2026-12-24T22-51-38Z`)
| Filename | Size (bytes) | Primary (`D:`) | Secondary (`C:`) | Cloud (Google Drive `1W1Oh8KfVWMr1mYESLz53sssDgUpWRBd1`) |
| :--- | ---: | :--- | :--- | :--- |
| `production_backup_2026-12-24T22-51-38Z.dump` | `5,122,945` | Present | Present | Encrypted `.enc` uploaded (`1K26ukraKgT4qgwP6__zgznYn6IhqdW-c`) |
| `production_backup_2026-12-24T22-51-38Z.sql` | `24,674,728` | Present | Present | Encrypted `.enc` uploaded (`1viC_CjHilxRAUN2RemlaUvuuieAgs2t2`) |
| `production_roles_2026-12-24T22-51-38Z.sql` | `6,816` | Present | Present | Encrypted `.enc` uploaded (`1f-QRYQ-ZhjgHPxaKawWeXbr9LG6Weoof`) |
| `backup_key_2026-12-24T22-51-38Z.dpapi` | `262` | Present | Present | Uploaded (`1OXFHiSuRn0hxXSgXJS68jeKBbE8nMeUR`) |
