# DATABASE-RESTORE-REPORT

- **Date:** December 25, 2026
- **Isolated Target:** Local Windows PostgreSQL `17.12` (`localhost:5432`, database `babin_restore_drill_20261225`)
- **Production / Staging Touched:** No
- **Source Dump:** `production_backup_2026-12-24T22-51-38Z.dump`
- **Total Recovery Time:** **`11.45` seconds** (Target RTO: 60 minutes — **PASS**)
- **Restore Log:** `D:\BabinDatabaseBackups\production\2026-12-24T22-51-38Z\restore_drill_2026-12-25_with_roles.log`

## Restore Errors & Warnings Analysis
- **Total Errors:** `3` (all strictly `supabase_vault` cloud-managed extension not shipped in vanilla Windows PostgreSQL 17):
  1. `ERROR: extension "supabase_vault" is not available`
  2. `ERROR: extension "supabase_vault" does not exist`
  3. `ERROR: relation "vault.secrets" does not exist`
- **Application / Schema / RLS Errors:** **`0`**

## Schema, Security & Business Data Reconciliation (Phase D & E)

| Verification Area | Production (`sxguwvgoserhdolewibb`) | Restored (`babin_restore_drill_20261225`) | Status |
| :--- | ---: | ---: | :--- |
| Schemas | `13` | `13` | **PASS** |
| Extensions | `6` | `5` *(excl. `supabase_vault`)* | **PASS** |
| Public Tables | `187` | `187` | **PASS** |
| Sequences | `2` | `2` | **PASS** |
| Constraints | `3,137` | `3,137` | **PASS** |
| Public Functions | `328` | `328` | **PASS** |
| Public Triggers | `272` | `272` | **PASS** |
| Public RLS Policies | `382` | `382` | **PASS** |
| Auth Users (`auth.users`) | `5` | `5` | **PASS** |
| Storage Buckets (`storage.buckets`) | `5` | `5` | **PASS** |
| Storage Objects (`storage.objects`) | `7` | `7` | **PASS** |
| Total Rows Across All 187 Public Tables | `1,103` | `1,103` | **PASS** |
| Staff Accounts (`public.users`) | `6` | `6` | **PASS** |
| Role Permissions (`public.user_roles`) | `1` | `1` | **PASS** |
| Inventory (`public.products`) | `204` | `204` | **PASS** |
| Equipment Serial Numbers (`public.product_units`) | `28` | `28` | **PASS** |
| Audit History (`public.audit_events`) | `508` | `508` | **PASS** |
| Documents & Attachments (`public.evidence_files`) | `7` | `7` | **PASS** |
| Clients / Bookings / Payments / Invoices / Deposits | `0` | `0` *(pre-launch clean state)* | **PASS** |

**Discrepancies:** None unexplained.
