# DB-INVENTORY-RECONCILIATION

Backup-time values; source and restored databases are equal for every figure.

| Measure | Production | Staging |
|---|---|---|
| Products (all Active) | 204 | 17 |
| Tracked by quantity / serialised | 190 / 14 | 1 / 16 |
| Sum of `products.total_quantity` | 1,928 | 39 |
| Serialised units | 28 | 30 |
| Unit status | In Stock 28 | In Stock 28, Cleaning 1, Inspection 1 |
| Unit condition | Good 28 | Good 30 |
| Retired units | 0 | 0 |
| Bundles / accessories | 1 / 0 | 1 / 0 |
| Reservations | 0 | 4 |
| Booking-line quantity | 0 | 15 |
| Stock adjustments | 0 | 0 |

Production against the 12 Dec dump: 1 fewer product (205 → 204) and 2 fewer units (30 → 28). Part of the
unexplained removal described in `DB-FINANCIAL-RECONCILIATION.md`.

No physical stock count was performed; this reconciles database to database only.
