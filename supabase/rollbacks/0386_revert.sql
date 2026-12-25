-- 0386_revert.sql
begin;
drop function if exists public.pricing_quote_booking_line(jsonb, jsonb, date, integer, integer, text, text);
drop function if exists public.pricing_quote_unit_price(jsonb, jsonb, date, integer, text, text);
drop function if exists public.pricing_structure_total(jsonb, integer);
commit;
