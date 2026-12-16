# Hosted Staging Security Acceptance Plan (PR #658)

**Date:** 2026-12-16 (NPT)  
**Target:** Owner-approved isolated Supabase staging project only (never production)  
**Data Policy:** Synthetic identities and synthetic booking/payment records only (`*@example.test`, fake phone numbers, zero real customer PII or live transactions)  
**Gate Status:** **PENDING OWNER APPROVAL** — do not run against any hosted project without explicit written authorization.

## 1. Prerequisites & Isolation Rules

1. **Verified Staging Target:** `babin-staging` (`klhmsrunqrdxjudyhnkm`, Singapore `ap-southeast-1`, `https://klhmsrunqrdxjudyhnkm.supabase.co`) — live read-only preflight returned HTTP `401` on `/rest/v1/` (API key gate active). Separate from production (`sxguwvgoserhdolewibb`).
2. **Migration Delta Requiring Separate Approval:** Staging register (`docs/security/acceptance/T0_HOSTED_GATE_REGISTER.md`) records `0259_counter_sale_receipt_print.sql` as the latest applied staging migration; PR #658 adds migrations `0260` through `0303` plus `20261124223021`–`20261125150654`. Per Section 3.2 authorization boundary, **no hosted migrations were applied**.
3. **Local Disposable PGlite Baseline (`54d4d83a`):** `npm run check:security` passed locally (18 Phase 0 + operations-grants + 14 Reset + glossary + 34 Cancellation + 9 Phase 3 regressions = 0 failures).
4. **Credentials:** `.env.staging.local` (`BABIN_STAGING_ANON_KEY`, `BABIN_STAGING_SYNTHETIC_PASSWORD` / role JWTs) is not present on `BABIN-MAC-01` (only `BABIN_STAGING_SUPABASE_URL` and `BABIN_STAGING_ANON_KEY` exist in GitHub Actions Secrets).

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
