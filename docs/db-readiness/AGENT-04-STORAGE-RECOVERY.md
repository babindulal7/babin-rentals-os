# AGENT-04 — Storage Recovery Status (Gate A4-F03)

**Date:** December 25, 2026  
**Status:** **PASS — ENCRYPTED BACKUP, GOOGLE DRIVE REMOTE VERIFICATION & ISOLATED RESTORE VERIFIED**

---

## 1. Execution & Credential Hygiene

- Executed `node scripts/backup-storage-aead.mjs` (`BABIN-AEAD-V1`: AES-256-GCM + `scrypt` DEK wrapping) using locally configured `.env.local` (`SUPABASE_SERVICE_ROLE_KEY`, gitignored via `.gitignore:9`, never committed or logged) and `C:\Users\use\BabinBackupKeys\recovery.key`.
- Plaintext objects were staged transiently on NTFS (`%LOCALAPPDATA%\BabinBackupStaging\storage-aead\2026-12-25T07-39-36-460Z`) with owner-only `icacls` permissions (`restrictPathPermissions`), encrypted to `D:\BabinDatabaseBackups\storage-aead\2026-12-25T07-39-36-460Z`, and plaintext staging deleted immediately.

---

## 2. Encrypted Backup & Google Drive Verification (`9` Artifacts: `7` Objects + Manifest + Key Envelope)

- **Local Backup Set:** `D:\BabinDatabaseBackups\storage-aead\2026-12-25T07-39-36-460Z`
- **Google Drive Parent:** `1W1Oh8KfVWMr1mYESLz53sssDgUpWRBd1`
- **Remote Verification:** Every uploaded artifact was downloaded back via `gdrive readonly download` and verified against its local SHA-256 digest.

| Artifact | Bytes | Local & Remote SHA-256 | Google Drive File ID |
|---|---|---|---|
| `storage_key.aead.json` | `430` | `A1060A17FF8E0A47A80C3B66506D206274AF25507E2416D3BF4EF3B88F5F099D` | `1gHatXx5zMCXnuz-Pht6O1oTIPfzVALSH` |
| `storage-manifest.json` | `4,036` | `97C604646F9DDE98259FB943612FFDE820A438006F6D930BC03A88A1E558047A` | `19vTryPz9-RUYRNlkNbqMRxkvA3DfXmDl` |
| `7d163dfe-..._photo_reset_1793008155888.jpg.enc` | `199,295` | `EC4D1115B2D8C803FC07D55CC94885B51E75C9F7AA289D555CB3EC1E922F732A` | `13C0dthV-QWS9AFITV6npANeZCfU7j0AZ` |
| `149c8175-..._photo_packing_1793370557370.jpg.enc` | `473,182` | `11B65268EB6627CA76CAA7312B8BBA8A31199451F0BB42A9450599B2B190D518` | `1UwgUxRDLrPutcY1UqXXcWl5mDLaTO3oE` |
| `a50c1f43-..._photo_packing_1793008300800.jpg.enc` | `135,083` | `1500D238C20D0A73992F98F525375A4752DBF4CD295187BED5C4C2C17AFDEE92` | `16S46d8nzhVXHuZjWvDb_mdAxGTuaOEPS` |
| `5e6a93fc-..._signature-warehouse-1793131330392.png.enc` | `6,389` | `E589B07B74B4FEEA42CA73B24E81098AEA900F2913DE9D17FF15092772EB3324` | `1dzxKQ1aEjKyf9Yk72X4BPsOIiKgbMmzV` |
| `af3b4804-..._photo_pickup_1793131292220.jpg.enc` | `364,983` | `89D80E604FC198662512DAB1B8919E90C99C0D0AA8C82A3F698A6CEDFD88622F` | `1-32fMGspq1vsBsccayPtSkj94GymnOmM` |
| `cb1d7c0a-..._signature-receiver-1793131304915.png.enc` | `5,764` | `DC3855616B7E907EE9122C06FA0A267B6B8E326D2D8D6C31CBBCE28C1FAEA101` | `1ptVerbpZufyYb2ytViHofK3mX3xqxh2A` |
| `e4fea6a7-..._Screenshot__16_.png.enc` | `263,732` | `0B251E43DFE812E177115A089C441B360184CD4EADFED73C14929FECB1C9F156` | `1pu6NaKq6WLyF4M8zSkggQ50U2eenjExj` |

---

## 3. Isolated Restore Verification (`7/7` Objects, `1,448,204` Bytes)

Executed `node scripts/backup-storage-aead.mjs --restore D:\BabinDatabaseBackups\storage-aead\2026-12-25T07-39-36-460Z <tempOutDir>` using original authenticated metadata (`aadLabel = "evidence/<object_name>"`):
- Restored **`7/7`** objects (`1,448,204` bytes total), zero production writes, temporary plaintext cleaned up after verification:
  - `7d163dfe-..._photo_reset_1793008155888.jpg`: `199,263` B, `plaintextSha256 = 4C721CF053E50DC7F2682566DEAE181040BA9C4132997E83E823441BD6BB3D8C`
  - `149c8175-..._photo_packing_1793370557370.jpg`: `473,150` B, `plaintextSha256 = E36240ACFDA690263F251C35A5056ED3C369744F3DC767B88DB0E490EAD03D92`
  - `a50c1f43-..._photo_packing_1793008300800.jpg`: `135,051` B, `plaintextSha256 = 8AC3853FB06B35BFA25753A10CF0706E1EC396D9D680ECB69FC3DD675DFB9428`
  - `5e6a93fc-..._signature-warehouse-1793131330392.png`: `6,357` B, `plaintextSha256 = 2B4CE8E2E5F7F6AC5B276EA0AB54507BBD50B7D88E54EF461A2ED6FC2D75CAB7`
  - `af3b4804-..._photo_pickup_1793131292220.jpg`: `364,951` B, `plaintextSha256 = 83C846421C4B3D88AA416D4C80691F46FDD06B640B59D71D9DEB0060FB77BC38`
  - `cb1d7c0a-..._signature-receiver-1793131304915.png`: `5,732` B, `plaintextSha256 = F5F6EE18700A998BF8037A90994CE92237DBC165CADE024870D581F738F154E9`
  - `e4fea6a7-..._Screenshot__16_.png`: `263,700` B, `plaintextSha256 = C869C9F62423B59BE9F1317E82ACE00D068EE41410344C7BA084F4E7F837F3AD`
