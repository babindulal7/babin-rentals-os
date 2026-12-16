# Hosted Staging Security Acceptance Plan (PR #658)

**Date:** 2026-12-16 (NPT)  
**Target:** Owner-approved isolated Supabase staging project only (never production)  
**Data Policy:** Synthetic identities and synthetic booking/payment records only (`*@example.test`, fake phone numbers, zero real customer PII or live transactions)  
**Gate Status:** **PENDING OWNER APPROVAL** — do not run against any hosted project without explicit written authorization.

## 1. Prerequisites & Isolation Rules

1. Confirm staging project ref is **not** production (`SUPABASE_PROJECT_REF` explicitly approved by owner).
2. Provision synthetic test accounts (`Owner`, `Manager`, `Accounts`, `Warehouse`, `Client A`, `Client B`) in two separate branches (`HQ`, `Branch B`).
3. Verify `VITE_DATA_SOURCE` is not `mock` and no `SERVICE_ROLE_KEY` is exposed to client bundles.

## 2. Seven Mandatory Hosted Probes

| # | Area | Synthetic Action | Expected Fail-Closed Result |
|---|---|---|---|
| 1 | **Real PostgREST JWT caller roles** | Call `auth_user_role()`, `create_payment_intent()`, and protected RPCs as `Warehouse`, `Client A`, and forged/stale JWT claims. | Role resolved from verified `auth.uid()` + `public.users` / `portal_users` row; `Warehouse` and `Client A` receive `42501`. |
| 2 | **Payment hold enforcement (`0298` / `0293`)** | Remove or corrupt `paymentHoldEnabled` setting, then attempt `create_payment_intent` / `create_booking_payment_link`; restore `paymentHoldEnabled = true` and retry. | Missing, null, or malformed setting **fails closed** (denies issuance); `paymentHoldEnabled = true` denies new link/intent issuance while existing read-only `get_payment_link_details` remains safe. |
| 3 | **Cancellation branch isolation** | `Manager` in `Branch B` attempts to cancel or read cancellation details for a booking in `HQ`. | Rejected at RLS / RPC boundary (`42501` / zero rows); same-branch `Owner`/`Manager` succeeds with audit row. |
| 4 | **Private identity document Storage (`0300`)** | Attempt direct `anon` / `Warehouse` / `Technician` / `Driver` / cross-client `storage.objects` `SELECT` or `INSERT` on identity documents bucket. | Denied by Storage RLS; only authorized staff (`Owner`/`Admin`/`Manager`/`Accounts`) and owning verified client (for their own record) succeed. |
| 5 | **Signed-URL authorization & expiration** | Request signed URL as authorized role vs unauthorized role (`Warehouse`), and re-fetch signed URL after TTL expiry. | Unauthorized role denied before signing; expired URL returns `400`/`403` from Storage gateway. |
| 6 | **Concurrent token redemption** | Fire two parallel `POST` requests redeeming the same synthetic payment/share token simultaneously. | Exactly one succeeds (`200`); the second fails atomically (`already_redeemed` / conflict), with single ledger/audit row. |
| 7 | **Unauthorized direct API access** | Direct PostgREST `GET`/`PATCH`/`DELETE` against `payment_intents`, `payments`, `invoices`, `bookings`, and `users` as `anon` and `Client A` targeting `Client B`. | `anon` sees zero protected tables/views (except `ALLOWED_ANON_VIEWS`); `Client A` sees zero `Client B` rows. |

## 3. Owner Approval Request

To authorize execution on staging, confirm:
- **Approved staging Supabase project ref:** `TODO(owner)`
- **Authorization window & synthetic user cleanup responsibility:** `TODO(owner)`
- **Permission to apply PR #658 migrations (`0293–0303`) to staging only:** `Approved / Denied`
