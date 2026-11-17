# T3-31 Design Note: Counter Sale Architecture

**Date:** 2026-11-17  
**Author:** Codex-2 (Lane C)  
**Status:** Reviewed & Implemented  
**Rulings Cited:** W16 (Workflow Rulings 26 Oct 2026), B46, B51 (Booqable Rulings 27 Oct 2026), R-39, R-43.

---

## 1. Context & Business Need
A walk-in client buys consumables (e.g. gaffer tape, batteries, lens wipes) over the counter without renting equipment (B46). Anyone on staff can initiate the sale (B51):
1. **Floor staff** (`Warehouse`, `Technician`, `Coordinator`) select consumable items and quantities, hand them to the client, and initiate the counter sale. Under Law 6, floor roles never see item prices or totals.
2. **Desk / Finance staff** (`Coordinator`, `Manager`, `Accounts`, `Owner`) review the draft invoice at the desk and collect payment (cash, Fonepay, card).
3. **No equipment custody**: There are no equipment prep, packing, handover, or return sessions or checklists. Consumables leave the warehouse permanently and are not returned.
4. **Terminal action**: Before payment is taken, an unpaid counter sale can be **Cancelled** (Law 3), which automatically reverses stock movements and marks the invoice Void.

---

## 2. Architectural Decision: Booking of Kind "Counter Sale" vs. Dedicated Sales Table

We evaluated two architectural paths:

### Option A: Dedicated `counter_sales` Table
- **Pros:** Completely distinct schema from rental bookings.
- **Cons:** Breaks existing relational graphs. `invoices.booking_id` has a strict `NOT NULL REFERENCES bookings(id)` foreign key constraint across 240+ migrations. Making invoices polymorphically reference either bookings or sales would require extensive schema rewrites, altering foreign keys, triggers, daily closings, audit queries, and RLS policies.

### Option B (Selected): Booking with `is_counter_sale = true`
- **Pros:**
  - `invoices`, `invoice_lines`, `payments`, `daily_closings`, and VAT registers work seamlessly out of the box.
  - Consumables pricing rules (migration `0242`, T3-30) apply automatically.
  - Reuses monotonic document numbering (`BK-...`, `INV-...`, `PAY-...`) conforming to Law 7.
  - Reuses client uuid idempotency (Law 8).
  - Skips equipment custody stages: stage progresses straight to `Returned` (ready for invoice settlement) or `Closed` once paid.
  - No double booking risks: consumables do not use serialised GiST reservations.

**Decision:** Option B. A column `is_counter_sale boolean not null default false` on `bookings`.

---

## 3. Database Specification (`0245_counter_sale_rpc.sql`)

### 3.1 New Column & Constraints
```sql
alter table public.bookings
  add column if not exists is_counter_sale boolean not null default false;
```

### 3.2 Atomic RPC: `create_counter_sale(p_payload jsonb)`
Takes:
```json
{
  "client_uuid": "...",
  "client_id": "...",
  "branch_id": "...",
  "notes": "Walk-in purchase",
  "lines": [
    {
      "product_id": "...",
      "qty": 3,
      "client_uuid": "..."
    }
  ]
}
```
**Execution Steps:**
1. Validates actor is authenticated staff (`Warehouse`, `Technician`, `Coordinator`, `Manager`, `Admin`, `Owner`).
2. Validates each product is a valid `Consumable` item and checks stock on hand.
3. Inserts booking with `is_counter_sale = true`, `stage = 'Returned'`, `delivery_type = 'Client Pickup'`.
4. Inserts `booking_lines` with line type `'Consumable'`. Server resolves catalog unit price (or masks under Law 6).
5. Appends `inventory_movements` deducting consumable stock with `movement_type = 'Sale'`.
6. Generates a Draft invoice (`invoices` + `invoice_lines`).
7. Logs forensic `audit_events`.
8. Returns json payload masking unit prices and totals if caller is money-blind (Law 6).

### 3.3 Atomic Cancellation: `cancel_counter_sale(p_payload jsonb)`
Takes `booking_id`, `reason` (>= 10 chars), `client_uuid`.
1. Asserts no payments have been recorded against the sale's invoice.
2. Voids the draft invoice with reason (`gate.invoice.void_reason`).
3. Reverses stock deductions by appending `inventory_movements` (`movement_type = 'Restock'` or `'Sale Return'`).
4. Updates booking stage to `'Cancelled'`.
5. Logs audit event.

---

## 4. Verification & Lifecycle Proofs
- Migration applied cleanly via `check:pglite`.
- Lifecycle step `L80` proves:
  1. Floor role (`Warehouse`) creates counter sale: stock drops, Draft invoice created, Law 6 masks money in return.
  2. Cancellation before payment restores stock and voids draft invoice.
  3. Re-creation and desk settlement by `Accounts`: payment recorded, invoice issued and numbered, reflected in daily closing.
