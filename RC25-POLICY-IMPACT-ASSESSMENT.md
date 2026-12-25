# RC25 — Policy Impact Assessment (2026-12-26)

Read-only inspection of current RC25 candidate (`rc25/final-consolidation-20261225`). No executable code or migrations modified.

## Compliance Summary
| Policy | Current Status | Key Gap(s) |
|---|---|---|
| **INV-04** (6h feed freshness) | **PARTIALLY COMPLIANT** | Backend `0376` (`booqable_feed_status(360)`, `confirm_booking_atomic` 6h block) & `0388` (`MISSING_SYNC_STATE` fail-safe) are compliant. **Gap:** No UI call site invokes `booqable_feed_status` or renders a stale-feed banner — stale availability could appear without explicit warning. |
| **BRG-05** (NPR 0.01 tolerance) | **PARTIALLY COMPLIANT** | `0376` `reconcile_booqable_booking_financials` uses `v_tol := 0.01` (`numeric`, never float). **Gap:** `scripts/reconcile-booqable-backup.mjs` currently enforces **0 paisa** tolerance (stricter, but inconsistent with approved NPR 0.01 rule) and `0376` should switch to integer-paisa `abs(...) > 1` comparison for uniform reporting. |
| **WH-04** (Collector ID masking) | **PARTIALLY COMPLIANT** | `0379` enforces write scope (Owner/Admin/Manager/Coordinator only; Warehouse/Technician cannot set/edit/clear `id_number`). `L39` verifies Warehouse sees masked collector ID. **Gap:** Read-side masking & explicit unmasked-access audit logging for `client_collectors.id_number` must be audited across every SELECT policy, view, and RPC; default-masked view recommended so unmasked reads are strictly opt-in and audited. |
| **RBAC** (`Manager`/`Accounts` branch scope) | **PARTIALLY COMPLIANT** | `0388` already restricts `Manager`, `Accounts`, and `Coordinator` to `auth_user_branch_id()` in `financial_approval_requests_select`, `request_financial_approval`, `approve_financial_action`, `compute_daily_closing_expected_cash`, and `reconcile_booqable_booking_financials`. **Gap:** Core tables/views/RPCs (`bookings`, `invoices`, `payments`, `clients`, `expenses`, `daily_closings`, exports, and `syncEngine.ts` offline cache pulls) require a full branch-scope audit to ensure `Manager` and `Accounts` cannot read or export cross-branch rows. |
| **EXP** (`expenses.payment_method`) | **MISSING** | `public.expenses` (`0006_finance.sql`) has **no `payment_method` or `bank_account_id` column**. `0388` `compute_daily_closing_expected_cash()` temporarily checks `coalesce(e.description, '') ilike '%Method: Cash%'`. Historical rows have no structured method and must remain `NULL` / `'Unspecified'` (never invented). |

## File-Level Impact Map
- **INV-04:** `src/lib/queries/availability.ts`, `src/modules/calendar/`, `src/modules/rentals/booking/`, `src/components/shell/` (stale-feed warning banner reading `booqable_feed_status(360)`).
- **BRG-05:** `scripts/reconcile-booqable-backup.mjs`, `scripts/booqable-sheet-bridge/`, `supabase/migrations/` (optional forward-only integer-paisa standardization in `reconcile_booqable_booking_financials`).
- **WH-04:** `supabase/migrations/` (forward-only default-masked view / audited unmask RPC on `client_collectors`), `src/actions/clients/manageCollector.ts`, `src/modules/rentals/HandoverWorkspace.tsx`, `src/modules/clients/`.
- **RBAC:** `supabase/migrations/` (forward-only RLS/RPC audit across `bookings`, `invoices`, `payments`, `clients`, `expenses`, `daily_closings`, exports), `src/lib/syncEngine.ts`, `src/lib/queries/finance.ts`, `src/lib/queries/bookings.ts`, `src/lib/rbac.ts`.
- **EXP:** `supabase/migrations/` (forward-only `alter table public.expenses add column payment_method text` + CHECK + nullable for historical rows + optional `bank_account_id uuid references public.bank_accounts(id)`), `src/lib/queries/finance.ts`, `src/actions/finance/`, expense form UI, `compute_daily_closing_expected_cash()`.
