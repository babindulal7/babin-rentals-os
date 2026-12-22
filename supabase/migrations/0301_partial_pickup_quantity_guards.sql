begin;

-- =============================================================================
-- Migration 0301 (was 0298; 0298-0300 are reserved for the security set, 16 Dec): partial pickup quantity guards (T3-19 family, #443 lineage)
--
-- Recovered from archived checkpoint #503 (pinned commit 08d94c46, branch
-- wip/partial-pickup-quantity-20261127, original file 20261126153000_guard_
-- partial_pickup_quantity.sql). Reconciled 14 Dec 2026 against main@9a06308f:
-- the guard machinery is absent from main; engine recovery ships in the same
-- change. SQL body preserved verbatim except this header, the file number and the begin/commit wrapper.
-- Renumbered 0296 -> 0298 on 14 Dec: open draft PR #636 (CFG part 2) had
-- already claimed 0296-0297 for booking rules and settings revisions; the
-- later lane renumbers per the ledger rule.
--
-- What it adds (all fail-closed, security_invoker, least privilege):
--   * idx_session_line_movements_reverses -- correction lookup index.
--   * handover_pickup_totals view -- net physical pickups per booking line
--     (original minus corrections), security_invoker, RLS preserved.
--   * booking_stage_transitions.handover_session_id + bind trigger -- binds a
--     Packed -> On Rent transition to the open handover session at insert.
--   * handover_resumable_sessions view -- open sessions with unreversed
--     pickups, plus transition-linked recoverable sessions.
--   * guard_quantity_pickup_total trigger -- serializes pickups under the
--     booking lock; refuses over-pickup, double unit pickup, bad corrections.
--   * guard_missing_handover_after_pickup trigger -- a fully picked line
--     cannot be recorded Missing.
--   * sync_handover_line_from_pickup trigger -- commits the handover_lines
--     projection in the same transaction as its movement.
--   * finish_handover_after_transition(p_booking_id, p_session_id) RPC --
--     repairs only a session whose own completion key moved the booking to
--     On Rent; least-privilege grants; role-checked.
--
-- Idempotency: client_uuid retries are preserved (guard returns NEW when the
-- movement's client_uuid already exists). Lock order: booking first, then
-- line -- matching the existing cancellation/pickup guard.
--
-- N-5: written and numbered in docs/plans/MIGRATION_LEDGER.md (0301, claimed
-- by feat/glm-checkpoint-recovery-20261214). Never applied to live by an
-- agent; Babin applies after the backup protocol.
-- =============================================================================

-- #443: serialize quantity pickups against the booked line and reject
-- movements that would take more than the line's booked quantity.
create index idx_session_line_movements_reverses
  on public.session_line_movements (reverses_movement_id)
  where reverses_movement_id is not null;

-- The read model uses the same original-and-correction arithmetic as the
-- guard. It carries only booking-line identifiers and physical quantities;
-- security_invoker preserves both source tables' row-level policies.
create view public.handover_pickup_totals
with (security_invoker = true) as
select m.booking_line_id,
       sum(m.qty - coalesce(r.reversed_qty, 0))::bigint as picked_qty
  from public.session_line_movements m
  join public.operation_sessions s on s.id = m.session_id
  left join lateral (
    select sum(reversal.qty) as reversed_qty
      from public.session_line_movements reversal
     where reversal.reverses_movement_id = m.id
  ) r on true
 where s.operation = 'Handover'
   and m.resulting_item_state = 'Picked Up'
   and m.reverses_movement_id is null
 group by m.booking_line_id;

revoke all on public.handover_pickup_totals from public, anon;
revoke insert, update, delete, truncate, references, trigger on public.handover_pickup_totals from authenticated;
revoke maintain on public.handover_pickup_totals from anon, authenticated, public;
grant select on public.handover_pickup_totals to authenticated;

-- Bind a new transition to an already-open session at insertion time. A
-- later session cannot claim a historical transition by copying its key.
alter table public.booking_stage_transitions
  add column handover_session_id uuid references public.operation_sessions(id);
create function public.bind_handover_transition_session()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  NEW.handover_session_id := null;
  if NEW.from_stage = 'Packed' and NEW.to_stage = 'On Rent' and not NEW.is_reversal then
    select s.id into NEW.handover_session_id from public.operation_sessions s
     where s.booking_id = NEW.booking_id and s.operation = 'Handover'
       and s.state = 'In Progress' and s.client_uuid = NEW.client_uuid;
  end if;
  return NEW;
end
$$;

create trigger trg_bind_handover_transition_session
before insert on public.booking_stage_transitions
for each row execute function public.bind_handover_transition_session();

-- An open session with an unreversed pickup can finish without new marks.
-- A transition-linked On Rent session can also be recovered after a lost seal.
create view public.handover_resumable_sessions
with (security_invoker = true) as
select s.id as session_id, s.booking_id
  from public.operation_sessions s
  join public.session_line_movements m on m.session_id = s.id
  left join lateral (
    select coalesce(sum(reversal.qty), 0) as reversed_qty
      from public.session_line_movements reversal where reversal.reverses_movement_id = m.id
  ) r on true
 where s.operation = 'Handover' and s.state = 'In Progress'
   and m.resulting_item_state = 'Picked Up' and m.reverses_movement_id is null
group by s.id, s.booking_id
having sum(m.qty - r.reversed_qty) > 0
union
select s.id as session_id, s.booking_id
  from public.operation_sessions s
  join public.bookings b on b.id = s.booking_id and b.stage = 'On Rent'
  join public.booking_stage_transitions t on t.booking_id = s.booking_id and t.client_uuid = s.client_uuid and t.handover_session_id = s.id
 where s.operation = 'Handover' and s.state = 'In Progress'
   and t.from_stage = 'Packed' and t.to_stage = 'On Rent' and not t.is_reversal;
revoke all on public.handover_resumable_sessions from public, anon;
revoke insert, update, delete, truncate, references, trigger on public.handover_resumable_sessions from authenticated;
revoke maintain on public.handover_resumable_sessions from anon, authenticated, public;
grant select on public.handover_resumable_sessions to authenticated;

create function public.guard_quantity_pickup_total()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_required integer;
  v_booking_id uuid;
  v_session_booking uuid;
  v_operation public.operation_kind;
  v_picked bigint;
  v_original_line uuid;
  v_original_booking uuid;
  v_original_qty integer;
  v_reversed bigint;
begin
  select operation, booking_id into v_operation, v_session_booking
    from public.operation_sessions where id = NEW.session_id;

  if NEW.reverses_movement_id is not null then
    select m.booking_line_id, s.booking_id, m.qty
      into v_original_line, v_original_booking, v_original_qty
      from public.session_line_movements m
      join public.operation_sessions s on s.id = m.session_id
     where m.id = NEW.reverses_movement_id
       and m.reverses_movement_id is null
       and s.operation = 'Handover'
       and m.resulting_item_state = 'Picked Up';
    if v_original_line is null then
      -- Review M1 vs 0177 (#575 GLM-F06): pass-through is deliberate. The
      -- verified return-correction flow (0177, test:partial-return) inserts
      -- corrections against RETURN movements, so a reversal whose original is
      -- not a handover pickup must not be refused here. This guard validates
      -- the handover-pickup class only; the totals view joins matching
      -- originals, so non-matching correction rows stay inert for pickup
      -- arithmetic.
      return NEW;
    end if;
    perform 1 from public.bookings where id = v_original_booking for update;
    perform 1 from public.booking_lines where id = v_original_line for update;
    if NEW.booking_line_id is distinct from v_original_line
       or v_session_booking is distinct from v_original_booking then
      raise exception 'Pickup correction must refer to the same booking line.' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.session_line_movements where client_uuid = NEW.client_uuid) then
      return NEW;
    end if;
    select coalesce(sum(qty), 0) into v_reversed
      from public.session_line_movements where reverses_movement_id = NEW.reverses_movement_id;
    if v_reversed + NEW.qty > v_original_qty then
      raise exception 'Pickup correction exceeds the original movement quantity.' using errcode = 'P0001';
    end if;
    return NEW;
  end if;

  if NEW.resulting_item_state is distinct from 'Picked Up'::public.item_quantity_state then
    return NEW;
  end if;
  if v_operation is distinct from 'Handover'::public.operation_kind then
    return NEW;
  end if;

  -- Match the existing cancellation/pickup guard's booking-first lock order.
  perform 1 from public.bookings where id = v_session_booking for update;
  select qty, booking_id into v_required, v_booking_id
    from public.booking_lines where id = NEW.booking_line_id for update;
  if v_required is null or v_booking_id is distinct from v_session_booking then
    raise exception 'Pickup quantity cannot be verified for this booking line.' using errcode = 'P0001';
  end if;

  -- Preserve idempotent retries. The existing unique key resolves the conflict.
  if exists (select 1 from public.session_line_movements where client_uuid = NEW.client_uuid) then
    return NEW;
  end if;

  if NEW.unit_id is not null or nullif(NEW.serial, '') is not null then
    if NEW.qty <> 1 then
      raise exception 'A pickup for a specific unit must have quantity one.' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from public.session_line_movements m
      join public.operation_sessions s on s.id = m.session_id
      where m.booking_line_id = NEW.booking_line_id
        and s.operation = 'Handover' and m.resulting_item_state = 'Picked Up'
        and m.reverses_movement_id is null
        and ((NEW.unit_id is not null and m.unit_id = NEW.unit_id)
          or (nullif(NEW.serial, '') is not null and m.serial = NEW.serial))
        and m.qty > coalesce((select sum(r.qty) from public.session_line_movements r
          where r.reverses_movement_id = m.id), 0)
    ) then
      raise exception 'This unit was already recorded for pickup.' using errcode = 'P0001';
    end if;
  end if;

  select coalesce((select picked_qty from public.handover_pickup_totals
    where booking_line_id = NEW.booking_line_id), 0) into v_picked;

  if v_picked < 0 or v_picked + NEW.qty > v_required then
    raise exception 'Pickup quantity exceeds the remaining booked quantity.' using errcode = 'P0001';
  end if;
  return NEW;
end
$$;

create trigger trg_guard_quantity_pickup_total
before insert on public.session_line_movements
for each row execute function public.guard_quantity_pickup_total();

-- Recheck a Missing decision against pickup facts under the same booking lock.
-- A competing row update can deadlock with pickup's booking-first order; in
-- that case PostgreSQL aborts a transaction rather than accepting stale state.
create function public.guard_missing_handover_after_pickup()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking uuid;
  v_qty integer;
  v_picked bigint;
begin
  if NEW.state <> 'Missing' then return NEW; end if;
  select booking_id into v_booking from public.booking_lines where id = NEW.booking_line_id;
  perform 1 from public.bookings where id = v_booking for update;
  select qty into v_qty from public.booking_lines where id = NEW.booking_line_id for update;
  select coalesce((select picked_qty from public.handover_pickup_totals where booking_line_id = NEW.booking_line_id), 0) into v_picked;
  if v_qty is null or v_picked >= v_qty then
    raise exception 'A fully picked up line cannot be recorded as missing.' using errcode = 'P0001';
  end if;
  return NEW;
end
$$;
create trigger trg_guard_missing_handover_after_pickup
before insert or update of state on public.handover_lines
for each row execute function public.guard_missing_handover_after_pickup();

-- Commit the line projection in the same transaction as its physical
-- movement. An interrupted client can then reload without a missing line.
create function public.sync_handover_line_from_pickup()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_line uuid;
  v_session uuid;
  v_actor uuid;
  v_required integer;
  v_picked bigint;
  v_state public.handover_line_state;
  v_unit uuid;
begin
  if NEW.reverses_movement_id is null then
    if NEW.resulting_item_state is distinct from 'Picked Up'::public.item_quantity_state
       or not exists (select 1 from public.operation_sessions where id = NEW.session_id and operation = 'Handover') then
      return NEW;
    end if;
    v_line := NEW.booking_line_id;
    v_session := NEW.session_id;
    v_actor := NEW.created_by;
    v_unit := NEW.unit_id;
  else
    select m.booking_line_id, m.session_id, m.created_by, m.unit_id
      into v_line, v_session, v_actor, v_unit
      from public.session_line_movements m
      join public.operation_sessions s on s.id = m.session_id
     where m.id = NEW.reverses_movement_id and m.reverses_movement_id is null
       and m.resulting_item_state = 'Picked Up' and s.operation = 'Handover';
    if v_line is null then return NEW; end if;
  end if;
  -- A serial movement and its assigned unit state must commit together. Do
  -- not infer individual units from an unscanned quantity movement.
  if v_unit is not null then
    if NEW.reverses_movement_id is null then
      update public.booking_line_units
         set unit_state = 'Picked Up', handover_session_id = NEW.session_id
       where booking_line_id = v_line and asset_id = v_unit and released_at is null
         and return_session_id is null and unit_state in ('Ready', 'Missing', 'Picked Up');
    elsif not exists (
      select 1 from public.session_line_movements m
      join public.operation_sessions s on s.id = m.session_id
      where m.booking_line_id = v_line and m.unit_id = v_unit and s.operation = 'Handover'
        and m.resulting_item_state = 'Picked Up' and m.reverses_movement_id is null
        and m.qty > coalesce((select sum(r.qty) from public.session_line_movements r
          where r.reverses_movement_id = m.id), 0)
    ) then
      update public.booking_line_units
         set unit_state = 'Ready', handover_session_id = null
       where booking_line_id = v_line and asset_id = v_unit and released_at is null
         and return_session_id is null and unit_state = 'Picked Up' and handover_session_id = v_session;
    end if;
  end if;
  select qty into v_required from public.booking_lines where id = v_line;
  select coalesce((select picked_qty from public.handover_pickup_totals where booking_line_id = v_line), 0)
    into v_picked;
  v_state := case when v_picked = v_required then 'Picked Up'::public.handover_line_state
                  else 'Remaining'::public.handover_line_state end;
  insert into public.handover_lines
    (client_uuid, booking_line_id, state, qty_required, first_session_id, completed_session_id, picked_up_at, created_by)
  values
    (gen_random_uuid(), v_line, v_state, v_required, v_session,
     case when v_state = 'Picked Up' then NEW.session_id end,
     case when v_state = 'Picked Up' then NEW.moved_at end, v_actor)
  on conflict (booking_line_id) do update
    set state = excluded.state, qty_required = excluded.qty_required,
        completed_session_id = excluded.completed_session_id, picked_up_at = excluded.picked_up_at,
        updated_at = now();
  return NEW;
end
$$;

create trigger trg_sync_handover_line_from_pickup
after insert on public.session_line_movements
for each row execute function public.sync_handover_line_from_pickup();
-- 0278 convention: trigger functions are not RPC endpoints. PostgreSQL does not
-- check EXECUTE when a trigger fires, so these revokes change no trigger behaviour.
revoke execute on function public.bind_handover_transition_session() from anon, public;
revoke execute on function public.guard_quantity_pickup_total() from anon, public;
revoke execute on function public.guard_missing_handover_after_pickup() from anon, public;
revoke execute on function public.sync_handover_line_from_pickup() from anon, public;

-- Repair only a session whose own completion key already moved this booking
-- to On Rent. The transition gate is the evidence that the handover passed.
create function public.finish_handover_after_transition(p_booking_id uuid, p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := public.auth_user_id();
  v_booking uuid;
  v_stage public.booking_stage;
  v_cancelled timestamptz;
  v_closed timestamptz;
  v_archived timestamptz;
  v_session public.operation_sessions%rowtype;
begin
  if v_actor is null or coalesce(public.auth_user_role()::text, '') not in ('Owner','Admin','Manager','Warehouse','Technician') then
    raise exception 'Only authorized floor staff can finish this handover.' using errcode = '42501';
  end if;
  select booking_id into v_booking from public.operation_sessions where id = p_session_id and booking_id = p_booking_id and operation = 'Handover';
  if v_booking is null then raise exception 'Handover session could not be verified.' using errcode = 'P0001'; end if;
  perform public.assert_operation_branch_grant('handover', v_booking);
  select stage, cancelled_at, closed_at, archived_at into v_stage, v_cancelled, v_closed, v_archived from public.bookings where id = v_booking for update;
  select * into v_session from public.operation_sessions where id = p_session_id and booking_id = v_booking for update;
  if v_stage is distinct from 'On Rent' or v_cancelled is not null or v_closed is not null or v_archived is not null or v_session.operation <> 'Handover'
     or v_session.state not in ('In Progress', 'Completed')
     or not exists (select 1 from public.booking_stage_transitions t
       where t.booking_id = v_booking and t.client_uuid = v_session.client_uuid and t.handover_session_id = v_session.id
         and t.from_stage = 'Packed' and t.to_stage = 'On Rent' and not t.is_reversal) then
    raise exception 'Handover completion cannot be verified for this session.' using errcode = 'P0001';
  end if;
  if v_session.state = 'In Progress' then
    update public.operation_sessions set state = 'Completed', completed_at = now(), completed_by = v_actor, updated_at = now()
      where id = p_session_id;
  end if;
  return jsonb_build_object('session_id', p_session_id, 'booking_id', v_booking, 'state', 'Completed');
end
$$;
revoke all on function public.finish_handover_after_transition(uuid, uuid) from public, anon;
grant execute on function public.finish_handover_after_transition(uuid, uuid) to authenticated;

-- RULING 2026-12-20: REVERT block for 0301 drops the two handover views, the four triggers, the RPC and its functions, and the reverses index; no earlier migration defines them. booking_stage_transitions.handover_session_id and its foreign key are kept.
-- REVERT BEGIN
-- begin;
-- drop view if exists public.handover_resumable_sessions;
-- drop view if exists public.handover_pickup_totals;
-- drop trigger if exists trg_bind_handover_transition_session on public.booking_stage_transitions;
-- drop trigger if exists trg_guard_quantity_pickup_total on public.session_line_movements;
-- drop trigger if exists trg_guard_missing_handover_after_pickup on public.handover_lines;
-- drop trigger if exists trg_sync_handover_line_from_pickup on public.session_line_movements;
-- drop function if exists public.finish_handover_after_transition(uuid, uuid);
-- drop function if exists public.sync_handover_line_from_pickup();
-- drop function if exists public.guard_missing_handover_after_pickup();
-- drop function if exists public.guard_quantity_pickup_total();
-- drop function if exists public.bind_handover_transition_session();
-- drop index if exists public.idx_session_line_movements_reverses;
-- commit;
-- REVERT KEEPS column public.booking_stage_transitions.handover_session_id
-- REVERT KEEPS constraint public.booking_stage_transitions.booking_stage_transitions_handover_session_id_fkey
-- REVERT END
commit;
