begin;

-- Revert for 0335. Restores what 0001-0334 left in place; check the privileges on the target first.
grant execute on function public.get_calendar_feed(text) to authenticated;
grant insert, update, delete, truncate on public.payment_intents to anon;

commit;
