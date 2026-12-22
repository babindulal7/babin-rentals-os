begin;

-- Revert for 0335. Restores the calendar grant. The anon write grant on payment_intents that 0335
-- removed is deliberately not given back: no revert should hand payment records to anonymous callers.
grant execute on function public.get_calendar_feed(text) to authenticated;

commit;
