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

## Clean-up script (13 Dec 2026)

`scripts/live-practice-data-cleanup.sql` removes the practice records listed above.
It is not a migration and never goes into `supabase/migrations`.

- Starts from client C-1, its 7 bookings, 4 invoices and 2 payments, and the 2
  junk-serial units with their product. It asserts those counts first.
- Follows every foreign key that points at those rows and removes them too,
  children first. On live that is 24 tables (largest: 46 session line
  movements, 42 booking lines, 35 reservations, 35 packing lines, 26 invoice
  lines).
- Switches the Law 3 delete guards off for this one transaction only and back
  on before it ends. Any other trigger that refuses a delete stops it.
- Lowers the booking, client, invoice and payment counters to the highest
  number still in use (live: all go to 0, so the first real ones are 1).
- `v_commit := false` (the default) is a dry run: it does everything, reports
  every table count, then undoes it all.

### Staging test, 13 Dec 2026 ~15:05 UTC (dry run, undone)

Run against staging test client C-9901 (11 bookings, 2 invoices, 2 payments):
removed rows in 24 tables, including delivery jobs, cleaning queue, cases,
payment reminders and a portal user that live does not have; 10 guards
switched off and back on; 2 other bookings left untouched. After the run
staging still had all 13 bookings, the client, the old counters and no
switched-off trigger.

Two earlier tries stopped inside their own transaction and changed nothing:
the first hand-written version missed cleaning queue rows, the second missed
the payment reminders guard. Both led to the current version.

### Live dry run, 13 Dec 2026 ~15:05 UTC (on Babin's "Dry run on live", undone)

Starting counts matched (7 bookings, 1 client, 4 invoices, 2 payments, 2
units, 1 product). Rows it would remove: 46 session line movements, 42
booking lines, 35 reservations, 35 packing lines, 26 invoice lines, 15 stage
changes, 11 sessions, 9 messages, 7 evidence references, 7 handover lines,
6 signatures, 4 return lines, 2 transport rows, 2 rental drafts, 1 each of
crew line, discount, line unit and client flag. 11 guards switched off and
back on. Would leave 0 bookings, 28 units, 204 products; counters all 0.
After the run live still had all 7 bookings, the client, 30 units, counters
booking 10 / client 1 / invoice 1 / payment 6, and no switched-off trigger.

### To run on live (Babin's yes needed each time)

1. Dry run on live with the defaults. Check the report matches the counts above.
2. Fresh backup.
3. Same script with `v_commit := true`.

### Live run, 13 Dec 2026 ~15:05 UTC (on Babin's "Backup done, run it")

Run with `v_commit := true` after Babin took a backup. Removed the same rows
as the dry run in 24 tables. Live now has 0 bookings, 0 clients, 0 invoices,
0 payments, 28 units (all In Stock) and 204 products. Counters booking,
client, invoice and payment are all 0. All 11 guards are back on.
