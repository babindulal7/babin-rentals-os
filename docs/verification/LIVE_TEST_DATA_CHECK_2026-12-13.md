# Live test-data check, 13 Dec 2026 (plan step 3.4)

**Script:** `scripts/live-test-data-check.sql` (read-only, counts and codes only).
**Run on:** live (`sxguwvgoserhdolewibb`), 13 Dec 2026 about 14:30 UTC, by Claude, read-only.
**Done when:** every `*_suspect` row is 0 and every `*_total` row matches what Babin expects.

## Result: not done yet

| Check | Live | What it means |
|---|---|---|
| bookings_total | 7 | All 7 were made 22 Sep to 15 Oct 2026, all for the same one client. |
| bookings_seed_0082_suspect | 0 | The 0082 seed bookings (B-900 to B-945) are gone. |
| bookings_testlike_project_suspect | 3 | Project names of 1 to 4 letters (test typing). |
| bookings_open_before_2026-12-01 | 5 | Still Quote, Booked or Packed; they hold stock in availability. |
| clients_total | 1 | One client, made 22 Sep 2026. |
| products_total | 205 | 204 made 29 Aug (catalogue load), 1 made 18 Sep. |
| product_units_total | 30 | 28 made 4 Oct with generated serials (`SN-EQ000113-01` style), 2 made 18 Sep. |
| product_units_junk_serial_suspect | 2 | Serials with no digit (test typing). |
| invoices_total / never_numbered_suspect | 4 / 3 | One issued and paid (INV-1); 3 drafts never numbered. |
| payments_total | 2 | PAY-0001 and PAY-0005, Sep and Oct 2026. |
| users_active_total | 5 | No example or test email domains. |
| branches_active | BR-KTM-01, BR-PKR-01 | Both from the 0012 seed (9 Aug). |
| bank_accounts_active_total | 2 | Both from the 0012 seed (9 Aug). |

## What Babin decides

1. How the practice bookings, client, invoices, payments and the 2 junk units leave live
   (Law 3 says nothing is deleted, so a clean-up needs his ruling).
2. Whether the Pokhara branch and the 2 seeded bank accounts are real.
3. Whether the 204 products from 29 Aug and the 28 generated units are the real catalogue,
   or get replaced by the Booqable import (plan step 3.2).

Run the script again after the clean-up and before the 30 Dec go / no-go.
