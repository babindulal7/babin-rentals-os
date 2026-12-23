-- =============================================================================
-- Recovery for 0319_client_message_events_hardening.sql (RC22, non-destructive, privacy-preserving)
-- NOT a migration. check:pglite and the planner never run this file. Nothing here is applied.
-- Test: src/lib/__tests__/migrationRollbacks0315to0319.test.ts and the PG17 rehearsal recorded in PROGRESS.
--
-- This replaces the earlier 0319 revert. That revert restored the 0218 and 0219 policies on
-- client_message_events and payment_reminders. Those policies let a client-linked user read base rows
-- that carry outstanding and approved amounts. 0319 closed that path on purpose, and the old revert
-- re-opened it. It is retired.
--
-- What it does. It changes NO object's definition and NO row. It:
--   1. checks that the two client views and the dispatch function exist, and raises before touching
--      anything if one is missing;
--   2. re-asserts that the two client views are definer views, readable by authenticated only, and
--      that process_due_client_message_events is executable by service_role only;
--   3. checks the result, and raises if a client view is security_invoker or anon can read one.
-- The amount-less view contract is checked by the PG17 rehearsal, not here.
-- Repeatable: yes. Data loss: none.
--
-- A defect in the messaging policy is fixed by a forward corrective migration. Do not restore the
-- 0218 or 0219 base-table policies to work around a defect.
-- =============================================================================

begin;

do $$
declare
  v_missing text := '';
begin
  if to_regclass('public.client_message_events_client_v') is null then
    v_missing := v_missing || ' view client_message_events_client_v';
  end if;
  if to_regclass('public.payment_reminders_client_v') is null then
    v_missing := v_missing || ' view payment_reminders_client_v';
  end if;
  if to_regprocedure('public.process_due_client_message_events(integer)') is null then
    v_missing := v_missing || ' function process_due_client_message_events';
  end if;
  if v_missing <> '' then
    raise exception '0319 recovery failed closed; missing:%', v_missing;
  end if;
end $$;

revoke all on public.client_message_events_client_v from public, anon;
revoke all on public.payment_reminders_client_v from public, anon;
grant select on public.client_message_events_client_v to authenticated;
grant select on public.payment_reminders_client_v to authenticated;

revoke all on function public.process_due_client_message_events(integer) from public, anon, authenticated;
grant execute on function public.process_due_client_message_events(integer) to service_role;

do $$
declare
  v_unsafe text := '';
begin
  if exists (
    select 1 from pg_class c
     where c.relname in ('client_message_events_client_v', 'payment_reminders_client_v')
       and c.relnamespace = 'public'::regnamespace
       and coalesce(c.reloptions, '{}') && array['security_invoker=on', 'security_invoker=true']
  ) then
    v_unsafe := v_unsafe || ' a client view is security_invoker (it must be definer)';
  end if;
  if has_table_privilege('anon', 'public.client_message_events_client_v', 'select')
     or has_table_privilege('anon', 'public.payment_reminders_client_v', 'select') then
    v_unsafe := v_unsafe || ' anon can read a client view';
  end if;
  if has_function_privilege('authenticated', 'public.process_due_client_message_events(integer)', 'execute')
     or has_function_privilege('anon', 'public.process_due_client_message_events(integer)', 'execute') then
    v_unsafe := v_unsafe || ' process_due_client_message_events executable by authenticated or anon';
  end if;
  if v_unsafe <> '' then
    raise exception '0319 recovery failed closed; unsafe after repair:%', v_unsafe;
  end if;
end $$;

commit;
