# Design Note: Technician May Create a Booking (Card 6, G-10, G-18)

**Date:** 2026-11-10  
**Authority:** `RULINGS-2026-11-10-design.md` (§G-10, §G-18), `AGENT_PROMPTS-2026-11-10-design.md` (Card 6)  
**Status:** Step 0 — Design Note for Owner (Babin) Review before Implementation  
**Assumed & Confirmed Scope (G-18):** Same as Warehouse W1 limit — create and confirm a booking, no discount line, no money in the DOM, no cancel, no extend.

---

## 1. How Warehouse's W1 Limit is Enforced Today

`docs/PERMISSIONS.md` §3 (row **New Rental**) grants Warehouse `◐ W1`.

### 1.1 In the UI
- **Money Suppression (Law 6 / N-1):**
  - In `src/modules/rentals/NewRental.tsx`, `role = user?.role` and `canBookingMoney = canViewMoneyField(gctx, 'booking')`.
  - For `Warehouse` (and `Technician`), `canBookingMoney`, `canCrewMoney`, and `canClientBalance` evaluate to `false`.
  - The pricing summary rail, line unit rates, total paisa, security deposit recommendation, advance payment figures, and commercial payment terms are completely suppressed from the DOM (omitted entirely, never blank or Rs 0).
  - Discount inputs (`discountPct`) are rendered read-only or absent; money-blind roles cannot add or edit discount amounts.
- **Access to the Workspace:**
  - Route `/rentals?action=new` renders `<NewRental />`.
  - Navigation: `src/components/shell/Sidebar.tsx` surfaces "New Rental" for roles in `BOOKING_DESK` (Owner, Admin, Manager, Coordinator, Warehouse). Technician is currently excluded.

### 1.2 In Postgres & RLS
- **`bookings_insert` (migration `0018:101-105`):**
  ```sql
  create policy bookings_insert on bookings
    for insert
    with check (
      auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse')
    );
  ```
- **`booking_lines_all` (migration `0018:114-119`):**
  ```sql
  create policy booking_lines_all on booking_lines
    for all
    using (
      auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse')
    );
  ```
- **`booking_discounts_money_blind` (migration `0036:133-136`):**
  ```sql
  create policy booking_discounts_money_blind on booking_discounts
    for all
    using (auth_can_view_money())
    with check (auth_can_view_money());
  ```
  Because `auth_can_view_money()` is `false` for Warehouse, any attempt to insert a discount row fails immediately with an RLS violation (`42501`). The entire `create_booking` RPC fails closed.
- **`create_booking(jsonb)` (migrations `0063`, `0065`):**
  `SECURITY INVOKER` function executing under the caller's session. It inserts into `bookings`, `booking_lines`, and optionally `booking_discounts`. Warehouse can insert headers and lines, but cannot insert discounts.
- **`booking_stage_transitions_insert` (migration `0180:143-148`):**
  ```sql
  create policy booking_stage_transitions_insert on public.booking_stage_transitions
    for insert
    with check (
      auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician')
      and actor_id = nullif(current_setting('app.current_user_id', true), '')::uuid
    );
  ```
  `booking_stage_transitions_insert` already includes both `Warehouse` and `Technician` (added in migration 0180 for floor operations).

---

## 2. Risk Analysis: What Adding Technician to `BOOKING_DESK` Would Inadvertently Grant

In `src/lib/rbac.ts`, `BOOKING_DESK` is defined as:
```typescript
const BOOKING_DESK: ReadonlySet<SystemRole> = new Set<SystemRole>([
  'Owner',
  'Admin',
  'Manager',
  'Coordinator',
  'Warehouse',
])
```
If `Technician` were naively added to `BOOKING_DESK`, Technician would automatically inherit all of the following capabilities, in direct violation of rulings G-10 and G-18:

| Predicate / Capability | What it Grants | Ruling Conflict |
|---|---|---|
| `canWriteBookingDesk` → `rental.cancel` | Cancel any confirmed or active rental | **Violation of G-18** ("no cancel") |
| `canWriteBookingDesk` → `rental.extend` | Extend rental dates and duration | **Violation of G-18** ("no extend") |
| `canWriteBookingDesk` → `rental.change` | Edit lines and quantities on confirmed bookings (`change_booking` RPC) | **Violation of G-18** |
| `canWriteBookingDesk` → `rental.update_project` | Modify project name and shoot location on bookings | Exceeds floor prep scope |
| `canWriteBookingDesk` → `client.update` | Edit client profile, address, and contact details | Exceeds floor prep scope (T2: name/booking ref only) |
| `canWriteBookingDesk` → `document.create` | Issue quotes, contracts, and invoices | Exceeds floor prep scope |
| `canWriteBookingDesk` → `subrental.create` | Create commercial sub-rentals with supplier costs | Exceeds floor prep scope |
| `canWriteBookingDesk` → `inventory.reserve` | Direct manual stock reservations | Exceeds floor prep scope |
| `canWriteBookingDesk` → `inventory.edit_product_aliases` | Correct product alias mappings | Exceeds floor prep scope |
| `canChangeBooking(role)` | Change dates/equipment on confirmed bookings post-handover | Exceeds floor prep scope |
| `canCreateClient(role)` | Create new walk-in client records from Clients module | Exceeds floor prep scope |
| `canManageCollateral(role)` | Authorize collateral retention / return | Exceeds floor prep scope |

**Conclusion:** `Technician` **MUST NOT** be added to `BOOKING_DESK`.

---

## 3. Minimal Architecture: Granting W1 and Nothing More

To enforce strict parity with Warehouse W1 while preventing privilege creep:

### 3.1 In Code (`src/lib/rbac.ts` and `src/actions/core.ts`)
1. Create a focused predicate in `src/lib/rbac.ts`:
   ```typescript
   /**
    * Check if role can create and confirm an initial booking draft (W1).
    * Owner · Admin · Manager · Coordinator · Warehouse · Technician (G-10, G-18).
    */
   export function canCreateRental(role: SystemRole): boolean {
     return BOOKING_DESK.has(role) || role === 'Technician'
   }
   ```
2. In `src/actions/core.ts`:
   - Route `rental.create` and `rental.draft` to `rbac.canCreateRental(ctx.role)`.
   - Route `rental.confirm` to allow Technician confirming the booking draft:
     `canConfirmRental(role): boolean { return BOOKING_DESK.has(role) || role === 'Technician'; }`
   - Keep `rental.cancel`, `rental.extend`, `rental.change`, `client.update`, `document.create`, and `subrental.create` strictly bound to `rbac.canWriteBookingDesk(ctx.role)`.
3. In `src/components/shell/Sidebar.tsx`:
   - Surface "New Rental" in navigation for `Technician` (Card E-1 update).
4. In `src/modules/rentals/NewRental.tsx`:
   - Maintain complete money-blindness for `Technician` (already handled by `canBookingMoney`, exactly like `Warehouse`).

---

## 4. Database Policies and Migration Scope

### 4.1 Migration Number
- Next free migration number in `docs/plans/MIGRATION_LEDGER.md`: **`0234`** (since 0233 is claimed for `T3-28`).
- Claimed as: `0234_technician_new_rental_w1.sql`.

### 4.2 Policies Touched
The migration will touch only the exact policies required for booking creation and line insertion:

1. **`bookings_insert` on `public.bookings`:**
   ```sql
   drop policy if exists bookings_insert on public.bookings;
   create policy bookings_insert on public.bookings
     for insert
     with check (
       auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician')
     );
   ```
2. **`booking_lines_all` on `public.booking_lines`:**
   ```sql
   drop policy if exists booking_lines_all on public.booking_lines;
   create policy booking_lines_all on public.booking_lines
     for all
     using (
       auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician')
     );
   ```

### 4.3 Policies Intentionally NOT Touched (Defensive Isolation)
- **`bookings_update`:** Remains `Owner, Admin, Manager, Coordinator, Warehouse`. Technician CANNOT update bookings after creation.
- **`booking_discounts_money_blind`:** Remains `auth_can_view_money()`. Automatically blocks Technician from submitting discount rows (RLS 42501 fail-closed).
- **`booking_stage_transitions_insert`:** Already includes `Technician` (migration 0180).
- **`clients_insert` / `clients_update`:** Remain unchanged. Technician cannot create or update clients.

---

## 5. Verification Plan

1. **`npm run check:pglite`:** Rebuilds all migrations from scratch through 0234 in in-process Postgres.
2. **`npm run check:lifecycle`:**
   - Step: Technician creates a booking with lines → **Succeeds (HTTP 201 / OK)**.
   - Step: Technician attempts to add a discount line → **Refused (42501 / Policy violation)**.
   - Step: Technician attempts to cancel booking → **Refused (Permission Denied)**.
   - Step: Technician attempts to extend booking → **Refused (Permission Denied)**.
3. **`npm run check:security`:** Asserts no privilege leak or money exposure.
4. **UI Money Isolation Test:**
   - Mount `<NewRental />` as `Technician`.
   - Assert 0 money figures, 0 rates, 0 totals, and 0 discount inputs rendered in the DOM.

---

## 6. Babin Review Checkpoints

- [x] Scope: W1 confirmed by G-18 (same as Warehouse).
- [ ] Confirm predicate naming: `canCreateRental` vs separate role check.
- [ ] Approve migration number 0234 claim in `MIGRATION_LEDGER.md`.
