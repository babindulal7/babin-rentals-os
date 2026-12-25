# DATABASE-BACKUP-REPORT

- **Date:** December 25, 2026
- **Source Project:** `sxguwvgoserhdolewibb` (PostgreSQL `17.6`, `ap-southeast-1`)
- **Backup Timestamp (UTC):** `2026-12-24T22-51-38Z`
- **Tooling:** `pg_dump` / `pg_dumpall` (PostgreSQL `17.12`)
- **Duration:** `247.9` seconds
- **Production Impact:** None (strictly read-only dump; production database unchanged)

## Existing Backup Verification (Phase B)
- **Filename:** `production_backup_2026-12-12T19-47-03-117Z.sql`
- **Size:** `25,781,202` bytes
- **SHA-256:** `2E811A8E86EB25E2E5F0504FA9FB90F5F8D4D899C1E7CEA3D4DC97B2D08903D0`
- **Verified Locations (all 3 identical, originals preserved unchanged):**
  1. `C:\Users\use\db-dumps-preserve-20261225\BabinDatabaseBackups\production\prior-backups\production_backup_2026-12-12T19-47-03-117Z.sql`
  2. `C:\Users\use\Desktop\babin-rentals-os\backups\production_backup_2026-12-12T19-47-03-117Z.sql`
  3. `F:\BabinDatabaseBackups\production\prior-backups\production_backup_2026-12-12T19-47-03-117Z.sql`

## Fresh Production Backup Artifacts (Phase C)
- **Primary Location:** `D:\BabinDatabaseBackups\production\2026-12-24T22-51-38Z\`
- **Secondary Location:** `C:\Users\use\db-dumps-preserve-20261225\BabinDatabaseBackups\production\2026-12-24T22-51-38Z\`
- **Off-Machine Cloud Copy (Google Drive):** Folder ID `1W1Oh8KfVWMr1mYESLz53sssDgUpWRBd1`
- **Encryption:** AES-256-CBC with per-backup random 256-bit key protected via Windows DPAPI (`CurrentUser` scope, `backup_key_2026-12-24T22-51-38Z.dpapi`).

| File | Size (bytes) | SHA-256 |
| :--- | ---: | :--- |
| `production_backup_2026-12-24T22-51-38Z.dump` | `5,122,945` | `25D12CBC41CD0A0DFDBEA02BCADCA4A6167DF5CD9950D5690E4A99F3DC340A07` |
| `production_backup_2026-12-24T22-51-38Z.sql` | `24,674,728` | `69649D8D711890A4599C6370698624402D9A56A9FCF41B83EF4ABD198EFF973C` |
| `production_roles_2026-12-24T22-51-38Z.sql` | `6,816` | `8245C75B6B5C0D93EF8F8B79D42EB9A5B311A3913E4B4207F86EFD74311B0C74` |
| `production_backup_2026-12-24T22-51-38Z.dump.enc` | `5,122,976` | `2D94505553E2E884384F12F97692AD2B671598C748F988B35D75257E1C82EA60` |
| `production_backup_2026-12-24T22-51-38Z.sql.enc` | `24,674,752` | `D43D6647EFC527952CB6B815834B79B554A73D8402828548F67A133EBE00298B` |
| `production_roles_2026-12-24T22-51-38Z.sql.enc` | `6,848` | `92CAE7BF6E284784F3129E097F5B3379982FD26B22642C4FF568C924D0BF29F9` |

## Storage & Configuration Notes
- **Supabase Storage:** `5` buckets, `7` objects verified in `storage.buckets` and `storage.objects`.
- **Secrets & Config:** `.env.local` and Supabase dashboard secrets are excluded from dumps and documented separately in `DATABASE-DISASTER-RECOVERY-SOP.md`.
