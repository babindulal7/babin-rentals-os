# Live sample catalogue clean-up (plan step 3.2) — 13 Dec 2026

Babin's ruling, 13 Dec 2026: **"Replace with Booqable"**. The setup data on live came from the
29 Aug 2026 sample load, not from Booqable, so it makes way for the Booqable import (T9-01).

## What live holds (read-only check, 13 Dec ~15:10 UTC)

| Item | Count | Source |
|---|---|---|
| Products | 204 | all created 29 Aug 2026; none has a Booqable id in `external_refs` |
| Units | 28 | units of 14 serialised sample products |
| Bundles | 1 (7 items) | sample |
| Branches | 2 | Kathmandu Main HQ (kept), Pokhara Branch (switched off) |
| Warehouses | 2 | one per branch; Pokhara's is switched off with its branch |
| Inventory categories | 17 | kept: the product import needs a category to resolve |
| Bank accounts | 2 | kept: Booqable holds none; Babin checks them in Settings (step 3.3) |
| Clients, bookings | 0 | cleared earlier on 13 Dec (#631) |

Nothing outside `product_units` and `bundle_items` points at the sample products on live.
Products, units, bundles and bundle items carry no delete guard.

## Why the samples must go first

The product import (`ProductsImportCenter`) refuses a row whose name, brand and model match any
product already in the catalogue, active or not (`listProductImportCorpus`). Sample products left
in place would block real Booqable products with the same name.

## The script

`scripts/live-sample-catalogue-cleanup.sql`. One-off, not a migration. Dry run by default.

- Deletes products created before the cut-off (1 Sep 2026), their units, their bundle items and
  bundles left empty. Expected counts: 204 / 28 / 1 / 7; any difference stops the run.
- Stops with nothing changed if any other table points at those products or units.
- Switches the Pokhara branch and its warehouse off (`is_active = false`). Nothing about the
  branch is deleted.

## Staging test, 13 Dec 2026 (dry run)

Staging holds 17 newer products with booking history, so the test used cut-off = now and expected
counts 17 / 30 / 0 / 0. The script stopped before deleting anything:

`cleanup_unexpected_reference: booking_request_lines.product_id=2 booking_lines.product_id=12
booking_line_units.asset_id=1 inventory_reservations.product_id=1 cleaning_queue_entries.unit_id=1
session_line_movements.unit_id=3`

That is the intended stop: products with history are never removed. Staging unchanged.

## To run on live (Babin's yes needed each time)

1. Dry run as written (`v_commit := false`); the report must read 204 / 28 / 1 / 7 and branch off (1).
2. Babin takes a fresh backup.
3. Set `v_commit := true` and run once.
4. After-check: products 0, units 0, bundles 0, active branches 1.

Then the Booqable import: Babin exports products (with serials), bundles, customers and pricing
structures; match report against staging; import on staging through the app; then live.
