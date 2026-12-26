# AGENT-04 — Auth, Edge, Storage & Recovery-Key Inventory

**Date:** December 25, 2026  
**Production:** `sxguwvgoserhdolewibb` (`PostgreSQL 17.6`, `ap-southeast-1`)

---

## 1. Windows-Independent Recovery Key Escrow

- **Local Key Location (Windows):** `C:\Users\use\BabinBackupKeys\recovery.key` (stored **outside** all backup folders, never uploaded to Google Drive, never committed to GitHub).
- **Windows-Independent Access Procedure:**
  1. Owner stores a copy of `recovery.key` in an **offline password manager / hardware-backed vault** (accessible from Mac & mobile) and optionally an encrypted physical USB key stored off-site.
  2. On macOS (or any POSIX host with Node.js), decrypt any `.enc` backup using:
     ```bash
     BABIN_BACKUP_KEY="<from-owner-vault>" node scripts/backup-crypto.mjs decrypt <file>.enc <file>
     ```

---

## 2. Production Storage Objects Inventory (`7` Objects, `1,448,204` Bytes)

*(Reconciled: exact sum of the 7 objects below is `1,448,204` bytes; earlier `1,441,054` header was a `7,150`-byte arithmetic typo.)*

All 7 production objects reside in the private `evidence` bucket (metadata queried read-only from `storage.objects`; no binary data committed):

| Bucket | Object Path | Size (bytes) | MIME Type |
|---|---|---:|---|
| `evidence` | `2765f22b-ac2e-4a5e-80b5-059b73ec3368/direct/7d163dfe-d652-4544-a0ed-cd20c42c2e9d_photo_reset_1793008155888.jpg` | `199,263` | `image/jpeg` |
| `evidence` | `9cc945e1-6ee9-4829-8681-7304a06a9a23/1d35cf16-3594-82ff-a7c3-301a1d28a078/149c8175-ba1f-4f9c-9b3f-2937edaba6a6_photo_packing_1793370557370.jpg` | `473,150` | `image/jpeg` |
| `evidence` | `9cc945e1-6ee9-4829-8681-7304a06a9a23/1d35cf16-3594-82ff-a7c3-301a1d28a078/a50c1f43-a725-4280-8dbd-a70686cf9e7b_photo_packing_1793008300800.jpg` | `135,051` | `image/jpeg` |
| `evidence` | `d178d982-9ff2-44de-8d56-4552ac69a906/64e20201-1d71-8fce-b73c-b464c6ed08a6/5e6a93fc-7470-4a16-96d1-4cde3beb81a8_signature-warehouse-1793131330392.png` | `6,357` | `image/png` |
| `evidence` | `d178d982-9ff2-44de-8d56-4552ac69a906/64e20201-1d71-8fce-b73c-b464c6ed08a6/af3b4804-0053-4def-93a5-81ce61418750_photo_pickup_1793131292220.jpg` | `364,951` | `image/jpeg` |
| `evidence` | `d178d982-9ff2-44de-8d56-4552ac69a906/64e20201-1d71-8fce-b73c-b464c6ed08a6/cb1d7c0a-522f-493c-9d17-bd8ac52e6b27_signature-receiver-1793131304915.png` | `5,732` | `image/png` |
| `evidence` | `d178d982-9ff2-44de-8d56-4552ac69a906/64e20201-1d71-8fce-b73c-b464c6ed08a6/e4fea6a7-082d-4b1f-a3d2-e0c1723fb70d_Screenshot__16_.png` | `263,700` | `image/png` |

- **Automated AEAD Storage Backup Script:** `scripts/backup-storage-aead.mjs` (**Gate `A4-F03` PASS** on `2026-12-25T07-39-36-460Z`: `7/7` objects encrypted with `BABIN-AEAD-V1`, `9/9` artifacts uploaded to Google Drive & download-back SHA-256 verified, isolated restore `7/7` verified; see `AGENT-04-STORAGE-RECOVERY.md`).

---

## 3. Auth, Edge & Secrets Recovery Inventory (Names Only — Zero Secret Values)

| Domain | Component | Source of Truth / Recovery Action |
|---|---|---|
| **Auth** | `auth.users` (`5` rows), `5` FKs `public → auth` | Included in `pg_dump` |
| **Auth Config** | Site URL, Redirect URLs, Minimum Password Length (`8` per `DEC-UAT2-8` / `R-1225.8` in `supabase/config.toml`, superseding `DOC-OD-12`), `lower_upper_letters_digits_symbols`, no periodic expiry, SMTP, JWT secret | **NOT in `pg_dump`** — record in Owner vault & re-apply via Supabase Dashboard |
| **Edge Functions** | `auth-login-gate`, `calendar-feed`, `client-unsubscribe`, `morning-digest`, `pay-init`, `pay-verify`, `push-send`, `rider-link`, `send-email`, `_shared` | Code in `supabase/functions/`; re-deploy via `supabase functions deploy` |
| **Edge Secrets** | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`, `RESEND_API_KEY`, `ALLOWED_ORIGINS` (verified via `Deno.env.get` in `supabase/functions/`, including `auth-login-gate`) | **NOT in `pg_dump`** — store in Owner vault; re-set via `supabase secrets set` |
| **Vault** | `vault.secrets` (`0` rows on Production) | Verified empty on Production |
