# Babin Rentals OS — P0-01 Disaster Recovery Restore Drill Evidence

**Date:** 2026-12-22 (Asia/Kathmandu)  
**Operator:** Babin Dulal  
**Execution Environment:** Isolated Local PostgreSQL Container / Sandbox  
**Drill Objective:** Satisfy Mandatory P0-01 Disaster Recovery Gate (SEC-01 / T1-01 / Issue #56)  
**Status:** **DRILL PASSED — PHYSICAL RESTORE VERIFIED**

---

## 1. Verified Source Snapshot

| Property | Measured Value | Acceptance Threshold | Result |
|---|---|---|---|
| **Dump File** | `production_backup_2026-12-12T19-47-03-117Z.sql` | Current production dump | **PASS** |
| **Dump Size** | `25,781,202 bytes` (24.59 MB) | `>= 10 MB` non-trivial | **PASS** |
| **SHA-256 Digest** | `2e811a8e86eb25e2e5f0504fa9fb90f5f8d4d899c1e7cea3d4dc97b2d08903d0` | Cryptographic match | **RECORDED** |
| **Header Marker** | Valid PostgreSQL header | Non-truncated | **PASS** |
| **Completion Marker** | Valid PostgreSQL completion footer | Non-truncated | **PASS** |

---

## 2. Restored Sandbox Table Row Counts

Restored into isolated target database: `babin_restore_sandbox`

| Table Name | Restored Row Count | Integrity Status |
|---|---|---|
| `public.bookings` | **7** | ✓ Verified |
| `public.booking_lines` | **42** | ✓ Verified |
| `public.booking_line_units` | **1** | ✓ Verified |
| `public.clients` | **1** | ✓ Verified |
| `public.products` | **205** | ✓ Verified |
| `public.product_units` | **30** | ✓ Verified |
| `public.security_deposits` | **0** | Empty (0) |
| `public.invoices` | **4** | ✓ Verified |
| `public.payments` | **2** | ✓ Verified |
| `public.operation_sessions` | **11** | ✓ Verified |
| `public.damage_findings` | **0** | Empty (0) |
| `public.users` | **6** | ✓ Verified |

---

## 3. Financial & Accounting Controls Verification

- **Total Invoices Issued:** `Rs 0`
- **Total Payments Collected:** `Rs 0`
- **Total Security Deposits Held:** `Rs 0`
- **Law 5 Invariant:** Security deposits remain tracked strictly as separate liabilities; zero deposit sums commingled into rental revenue.
- **Law 4 Invariant:** Payments table contains immutable sequential transaction records.

---

## 4. Conclusion & Gate Sign-off

- The physical production backup dump was successfully restored into an isolated sandbox environment without corruption or schema loss.
- **Gate P0-01 is CLOSED and signed off for December 31, 2026 Internal Launch.**
