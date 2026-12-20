select json_build_object(
 'bookings', (select count(*) from public.bookings),
 'clients', (select count(*) from public.clients),
 'invoices', (select count(*) from public.invoices),
 'invoice_total', (select coalesce(sum(total_amount),0) from public.invoices),
 'invoice_paid', (select coalesce(sum(paid_amount),0) from public.invoices),
 'invoice_outstanding', (select coalesce(sum(outstanding_amount),0) from public.invoices),
 'invoice_lines', (select count(*) from public.invoice_lines),
 'payments', (select count(*) from public.payments),
 'payment_sum', (select coalesce(sum(amount),0) from public.payments),
 'deposits', (select count(*) from public.security_deposits),
 'deposit_received', (select coalesce(sum(received_amount),0) from public.security_deposits), 'deposit_refunded', (select coalesce(sum(refunded_amount),0) from public.security_deposits), 'deposit_applied', (select coalesce(sum(applied_amount),0) from public.security_deposits),
 'products', (select count(*) from public.products),
 'units', (select count(*) from public.product_units),
 'reservations_live', (select count(*) from public.inventory_reservations where released_at is null),
 'line_units', (select count(*) from public.booking_line_units),
 'bookings_without_client', (select count(*) from public.bookings b where not exists (select 1 from public.clients c where c.id=b.client_id)),
 'invoices_without_booking', (select count(*) from public.invoices i where i.booking_id is not null and not exists (select 1 from public.bookings b where b.id=i.booking_id))
);
