-- Reverts 0392_backend_security_protections.sql, PARTLY, on purpose.
-- Restores the calendar feed RPC grant to authenticated exactly as main's chain had it.
-- The TRUNCATE revoke is NOT reverted: restoring TRUNCATE to anon or authenticated would reopen a destructive
-- privilege that main's chain never intended. To undo it, grant truncate per table under a reviewed decision.
begin;
grant execute on function public.get_calendar_feed(text) to authenticated;
commit;
