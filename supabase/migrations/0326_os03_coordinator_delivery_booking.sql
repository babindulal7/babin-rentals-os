-- =============================================================================
-- 0326_os03_coordinator_delivery_booking.sql — 19 Dec 2026 (written as 0324 on #672; renumbered 20 Dec in the #668/#669/#672/#674 consolidation)
-- OS-03 money and availability rules, batch 1.
--
-- 1. A Coordinator could not create a delivery booking. create_booking
--    (SECURITY INVOKER, R-43) writes the booking, its crew lines and its
--    transport row in one transaction, and the booking form sends a transport row
--    whenever the client is not picking up and returning the gear themselves
--    (useNewRentalSubmit.ts). booking_transport_insert_ops (0054) admits only
--    auth_is_finance_or_admin() = Owner, Admin, Manager, Accounts, so a
--    Coordinator's delivery booking failed as a whole with "new row violates
--    row-level security policy for table booking_transport". PERMISSIONS §3 gives
--    the Coordinator bookings end to end (`rental.create` C+), and the Coordinator
--    is money-visible, so the delivery and fuel charges are figures it may set.
--    The insert policy now also admits Coordinator. Reading and updating are
--    unchanged; money-blind roles are still refused.
--
-- RULING 2026-12-19: OS-03 — a Coordinator may write the transport row of a booking it creates (rental.create C+, R-43; R-1219.17).
-- Not applied anywhere (N-5). Apply after 0325.
-- Revert: re-create booking_transport_insert_ops with check (auth_is_finance_or_admin()).
-- =============================================================================

begin;

drop policy if exists booking_transport_insert_ops on public.booking_transport;
create policy booking_transport_insert_ops on public.booking_transport
  for insert
  with check (public.auth_is_finance_or_admin() or public.auth_user_role() = 'Coordinator');

commit;
