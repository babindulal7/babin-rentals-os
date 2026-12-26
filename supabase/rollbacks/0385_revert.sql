-- 0385_revert.sql
begin;
drop function if exists public.cancel_booking_with_fee(uuid, bigint, text, uuid, boolean);
commit;
