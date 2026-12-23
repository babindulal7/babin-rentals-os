begin;

-- =============================================================================
-- 0335_calendar_feed_and_anon_payment_intent_revokes.sql - 22 Dec 2026
--
-- WRITTEN, NOT APPLIED (N-5). Revert: supabase/rollbacks/0335_revert.sql.
--
-- PR #689 carried the backend security patch as 0328. On this line that patch is 0329, without two
-- of its revokes. They are added here so 0329 stays as it was verified. Privileges only; no data.
-- =============================================================================

revoke insert, update, delete, truncate on public.payment_intents from anon;

-- The calendar-feed function calls this with the service role (0209); no signed-in user needs it.
revoke execute on function public.get_calendar_feed(text) from anon, authenticated, public;
grant execute on function public.get_calendar_feed(text) to service_role;

do $$
begin
  if has_function_privilege('authenticated', 'public.get_calendar_feed(text)', 'EXECUTE') then
    raise exception '0335 POST-CONDITION FAILED: get_calendar_feed is still executable by authenticated';
  end if;
  if has_table_privilege('anon', 'public.payment_intents', 'INSERT, UPDATE, DELETE, TRUNCATE') then
    raise exception '0335 POST-CONDITION FAILED: anon can still write payment_intents';
  end if;
end $$;

commit;
