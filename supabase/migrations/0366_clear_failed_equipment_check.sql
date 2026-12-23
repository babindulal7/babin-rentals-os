-- 0366_clear_failed_equipment_check.sql - 23 Dec 2026
-- RULING 2026-12-23 (R-1223.6, O-111): a failed equipment check is cleared by one named action, by the Owner, an Admin or a Manager, with a written reason.
--
-- WRITTEN, NOT APPLIED (N-5). Tested locally: check:pglite, check:lifecycle, scripts/test-clear-failed-check.mjs.
-- Revert: supabase/rollbacks/0366_revert.sql.
--
-- Before this a unit that failed its check could never be reserved again: nothing in the app cleared it, while a direct
-- API call by any floor role could blank it with no reason and no record.
-- Kept: finishing Reset does not clear a failed check (RULING 2026-10-24). An open damage finding or repair is finished first.
-- The words of the failure stay in the audit entry (old_values), with who cleared it and why.

begin;

create or replace function public.clear_failed_equipment_check(p_unit_id uuid, p_client_uuid uuid, p_reason text)
 returns jsonb language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
declare
  v_actor  uuid := public.auth_user_id();
  v_reason text := btrim(coalesce(p_reason, ''));
  v_branch uuid;
  v_old    jsonb;
begin
  if v_actor is null or coalesce(public.auth_user_role()::text, '') not in ('Owner', 'Admin', 'Manager') then
    raise exception 'GATE:gate.qc.clear_role|Only the Owner, an Admin or a Manager can clear a failed check.' using errcode = '42501';
  end if;
  if p_unit_id is null or p_client_uuid is null then
    raise exception 'GATE:gate.qc.clear_input|The unit or the request key is missing. Nothing was saved.' using errcode = '22023';
  end if;
  if written_length(v_reason) < 10 then
    raise exception 'GATE:gate.qc.clear_reason|Write what was checked or fixed, in at least 10 characters.' using errcode = '23514';
  end if;

  select branch_id into v_branch from product_units where id = p_unit_id for update;
  if not found then
    raise exception 'GATE:gate.qc.clear_unit|This unit was not found.' using errcode = 'P0002';
  end if;

  -- The same request sent again answers the same and writes nothing.
  if exists (select 1 from audit_events where client_uuid = p_client_uuid and table_name = 'product_units'
              and record_id = p_unit_id and actor_id = v_actor and new_values ->> 'cleared_check' = 'true') then
    return jsonb_build_object('unit_id', p_unit_id, 'cleared', true, 'replay', true);
  end if;

  if exists (select 1 from damage_findings where unit_id = p_unit_id and voided_at is null and repaired_at is null)
     or exists (select 1 from maintenance_records where product_unit_id = p_unit_id and completed_at is null) then
    raise exception 'GATE:gate.qc.clear_damage_open|This unit has open damage or an unfinished repair. Finish that first, then clear the failed check.' using errcode = '23514';
  end if;

  perform 1 from cleaning_queue_entries where unit_id = p_unit_id order by id for update;
  select jsonb_agg(jsonb_build_object('entry_id', id, 'booking_id', booking_id, 'qc_fail_reason', qc_fail_reason,
                                      'problem_state', problem_state, 'qc_by', qc_by, 'qc_at', qc_at) order by entered_queue_at, id)
    into v_old
    from cleaning_queue_entries
   where unit_id = p_unit_id and (nullif(btrim(qc_fail_reason), '') is not null or problem_state <> 'No Problems');
  if v_old is null then
    raise exception 'GATE:gate.qc.clear_none|This unit has no failed check to clear. Refresh the page.' using errcode = 'P0002';
  end if;

  update cleaning_queue_entries set qc_fail_reason = null, problem_state = 'No Problems', updated_at = now()
   where unit_id = p_unit_id and (qc_fail_reason is not null or problem_state <> 'No Problems');

  insert into audit_events (client_uuid, event_class, category, module, action, severity, table_name, record_id,
                            actor_id, actor_role, branch_id, reason, old_values, new_values)
  values (p_client_uuid, 'override', 'Inventory', 'Inventory', 'Update', 'Informational', 'product_units', p_unit_id,
          v_actor, public.auth_user_role(), v_branch, v_reason, jsonb_build_object('failed_checks', v_old),
          jsonb_build_object('cleared_check', true));
  return jsonb_build_object('unit_id', p_unit_id, 'cleared', true, 'replay', false);
end $$;
revoke all on function public.clear_failed_equipment_check(uuid, uuid, text) from public, anon;
grant execute on function public.clear_failed_equipment_check(uuid, uuid, text) to authenticated;

-- A signed-in person cannot blank, move or delete a failed check any other way. Recording or rewording a failure stays open.
create or replace function public.guard_failed_check_kept()
 returns trigger language plpgsql set search_path to 'public', 'pg_temp'
as $$
begin
  if current_user in ('authenticated', 'anon')
     and (written_length(OLD.qc_fail_reason) > 0 or OLD.problem_state <> 'No Problems') then
    if TG_OP = 'DELETE' or NEW.unit_id is distinct from OLD.unit_id
       or (written_length(OLD.qc_fail_reason) > 0 and written_length(NEW.qc_fail_reason) = 0)
       or (OLD.problem_state <> 'No Problems' and NEW.problem_state = 'No Problems') then
      raise exception 'GATE:gate.qc.clear_direct|A failed check is cleared on the equipment page, with a reason, by the Owner, an Admin or a Manager.' using errcode = '42501';
    end if;
  end if;
  return case when TG_OP = 'DELETE' then OLD else NEW end;
end $$;
revoke execute on function public.guard_failed_check_kept() from public, anon, authenticated;
create trigger trg_guard_failed_check_kept before update or delete on public.cleaning_queue_entries
  for each row execute function public.guard_failed_check_kept();

commit;
