-- =============================================================================
-- Recovery for 0301_partial_pickup_quantity_guards.sql (RC22, non-destructive, application-compatible)
-- NOT a migration. check:pglite and the planner never run this file. Nothing here is applied.
-- Test: src/lib/__tests__/migrationRollbacks.test.ts (structure and data unchanged) and the PG17
-- rehearsal recorded in PROGRESS (populated pickup fixture, floor RPC and views still served).
--
-- This replaces the earlier revert. That revert dropped the two Handover views, the
-- finish_handover_after_transition(uuid, uuid) RPC, the pickup-quantity and missing-handover guards,
-- and booking_stage_transitions.handover_session_id. The app reads the views and calls the RPC, so
-- the old revert broke the floor flow, and dropping the column discarded every custody link. It is retired.
--
-- What it does. It changes NO object and NO row. It:
--   1. checks that every 0301 object exists, and raises before touching anything if one is missing;
--   2. re-asserts least privilege on the two Handover views and the finish RPC (authenticated only);
--   3. re-enables any 0301 guard trigger that is disabled. It never disables one;
--   4. checks the result, and raises if anon can still read a view or a guard is still disabled.
-- Repeatable: yes. Data loss: none. Application impact: none while the views and RPC are intact.
--
-- A defect in a guard body is fixed by a forward corrective migration (CREATE OR REPLACE of that
-- function in a new numbered migration). Do not drop a guard to work around a defect: the guard is
-- the control that stops over-pickup and double unit pickup.
-- =============================================================================

begin;

-- 1. Existence first: nothing is repaired on a database that is missing a 0301 object.
do $$
declare
  v_missing text := '';
begin
  if to_regclass('public.handover_pickup_totals') is null then v_missing := v_missing || ' view handover_pickup_totals'; end if;
  if to_regclass('public.handover_resumable_sessions') is null then v_missing := v_missing || ' view handover_resumable_sessions'; end if;
  if to_regprocedure('public.finish_handover_after_transition(uuid,uuid)') is null then v_missing := v_missing || ' rpc finish_handover_after_transition'; end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public'
                  and table_name = 'booking_stage_transitions' and column_name = 'handover_session_id') then
    v_missing := v_missing || ' column booking_stage_transitions.handover_session_id';
  end if;
  if to_regclass('public.idx_session_line_movements_reverses') is null then v_missing := v_missing || ' index idx_session_line_movements_reverses'; end if;
  if (select count(*) from pg_trigger t
       where not t.tgisinternal
         and t.tgname in ('trg_guard_quantity_pickup_total', 'trg_guard_missing_handover_after_pickup',
                          'trg_sync_handover_line_from_pickup', 'trg_bind_handover_transition_session')) <> 4 then
    v_missing := v_missing || ' one or more 0301 guard triggers';
  end if;
  if v_missing <> '' then
    raise exception '0301 recovery failed closed; missing:%', v_missing;
  end if;
end $$;

-- 2. Least privilege on the views and the RPC.
revoke all on public.handover_pickup_totals from public, anon;
revoke all on public.handover_resumable_sessions from public, anon;
grant select on public.handover_pickup_totals to authenticated;
grant select on public.handover_resumable_sessions to authenticated;

revoke all on function public.finish_handover_after_transition(uuid, uuid) from public, anon;
grant execute on function public.finish_handover_after_transition(uuid, uuid) to authenticated;

-- 3. Re-enable a guard only if it has been switched off. Enabling is the safe direction.
alter table public.session_line_movements enable trigger trg_guard_quantity_pickup_total;
alter table public.handover_lines enable trigger trg_guard_missing_handover_after_pickup;
alter table public.session_line_movements enable trigger trg_sync_handover_line_from_pickup;
alter table public.booking_stage_transitions enable trigger trg_bind_handover_transition_session;

-- 4. Fail closed on the result.
do $$
declare
  v_unsafe text := '';
begin
  if (select count(*) from pg_trigger t
       where not t.tgisinternal and t.tgenabled <> 'D'
         and t.tgname in ('trg_guard_quantity_pickup_total', 'trg_guard_missing_handover_after_pickup',
                          'trg_sync_handover_line_from_pickup', 'trg_bind_handover_transition_session')) <> 4 then
    v_unsafe := v_unsafe || ' a 0301 guard trigger is still disabled';
  end if;
  if has_table_privilege('anon', 'public.handover_pickup_totals', 'select')
     or has_table_privilege('anon', 'public.handover_resumable_sessions', 'select') then
    v_unsafe := v_unsafe || ' anon can read a Handover view';
  end if;
  if v_unsafe <> '' then
    raise exception '0301 recovery failed closed; unsafe after repair:%', v_unsafe;
  end if;
end $$;

commit;
