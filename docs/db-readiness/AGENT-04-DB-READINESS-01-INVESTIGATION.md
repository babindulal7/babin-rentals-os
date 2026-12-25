# AGENT-04 — DB-READINESS-01 Contradiction Investigation

**Date:** December 25, 2026  
**Project:** Babin Rentals OS  
**Production Instance:** `sxguwvgoserhdolewibb` (`PostgreSQL 17.6`, `ap-southeast-1`)

---

## 1. The Reported Contradiction

Two seemingly conflicting figures appeared in project records:
1. **`1,103` restored rows** (reported in `PROGRESS.md` and `docs/db-readiness/DB-04-DATA-RECONCILIATION.md`).
2. **`0` clients, `0` bookings, and `0` payments** (reported in `PROGRESS.md` and `DB-04-DATA-RECONCILIATION.md`).
3. Additionally, `docs/verification/P0-01_RESTORE_DRILL_EVIDENCE_2026-12-23.md` reported `clients = 1`, `bookings = 7`, `booking_lines = 42`, `payments = 2`, `products = 205`, `product_units = 30`.

---

## 2. Independent Live Verification (Read-Only SQL)

AGENT-04 executed read-only queries directly against live Production (`sxguwvgoserhdolewibb`) via `supabase_mcp`:

| Metric | Live Production Value | Verification Method |
|---|---:|---|
| Exact total rows across all `187` `public` base tables | **`1,103`** | `query_to_xml('SELECT count(*) ...')` across `information_schema.tables` |
| `public.clients` | **`0`** | `SELECT count(*) FROM public.clients` |
| `public.bookings` | **`0`** | `SELECT count(*) FROM public.bookings` |
| `public.booking_lines` | **`0`** | `SELECT count(*) FROM public.booking_lines` |
| `public.payments` | **`0`** | `SELECT count(*) FROM public.payments` |
| `public.security_deposits` | **`0`** | `SELECT count(*) FROM public.security_deposits` |
| `public.invoices` | **`0`** | `SELECT count(*) FROM public.invoices` |
| `public.products` | **`204`** | `SELECT count(*) FROM public.products` |
| `public.product_units` | **`28`** | `SELECT count(*) FROM public.product_units` |
| `public.users` | **`6`** | `SELECT count(*) FROM public.users` |
| `public.evidence_files` | **`7`** | `SELECT count(*) FROM public.evidence_files` |
| `public.audit_events` | **`508`** | `SELECT count(*) FROM public.audit_events` |
| `public.glossary_terms` | **`265`** (est. `pg_stat_user_tables`) | System/reference dictionary |

---

## 3. Root-Cause Resolution

There is **no error** in the `1,103` vs `0` figures — they measure **different table sets** on the same pre-launch production database (`sxguwvgoserhdolewibb`):
1. **`1,103` rows** is the **aggregate row count across all 187 `public` tables**, dominated by non-transactional operational, catalog, and reference tables (`audit_events`: 508, `glossary_terms`: ~265, `products`: 204, `product_units`: 28, `message_templates`: ~9, `delivery_zones`: ~7, `evidence_files`: 7, `users`: 6, `membership_plans`: ~5, `saved_views`: ~5, `cron_schedules`: ~3, `settings`: 1, etc.).
2. **`0` clients / `0` bookings / `0` payments** reflects the **pre-launch clean transactional state** of Production as of `2026-12-24T22-51-38Z` and `2026-12-25T02:15Z`.
3. **Why `P0-01_RESTORE_DRILL_EVIDENCE_2026-12-23.md` showed `1` client, `7` bookings, `2` payments:** That drill restored the **older December 12 backup** (`production_backup_2026-12-12T19-47-03-117Z.sql`) into `babin_restore_sandbox`. Those pre-launch test rows were subsequently cleaned up on Production between December 12 and December 24.
4. **Why Staging (`klhmsrunqrdxjudyhnkm`) differs:** Staging is a separate database with `1,197` total `public` rows, `5` clients, `16` bookings, and `6` payments.
