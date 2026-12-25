# DB-FINANCIAL-RECONCILIATION

All figures are backup-time values. Every figure below is equal in the source manifest and the restored database.
Amounts are rupees.

## Production (24 Dec 06:08 NPT)

| Measure | Value |
|---|---|
| Clients / bookings | 0 / 0 |
| Invoices (voided) | 0 (0) |
| Payments, reversals, credit notes, refunds | 0 |
| Outstanding / deposits held | 0 / 0 |
| Damage findings | 0 |
| Expenses | 0 |

Archived schemas (history, not live books): `backup_2026_09_08` 246 bookings, 366 clients;
`backup_2026_09_22` 249 bookings, 366 clients, 2 invoices totalling 33,335.00, 1 payment of 2,260.00.

## Staging (24 Dec 06:04 NPT)

| Measure | Value |
|---|---|
| Clients / bookings | 5 / 16 (Booked 12, Quote 2, Returned 2) |
| Cancelled / closed bookings | 0 / 0 |
| Invoices | 6 (Paid 2, Draft 3, Void 1) |
| Invoice subtotal / VAT / total | 531,002.00 / 69,030.26 / 600,032.26 |
| Paid / outstanding on invoice rows | 25,991.13 / 574,041.13 |
| Payments Received | 4, sum 25,991.13 — **equals invoice paid** |
| Payments Failed | 2, sum 0.02 (excluded from paid) |
| Deposits, refunds, credit notes, reversals | 0 |
| Damage findings | 0 |
| Expenses | 31,212.00 |

Check: no non-void invoice has `total ≠ paid + outstanding + credit`.
Observation: the voided invoice still stores outstanding 1.13, so the raw outstanding sum includes it.
Reports must exclude voided rows. Deposit and reversal behaviour is not exercised: there are no such rows.

## Unexplained: production lost its live transactions after 12 Dec

| Table | 12 Dec dump | 24 Dec |
|---|---|---|
| bookings / booking_lines | 7 / 42 | 0 / 0 |
| invoices / invoice_lines | 4 / 26 | 0 / 0 |
| payments | 2 | 0 |
| clients | 1 | 0 |
| products / product_units | 205 / 30 | 204 / 28 |
| operation_sessions, signatures | 11, 6 | 0, 0 |

27 tables changed in all, the whole booking graph consistently. Gross in the 12 Dec dump: payments
52,946.00, invoices 86,371.00. Findings:

- No migration applied since 12 Dec contains a delete or truncate of these tables.
- `audit_events` has no row after 12 Dec; `audit_logs` is empty. The removal left no audit trail.
- Table maintenance on `bookings` ran 13 Dec 15:04 UTC, which suggests the removal happened around then.
- No session transcript searched shows who ran it.

It may be a deliberate test-data cleanup before launch. **Owner confirmation is needed.** Law 3 says nothing is
deleted and payments are immutable. No row was recreated or fabricated; the 12 Dec dump preserves them.
