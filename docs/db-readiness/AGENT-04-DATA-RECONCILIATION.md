# AGENT-04 — Financial & Operational Data Reconciliation

**Date:** December 25, 2026  
**Production (`sxguwvgoserhdolewibb`)** | **Staging (`klhmsrunqrdxjudyhnkm`)** | **Booqable Snapshot (`2026-09-29`)**

---

## 1. Live Aggregate Counts (Read-Only SQL)

| Domain | Production | Staging | Booqable Snapshot (`2026-09-29`) | Notes |
|---|---:|---:|---:|---|
| Clients / Customers | `0` | `5` | *(historical export)* | Prod is pre-launch clean |
| Bookings | `0` | `16` | `779` orders | Prod pre-launch clean; Staging has test data |
| Cancelled Bookings | `0` | — | — | Prod pre-launch clean |
| Rental Line Items (`booking_lines`) | `0` | `15` | — | Prod pre-launch clean |
| Products (`public.products`) | `204` | `17` | `295` rows (`179` SKUs) | Prod catalog populated; diff vs Sep 29 export is expected catalog curation |
| Serialized Units (`product_units`) | `28` | `30` | `345` units | Prod unit serialization in progress / pre-cutover |
| Payments | `0` | `6` | — | Prod pre-launch clean |
| Payment Reversals | `0` | — | — | Prod pre-launch clean |
| Security Deposits | `0` | `0` | — | Prod pre-launch clean |
| Deposit Movements | `0` | — | — | Prod pre-launch clean |
| Invoices | `0` | `6` | — | Prod pre-launch clean |
| Credit Notes | `0` | — | — | Prod pre-launch clean |
| VAT / TDS / Outstanding | `0` | *(test)* | — | Zero live financial discrepancies on Prod |

---

## 2. Reconciliation Assessment

- **Production Financial Integrity:** Clean pre-launch state (`0` clients, `0` bookings, `0` payments, `0` deposits, `0` invoices). No commingled deposits or orphaned financial rows.
- **Booqable Comparison:** The Sep 29, 2026 Booqable snapshot (`booqable_snapshot_2026-09-29.json`) is a historical reference (`295` product rows / `179` SKUs, `779` historical orders). Production currently holds `204` products and `28` serialized `product_units`; live Booqable operational records were not modified.
