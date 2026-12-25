-- Revert 0374_o114_option_a_refund_rpc_and_balance_helper.sql
begin;
drop function if exists public.recalculate_booking_outstanding_balance(uuid);
drop function if exists public.request_deposit_refund_exception(uuid, uuid, numeric, text);
drop function if exists public.refund_security_deposit(uuid, uuid, numeric, text, uuid, boolean, text, boolean);
drop function if exists public.booking_unresolved_rental_dues(uuid);
commit;
