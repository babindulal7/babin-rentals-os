# AGENT-04 — Production Database Audit (Read-Only)

**Audit Date:** December 25, 2026  
**Project:** `babindulal7's Project` (`sxguwvgoserhdolewibb`)  
**Region:** `ap-southeast-1`  
**Method:** Read-only `execute_sql` via `supabase_mcp` (zero writes, zero schema changes, zero PII/secrets exposed).

---

## 1. Engine & Capacity

| Property | Observed Value |
|---|---|
| PostgreSQL Version | `PostgreSQL 17.6 on aarch64-unknown-linux-gnu, compiled by gcc (GCC) 15.2.0, 64-bit` (`17.6.1.121`) |
| Database Name | `postgres` |
| Database Size | `58,403,987` bytes (~`55.70 MB`) |
| Active Connections / Max | `6` / `60` |
| Applied Migrations (`supabase_migrations.schema_migrations`) | `309` |

---

## 2. Schema Inventory (`13` Non-System Schemas)

| Schema | Tables | Views | Notes |
|---|---:|---:|---|
| `public` | 187 | 49 | Application schema |
| `auth` | 27 | 0 | Supabase Auth (`5` `auth.users`) |
| `storage` | 10 | 0 | Supabase Storage (`5` buckets, `7` objects) |
| `realtime` | 8 | 0 | Supabase Realtime |
| `supabase_migrations` | 1 | 0 | Migration ledger (`309` rows) |
| `vault` | 1 | 1 | Supabase Vault (`supabase_vault` `0.3.1`) |
| `extensions` | 0 | 2 | Extension objects |
| `graphql` / `graphql_public` | 0 | 0 | pg_graphql schemas |
| `record_editor_private` | 2 | 0 | Internal editor state |
| `backup_2026_09_08` | 15 | 0 | Legacy archive schema (not on staging) |
| `backup_2026_09_22` | 20 | 0 | Legacy archive schema (not on staging) |
| `bakery_archive` | 20 | 0 | Legacy archive schema (not on staging) |

---

## 3. Public Schema Objects, Security & Dependencies

| Object / Metric | Count | Status |
|---|---:|---|
| `public` Base Tables | `187` | Verified |
| `public` Tables Without RLS | **`0`** | **100% RLS enabled** |
| `public` RLS Policies | `382` | Verified |
| `public` Functions | `328` | Verified |
| `public` Non-Internal Triggers | `199` | Verified |
| `public` Constraints (PK/FK/Check/Unique) | `1,442` | Verified |
| `public` Indexes | `771` | Verified |
| Foreign Keys `public` → `auth` | `5` | Auth-coupled tables |
| `auth` Non-Internal Triggers | `0` | Clean |
| `storage` Non-Internal Triggers | `11` | Supabase-managed |
| `storage` RLS Policies | `16` | Verified |

---

## 4. Extensions

| Extension | Version | Schema | Local PG17 Compatibility |
|---|---|---|---|
| `plpgsql` | `1.0` | `pg_catalog` | Built-in |
| `pgcrypto` | `1.3` | `extensions` | Standard contrib |
| `uuid-ossp` | `1.1` | `extensions` | Standard contrib |
| `btree_gist` | `1.7` | `extensions` | Standard contrib (critical for reservation exclusion constraints) |
| `pg_stat_statements` | `1.11` | `extensions` | Standard contrib |
| `supabase_vault` | `0.3.1` | `vault` | **Supabase-only** (fails on vanilla local PG17 restore) |

---

## 5. Storage Buckets

| Bucket | Public | File Size Limit | MIME Restrictions |
|---|---:|---|---|
| `catalogue` | `true` | `null` | `null` |
| `documents` | `false` | `null` | `null` |
| `evidence` | `false` | `null` | `null` |
| `problem-reports` | `false` | `null` | `null` |
| `request-ids` | `false` | `null` | `null` |
