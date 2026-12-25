# DB — Supabase Storage and Vault Recovery Report (`FIX-07`)

- **Date:** 2026-12-25
- **Source Verified:** `babin_restore_drill_20261225` (restored from `sxguwvgoserhdolewibb` backup `2026-12-24T22-51-38Z`) + full scan of all 374 RC24 migrations.

## 1. Supabase Vault Dependency Analysis

During local PG17 restore, exactly **3 errors** occurred:
1. `ERROR: extension "supabase_vault" is not available`
2. `ERROR: extension "supabase_vault" does not exist`
3. `ERROR: relation "vault.secrets" does not exist`

- **Application Migration Scan (`supabase/migrations/*.sql`):** **0 references** to `vault.` or `supabase_vault` across all 374 migrations.
- **Conclusion:** All 3 errors are Supabase-managed platform internals. No Babin Rentals OS table, function, trigger, or RLS policy depends on `vault.secrets`.
- **Supported Recovery Procedure:** On a hosted Supabase project restore, `supabase_vault` is pre-installed by the platform. Secrets (API keys, SMTP, JWT secret, webhooks) are restored manually from the owner's offline password manager into Supabase Dashboard → Project Settings → Vault/Edge Function Secrets.

## 2. Supabase Storage Inventory & Recovery Procedure

Metadata verified in `storage.buckets` (5 buckets) and `storage.objects` (7 objects):

| Bucket | Public | Object Count | Objects |
| :--- | :--- | ---: | :--- |
| `catalogue` | `true` | 0 | — |
| `documents` | `false` | 0 | — |
| `evidence` | `false` | 7 | 4 photos (`.jpg`/`.png`), 2 signatures (`.png`), 1 screenshot (`.png`) |
| `problem-reports` | `false` | 0 | — |
| `request-ids` | `false` | 0 | — |

> **Critical Note:** `pg_dump` backs up Storage **metadata** (`storage.buckets`, `storage.objects`), **NOT binary object payloads** (stored in S3-compatible object storage).

### Separate Storage Backup & Recovery Procedure
1. **Backup:** Use Supabase Storage API / `rclone` (S3-compatible endpoint) with service-role credentials (never committed) to sync all 5 buckets to `D:\BabinDatabaseBackups\storage\<timestamp>\` with `SHA256SUMS.txt` and encrypt with the portable recovery key.
2. **Recovery:** After DB restore, recreate/verify bucket policies, upload binary objects preserving exact `<bucket>/<path>` keys, and verify HTTP 200 + SHA-256 match against `storage.objects`.

## 3. Auth & Platform Configuration Checklist (Verify Separately in Dashboard)

- Auth providers (Email/Password, min password length = 8 per O-78, email confirmation required).
- MFA / AAL2 enforcement for money roles (`0267`).
- Site URL & Redirect URLs (production domain + `/auth/callback`).
- Custom SMTP credentials & Edge Function secrets (stored outside Git and DB dumps).
