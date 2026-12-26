# AGENT-04 — Staging Database Audit (Read-Only)

**Audit Date:** December 25, 2026  
**Project:** `babin-staging` (`klhmsrunqrdxjudyhnkm`)  
**Region:** `ap-southeast-1`  
**Method:** Read-only `execute_sql` via `supabase_mcp` (zero writes, zero schema changes, zero PII/secrets exposed).

---

## 1. Engine & Capacity Comparison vs Production

| Property | Staging (`klhmsrunqrdxjudyhnkm`) | Production (`sxguwvgoserhdolewibb`) | Drift / Note |
|---|---|---|---|
| PostgreSQL Version | `17.11` (`x86_64`) | `17.6` (`aarch64`) | Staging is 5 minor patches ahead |
| Database Size | `37,451,443` bytes (~`35.72 MB`) | `58,403,987` bytes (~`55.70 MB`) | Prod larger due to 3 legacy archive schemas |
| Active Connections / Max | `7` / `60` | `6` / `60` | Healthy |
| Non-System Schemas | `10` | `13` | Staging lacks `backup_2026_09_08`, `backup_2026_09_22`, `bakery_archive` |
| `public` Base Tables | `188` | `187` | +1 table on Staging |
| `public` Views | `51` | `49` | +2 views on Staging |
| `public` Functions | `343` | `328` | +15 functions on Staging |
| `public` Non-Internal Triggers | `208` | `199` | +9 triggers on Staging |
| `public` Constraints | `1,451` | `1,442` | +9 constraints on Staging |
| `public` Indexes | `772` | `771` | +1 index on Staging |
| `public` RLS Policies | `386` | `382` | +4 policies on Staging |
| `public` Tables Without RLS | **`0`** | **`0`** | **100% RLS enabled on both** |
| Applied Migrations | `316` | `309` | Staging has unpromoted migrations (`0291`, `0293`, `0294`, `0296`, `0297`, `0301`, `0303`, `0334`) |

---

## 2. Staging Row Counts & Operational State

| Entity | Staging Count | Production Count |
|---|---:|---:|
| Total `public` Rows (all tables) | **`1,197`** | **`1,103`** |
| `auth.users` | `21` | `5` |
| `storage.buckets` / `storage.objects` | `5` / `55` | `5` / `7` |
| `public.clients` | `5` | `0` |
| `public.bookings` | `16` | `0` |
| `public.booking_lines` | `15` | `0` |
| `public.payments` | `6` | `0` |
| `public.invoices` | `6` | `0` |
| `public.security_deposits` | `0` | `0` |
| `public.products` | `17` | `204` |
| `public.product_units` | `30` | `28` |
| `public.users` | `22` | `6` |
| `public.audit_events` | `464` | `508` |
| `public.evidence_files` | `15` | `7` |

---

## 3. Extensions & Dependencies

- Extensions identical to Production: `plpgsql` (`1.0`), `pgcrypto` (`1.3`), `uuid-ossp` (`1.1`), `btree_gist` (`1.7`), `pg_stat_statements` (`1.11`), `supabase_vault` (`0.3.1`).
- Foreign keys `public` → `auth`: `5`.
- `storage` triggers: `11`; `storage` RLS policies: `16`.
- **Key Finding:** Staging (`316` migrations) and Production (`309` migrations) have **diverged**. Staging already has `0291`, `0293`, `0294`, `0296`, `0297`, `0301`, `0303`, `0322`, and `0334_purchase_request_owner_threshold` applied, while Production has `0260`, `0261`, `0271` (missing/unnumbered on Staging) and `0305`/`0322`.
