# DB-04 — Data Reconciliation

Aggregate comparison between Production (`sxguwvgoserhdolewibb`) and Restored (`babin_restore_drill_20261225`) — no personal customer information exposed.

| Category | Production | Restored | Status |
| :--- | ---: | ---: | :--- |
| Schemas | `13` | `13` | **PASS** |
| Public Tables | `187` | `187` | **PASS** |
| Total Rows (All 187 Public Tables) | `1,103` | `1,103` | **PASS** |
| Primary/Foreign Keys & Constraints | `3,137` | `3,137` | **PASS** |
| Public Functions | `328` | `328` | **PASS** |
| Public Triggers | `272` | `272` | **PASS** |
| Public RLS Policies | `382` | `382` | **PASS** |
| Auth Users (`auth.users`) | `5` | `5` | **PASS** |
| Staff Accounts (`public.users`) | `6` | `6` | **PASS** |
| Role Permissions (`public.user_roles`) | `1` | `1` | **PASS** |
| Equipment / Inventory (`public.products`) | `204` | `204` | **PASS** |
| Serialized Inventory (`public.product_units`) | `28` | `28` | **PASS** |
| Audit Logs (`public.audit_events`) | `508` | `508` | **PASS** |
| Evidence / Attachments (`public.evidence_files`) | `7` | `7` | **PASS** |
| Storage Buckets / Objects | `5` / `7` | `5` / `7` | **PASS** |
| Customers / Bookings / Payments / Deposits / Invoices | `0` | `0` *(pre-launch clean state)* | **PASS** |

**Discrepancies:** None.
