-- 0244_extension_clash_at_risk_records.sql
-- T3-29 (Ruling B39, B41, B42, W10, O-2):
-- Extension clash: the Manager decides.
-- 1. booking_at_risk_records table and resolution RPC.
-- 2. gate.pack.at_risk in apply_booking_stage_transition (stops Pack until covered/resolved).
-- 3. gate.extend.clash in extend_booking (Owner/Admin/Manager decision: reassign_next, mark_at_risk, or refuse).

begin;

-- =============================================================================
-- 1. Table: booking_at_risk_records
-- =============================================================================
create table if not exists public.booking_at_risk_records (
  id                  uuid primary key default gen_random_uuid(),
  booking_id          uuid not null references public.bookings(id) on delete cascade,
  clashing_booking_id uuid references public.bookings(id) on delete set null,
  asset_id            text,
  cause               text not null check (cause in ('extension_clash', 'late_return', 'damaged_equipment')),
  decision            text check (decision in ('sub_rent', 'similar_item', 'refund', 'account_credit', 'mark_at_risk', 'reassign_next', 'refuse')),
  notes               text,
  raised_at           timestamptz not null default now(),
  resolved_at         timestamptz,
  resolution          text check (resolution in ('sub_rent', 'similar_item', 'refund', 'account_credit', 'cancelled', 'covered')),
  resolved_by         uuid references public.users(id) on delete set null,
  client_uuid         uuid not null unique,
  created_at          timestamptz not null default now(),
  created_by          uuid references public.users(id) on delete set null
);

create index if not exists idx_booking_at_risk_booking_id on public.booking_at_risk_records(booking_id);
create index if not exists idx_booking_at_risk_unresolved on public.booking_at_risk_records(booking_id) where resolved_at is null;

alter table public.booking_at_risk_records enable row level security;

-- Reading at-risk records: booking-desk and management roles (Law 6: floor/money-blind roles excluded)
create policy booking_at_risk_select on public.booking_at_risk_records
  for select
  to authenticated
  using (
    auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts')
  );

-- Writing at-risk decisions: Owner, Admin, Manager (gate.extend.clash)
create policy booking_at_risk_insert on public.booking_at_risk_records
  for insert
  to authenticated
  with check (
    auth_user_role() in ('Owner', 'Admin', 'Manager')
  );

create policy booking_at_risk_update on public.booking_at_risk_records
  for update
  to authenticated
  using (
    auth_user_role() in ('Owner', 'Admin', 'Manager')
  );

grant select, insert, update on public.booking_at_risk_records to authenticated;

-- =============================================================================
-- 2. RPC: resolve_at_risk_booking
-- =============================================================================
create or replace function public.resolve_at_risk_booking(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking_id   uuid := (p_payload ->> 'booking_id')::uuid;
  v_record_id    uuid := nullif(p_payload ->> 'record_id', '')::uuid;
  v_resolution   text := lower(btrim(coalesce(p_payload ->> 'resolution', '')));
  v_notes        text := btrim(coalesce(p_payload ->> 'notes', ''));
  v_actor        uuid;
  v_role         system_role;
  v_now          timestamptz := now();
  v_record       booking_at_risk_records%rowtype;
begin
  v_role := auth_user_role();
  if v_role is null or v_role not in ('Owner', 'Admin', 'Manager', 'Coordinator') then
    raise exception 'resolve_at_risk_booking: insufficient permissions.' using errcode = '42501';
  end if;

  v_actor := auth_user_id();
  if v_actor is null then
    raise exception 'resolve_at_risk_booking: authenticated user required.' using errcode = '42501';
  end if;

  if v_resolution not in ('sub_rent', 'similar_item', 'refund', 'account_credit', 'cancelled', 'covered') then
    raise exception 'resolve_at_risk_booking: invalid resolution "%".', v_resolution;
  end if;

  if v_record_id is not null then
    select * into v_record from booking_at_risk_records where id = v_record_id and resolved_at is null;
  else
    select * into v_record from booking_at_risk_records where booking_id = v_booking_id and resolved_at is null order by raised_at desc limit 1;
  end if;

  if not found then
    raise exception 'resolve_at_risk_booking: no open at-risk record found for booking %.', v_booking_id;
  end if;

  update booking_at_risk_records
     set resolved_at = v_now,
         resolution = v_resolution,
         resolved_by = v_actor,
         notes = case when length(v_notes) > 0 then coalesce(notes || E'\n' || v_notes, v_notes) else notes end
   where id = v_record.id;

  return jsonb_build_object(
    'record_id', v_record.id,
    'booking_id', v_record.booking_id,
    'resolution', v_resolution,
    'resolved_at', v_now,
    'resolved_by', v_actor
  );
end;
$$;

revoke execute on function public.resolve_at_risk_booking(jsonb) from public;
grant execute on function public.resolve_at_risk_booking(jsonb) to authenticated;

-- =============================================================================
-- 3. Update apply_booking_stage_transition with gate.pack.at_risk
-- =============================================================================
create or replace function public.apply_booking_stage_transition()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_current_stage         booking_stage;
  v_closed_at             timestamptz;
  v_prev_occurred_at      timestamptz;
  v_deposit_required      numeric(14,2) := 0;
  v_deposit_pending       numeric(14,2) := 0;
  v_rental_outstanding    numeric(14,2) := 0;
  v_reason                text;
  v_pack_session_id       uuid;
  v_handover_session_id   uuid;
  v_gov_id_verified       boolean := false;
  v_booking_auth_verified boolean := false;
  v_return_session_id     uuid;
  v_has_physical_lines    boolean := false;
  v_branch_id             uuid;
begin
  select stage, closed_at, coalesce(deposit_required, 0), branch_id
    into v_current_stage, v_closed_at, v_deposit_required, v_branch_id
  from bookings
  where id = NEW.booking_id
  for update;

  if not found then
    raise exception 'Stage transition rejected: booking % does not exist.', NEW.booking_id;
  end if;

  -- Check if booking has any physical equipment lines
  select exists (
    select 1
    from booking_lines bl
    where bl.booking_id = NEW.booking_id
      and bl.voided_at is null
      and bl.line_type not in ('Service', 'Sub-rental', 'Manual item')
  ) into v_has_physical_lines;

  -- ── Genesis ──
  if NEW.from_stage is null then
    if v_current_stage <> 'Quote' then
      raise exception 'Genesis transition rejected: booking % is not at Quote (currently %).', NEW.booking_id, v_current_stage;
    end if;
    if NEW.to_stage <> 'Quote' then
      raise exception 'Genesis transition must target Quote, got %.', NEW.to_stage;
    end if;
  else
    if NEW.from_stage <> v_current_stage then
      raise exception 'Stage transition rejected: from_stage (%) does not match booking %''s actual current stage (%). Stale read or concurrent write.',
        NEW.from_stage, NEW.booking_id, v_current_stage;
    end if;

    -- ── Closed reopen or immutability ──
    if v_current_stage = 'Closed' then
      if NEW.to_stage = 'Returned' then
        -- R-05 Reopen gate
        if not (auth_is_manager_or_above() or coalesce(NEW.actor_role, '') in ('Owner', 'Admin', 'Manager')) then
          raise exception 'GATE:gate.reopen.role|Only Manager or above can reopen a closed booking.' using errcode = 'P0001';
        end if;
        if NEW.reason is null or length(btrim(NEW.reason)) < 10 then
          raise exception 'GATE:gate.reopen.reason_missing|Reopening a closed booking requires a reason of at least 10 characters.' using errcode = 'P0001';
        end if;
      else
        raise exception 'Gate Check Failure: booking % is Closed; no further stage transition is accepted.', NEW.booking_id;
      end if;
    elsif v_closed_at is not null then
      raise exception 'Gate Check Failure: booking % is Closed; no further stage transition is accepted.', NEW.booking_id;
    else
      -- ── Normal forward or reversal transition ──
      if NEW.is_reversal then
        if NEW.to_stage >= NEW.from_stage then
          raise exception 'Reversal rejected: to_stage (%) does not precede from_stage (%).', NEW.to_stage, NEW.from_stage;
        end if;
      else
        if NEW.to_stage <> next_booking_stage(NEW.from_stage) then
          raise exception 'Stage transition rejected: % -> % is not a valid single-stage forward progression.',
            NEW.from_stage, NEW.to_stage;
        end if;
      end if;
    end if;
  end if;

  -- Forward-only monotonicity check on occurred_at
  select max(occurred_at) into v_prev_occurred_at
  from booking_stage_transitions
  where booking_id = NEW.booking_id
    and id <> NEW.id;

  if v_prev_occurred_at is not null and NEW.occurred_at < v_prev_occurred_at then
    raise exception 'Stage transition rejected: occurred_at (%) precedes booking %''s previous transition (%).',
      NEW.occurred_at, NEW.booking_id, v_prev_occurred_at;
  end if;

  -- ── STAGE GATES ENFORCEMENT ──

  -- 1. Quote -> Booked
  if NEW.to_stage = 'Booked' and (NEW.from_stage is null or NEW.from_stage = 'Quote') then
    if exists (
      select 1 from bookings b
      join client_flags cf on cf.client_id = b.client_id
      where b.id = NEW.booking_id
        and cf.flag_type = 'Blocked'
        and cf.removed_at is null
    ) then
      raise exception 'GATE:gate.booking.client_blocked|Client is blocked from making bookings.' using errcode = 'P0001';
    end if;

    if not exists (
      select 1 from booking_lines
      where booking_id = NEW.booking_id
        and voided_at is null
    ) then
      raise exception 'GATE:gate.booking.no_lines|Booking must have at least one line.' using errcode = 'P0001';
    end if;
  end if;

  -- 2. Booked -> Packed
  if NEW.to_stage = 'Packed' and NEW.from_stage = 'Booked' then
    -- T3-29 / B39, B42: An at-risk booking cannot advance to Pack until covered or resolved
    if exists (
      select 1 from public.booking_at_risk_records
      where booking_id = NEW.booking_id
        and resolved_at is null
    ) then
      raise exception 'GATE:gate.pack.at_risk|Booking is marked At Risk and cannot advance to Pack until covered or client agrees to change.'
        using errcode = 'P0001';
    end if;

    -- P0-B location scoping (0171)
    if not auth_may_perform_operation('pack', v_branch_id) then
      raise exception 'GATE:operations.grant|This staff member''s pack grant does not cover the branch of booking %.', NEW.booking_id using errcode = 'P0001';
    end if;

    if v_has_physical_lines then
      select id into v_pack_session_id
      from operation_sessions
      where booking_id = NEW.booking_id
        and operation = 'Packing'
        and state in ('In Progress', 'Completed')
      order by created_at desc
      limit 1;

      if v_pack_session_id is null then
        raise exception 'GATE:gate.pack.session_missing|Booking requires an active or completed packing session.' using errcode = 'P0001';
      end if;

      if exists (
        select 1
        from booking_lines bl
        join products p on p.id = bl.product_id
        where bl.booking_id = NEW.booking_id
          and bl.voided_at is null
          and p.tracking_mode = 'Serialised'
          and (
            select count(*)
            from booking_line_units blu
            where blu.booking_line_id = bl.id
              and blu.asset_id is not null
          ) <> bl.qty
      ) then
        raise exception 'GATE:gate.pack.units_unassigned|Every serialised line must have all units assigned.' using errcode = 'P0001';
      end if;

      if exists (
        select 1
        from booking_lines bl
        join booking_line_units blu on blu.booking_line_id = bl.id
        where bl.booking_id = NEW.booking_id
          and bl.voided_at is null
          and blu.asset_id is not null
          and not exists (
            select 1
            from session_line_movements slm
            where slm.session_id = v_pack_session_id
              and slm.unit_id = blu.asset_id
          )
      ) then
        raise exception 'GATE:gate.pack.units_unpacked|Every unit must have a movement in the packing session.' using errcode = 'P0001';
      end if;
    end if;
  end if;

  -- 3. Packed -> On Rent
  if NEW.to_stage = 'On Rent' and NEW.from_stage = 'Packed' then
    -- P0-B location scoping (0171)
    if not auth_may_perform_operation('handover', v_branch_id) then
      raise exception 'GATE:operations.grant|This staff member''s handover grant does not cover the branch of booking %.', NEW.booking_id using errcode = 'P0001';
    end if;

    if v_has_physical_lines then
      select id, government_id_verified, booking_authorization_verified
      into v_handover_session_id, v_gov_id_verified, v_booking_auth_verified
      from operation_sessions
      where booking_id = NEW.booking_id
        and operation = 'Handover'
        and state in ('In Progress', 'Completed')
      order by created_at desc
      limit 1;

      if v_handover_session_id is null then
        raise exception 'GATE:gate.handover.session_missing|Booking requires an active or completed handover session.' using errcode = 'P0001';
      end if;

      -- Gate 1: Receiver verified or overridden with 10+ char reason (T2-04, D2)
      if not (coalesce(v_gov_id_verified, false) and coalesce(v_booking_auth_verified, false)) then
        if not exists (
          select 1 from override_records
          where subject_type = 'operation_sessions'
            and subject_id = v_handover_session_id
            and override_type = 'Gate override'
            and gate_number = 1
            and char_length(reason) >= 10
        ) then
          raise exception 'GATE:gate.handover.receiver_unverified|Receiver government ID and booking authorization must be verified or overridden with a reason of at least 10 characters.' using errcode = 'P0001';
        end if;
      end if;

      if exists (
        select 1
        from booking_lines bl
        where bl.booking_id = NEW.booking_id
          and bl.voided_at is null
          and bl.line_type not in ('Service', 'Sub-rental', 'Manual item')
          and not exists (
            select 1
            from handover_lines hl
            where hl.booking_line_id = bl.id
          )
      ) then
        raise exception 'GATE:gate.handover.units_unhanded|Every booking line must have a handover line recorded.' using errcode = 'P0001';
      end if;

      if not exists (
        select 1
        from signatures s
        where s.session_id = v_handover_session_id
      ) then
        raise exception 'GATE:gate.handover.agreement_unsigned|Rental agreement must be signed before handover.' using errcode = 'P0001';
      end if;
    end if;

    -- R-06 WARN on money (Enforced for ALL bookings, physical and service-only)
    select coalesce(pending_amount, 0) into v_deposit_pending
    from security_deposits
    where booking_id = NEW.booking_id;

    -- D1 (26 Oct 2026, T2-03): Held ID document satisfies the deposit gate in lieu of cash.
    if exists (
      select 1 from public.collateral_documents
      where booking_id = NEW.booking_id
        and returned_at is null
    ) then
      v_deposit_pending := 0;
    end if;

    select coalesce(sum(outstanding_amount), 0) into v_rental_outstanding
    from invoices
    where booking_id = NEW.booking_id and status not in ('Void');

    v_deposit_pending    := coalesce(v_deposit_pending, 0);
    v_rental_outstanding := coalesce(v_rental_outstanding, 0);

    if v_deposit_pending > 0 or v_rental_outstanding > 0 then
      v_reason := nullif(btrim(coalesce(NEW.reason, current_setting('app.stage_override_reason', true), '')), '');

      if v_reason is null then
        raise exception
          'Gate Check Failure: handover of this booking carries an outstanding rental balance of Rs. % and a pending deposit of Rs. %. R-06 allows it to proceed with a named override reason, which is recorded against the person who gave it. Supply booking_stage_transitions.reason and try again.',
          v_rental_outstanding, v_deposit_pending;
      end if;

      insert into audit_events (
        client_uuid, table_name, record_id, action, actor_id, branch_id, reason, new_values
      )
      values (
        gen_random_uuid(), 'bookings', NEW.booking_id, 'Approve', NEW.actor_id, NEW.branch_id, v_reason,
        jsonb_build_object(
          'gate',                 'handover_money',
          'ruling',               'R-06',
          'rental_outstanding',   v_rental_outstanding,
          'deposit_pending',      v_deposit_pending,
          'from_stage',           NEW.from_stage,
          'to_stage',             NEW.to_stage
        )
      );
    end if;
  end if;

  -- 4. On Rent -> Returned
  if NEW.to_stage = 'Returned' and NEW.from_stage = 'On Rent' then
    -- P0-B location scoping (0171)
    if not auth_may_perform_operation('return', v_branch_id) then
      raise exception 'GATE:operations.grant|This staff member''s return grant does not cover the branch of booking %.', NEW.booking_id using errcode = 'P0001';
    end if;

    if v_has_physical_lines then
      select id into v_return_session_id
      from operation_sessions
      where booking_id = NEW.booking_id
        and operation = 'Return'
        and state in ('In Progress', 'Completed')
      order by created_at desc
      limit 1;

      if v_return_session_id is null then
        raise exception 'GATE:gate.return.session_missing|Booking requires an active or completed return session.' using errcode = 'P0001';
      end if;

      if exists (
        select 1
        from booking_lines bl
        left join products p on p.id = bl.product_id
        where bl.booking_id = NEW.booking_id
          and bl.voided_at is null
          and bl.line_type not in ('Service', 'Sub-rental', 'Manual item')
          and coalesce(p.tracking_mode, 'Serialised') <> 'Consumable'
          and not exists (
            select 1
            from return_lines rl
            where rl.booking_line_id = bl.id
          )
      ) then
        raise exception 'GATE:gate.return.units_unaccounted|Every physical booking line must have a return line recorded.' using errcode = 'P0001';
      end if;
    end if;
  end if;

  -- 5. Returned -> Closed (S1-2 Close Gate, extended 0131, 0135, 0141, 0149, 0155, 0181)
  if NEW.to_stage = 'Closed' and NEW.from_stage = 'Returned' then
    -- (a) At least one non-void invoice OR Owner/Admin Zero-Value Override (§4.51)
    if not exists (
      select 1 from invoices
      where booking_id = NEW.booking_id and status not in ('Void')
    ) then
      if (
        (auth_user_role() in ('Owner', 'Admin') or coalesce(NEW.actor_role, '') in ('Owner', 'Admin'))
        and NEW.reason is not null
        and length(btrim(NEW.reason)) >= 10
      ) then
        insert into audit_events (
          client_uuid, table_name, record_id, action, actor_id, branch_id, reason, new_values
        )
        values (
          gen_random_uuid(), 'bookings', NEW.booking_id, 'Approve', NEW.actor_id, NEW.branch_id, btrim(NEW.reason),
          jsonb_build_object(
            'gate', 'close_no_invoice',
            'ruling', '§4.51',
            'from_stage', NEW.from_stage,
            'to_stage', NEW.to_stage
          )
        );
      else
        raise exception 'GATE:gate.close.no_invoice|Cannot close booking with no invoice.' using errcode = 'P0001';
      end if;
    end if;

    -- (b) All non-void invoices settled
    if exists (
      select 1 from invoices
      where booking_id = NEW.booking_id
        and status not in ('Void')
        and outstanding_amount > 0
    ) then
      raise exception 'GATE:gate.close.invoice_unsettled|Cannot close booking with unsettled invoices.' using errcode = 'P0001';
    end if;

    -- (c) Deposit resolved, or skipped with a named reason (0155, RULING 2026-10-06).
    -- If collateral was used in lieu of cash deposit (D1, T2-03) and has been returned,
    -- and no cash deposit was received, cash pending_amount does not block close.
    if (
      exists (
        select 1 from public.collateral_documents
        where booking_id = NEW.booking_id
          and returned_at is not null
      )
      and not exists (
        select 1 from public.collateral_documents
        where booking_id = NEW.booking_id
          and returned_at is null
      )
      and coalesce((select received_amount from security_deposits where booking_id = NEW.booking_id), 0) = 0
    ) then
      -- Collateral held in lieu of cash deposit has been fully returned to client; resolved.
      null;
    elsif (v_deposit_required > 0 and not exists (select 1 from security_deposits where booking_id = NEW.booking_id))
       or exists (
        select 1 from security_deposits
        where booking_id = NEW.booking_id
          and (pending_amount > 0 or (received_amount - refunded_amount - applied_amount) > 0)
      ) then
      if NEW.deposit_skip_reason is not null and length(btrim(NEW.deposit_skip_reason)) >= 10 then
        if not (auth_is_manager_or_above() or coalesce(NEW.actor_role, '') in ('Owner', 'Admin', 'Manager')) then
          raise exception 'GATE:gate.close.deposit_skip_role|Only Manager or above can close a rental without settling its deposit.' using errcode = 'P0001';
        end if;

        insert into audit_events (
          client_uuid, table_name, record_id, action, actor_id, branch_id, reason, new_values
        )
        values (
          gen_random_uuid(), 'bookings', NEW.booking_id, 'Approve', NEW.actor_id, NEW.branch_id, btrim(NEW.deposit_skip_reason),
          jsonb_build_object(
            'gate', 'close_deposit_skipped',
            'ruling', '2026-10-06',
            'deposit_required', v_deposit_required,
            'deposit_held', (
              select coalesce(sum(received_amount - refunded_amount - applied_amount), 0)
              from security_deposits where booking_id = NEW.booking_id
            ),
            'deposit_pending', (
              select coalesce(sum(pending_amount), 0)
              from security_deposits where booking_id = NEW.booking_id
            ),
            'from_stage', NEW.from_stage,
            'to_stage', NEW.to_stage
          )
        );
      else
        raise exception 'GATE:gate.close.deposit_unresolved|Cannot close booking with unresolved security deposit.' using errcode = 'P0001';
      end if;
    end if;

    -- (d) No open cases
    if exists (
      select 1
      from cases
      where linked_booking_id = NEW.booking_id
        and status not in ('Resolved', 'Closed', 'Cancelled')
    ) then
      raise exception 'GATE:gate.close.open_case|Cannot close booking with open cases.' using errcode = 'P0001';
    end if;

    -- (e) No live reservations
    if exists (
      select 1
      from inventory_reservations
      where booking_id = NEW.booking_id
        and released_at is null
    ) then
      raise exception 'GATE:gate.close.reservation_live|Cannot close booking with live reservations.' using errcode = 'P0001';
    end if;

    -- (f) No damage finding awaiting approval (RL-06)
    if exists (
      select 1
      from damage_findings df
      left join return_lines rl on rl.id = df.return_line_id
      left join booking_lines bl on bl.id = rl.booking_line_id
      left join cleaning_queue_entries cqe on cqe.id = df.cleaning_queue_entry_id
      where df.approval_state = 'Pending Approval'
        and df.voided_at is null
        and (bl.booking_id = NEW.booking_id or cqe.booking_id = NEW.booking_id)
    ) then
      raise exception 'GATE:gate.close.damage_pending|Cannot close booking with damage findings still pending approval.' using errcode = 'P0001';
    end if;

    -- (g) Collateral held check (D1, T2-03)
    if exists (
      select 1 from public.collateral_documents
      where booking_id = NEW.booking_id
        and returned_at is null
    ) then
      raise exception 'GATE:gate.close.collateral_held|Cannot close booking while client collateral (ID card) is still held. Return collateral first.' using errcode = 'P0001';
    end if;
  end if;

  -- Publish GUCs for downstream triggers if needed
  perform set_config('app.stage_override_reason', coalesce(NEW.reason, ''), true);
  perform set_config('app.stage_actor_id',        coalesce(NEW.actor_id::text, ''), true);
  perform set_config('app.stage_branch_id',      coalesce(NEW.branch_id::text, ''), true);

  -- Perform the booking stage update
  update bookings
  set stage      = NEW.to_stage,
      closed_at  = case
                     when NEW.to_stage = 'Closed' then NEW.occurred_at
                     when NEW.from_stage = 'Closed' and NEW.to_stage = 'Returned' then null
                     else closed_at
                   end,
      updated_at = now(),
      updated_by = NEW.actor_id
  where id = NEW.booking_id;

  return NEW;
end;
$$;

-- =============================================================================
-- 4. Update extend_booking with gate.extend.clash and Manager Decision
-- =============================================================================
create or replace function public.extend_booking(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking_id      uuid := (p_payload ->> 'booking_id')::uuid;
  v_days            integer := coalesce((p_payload ->> 'days')::integer, (p_payload ->> 'extension_days')::integer, 0);
  v_reason          text := btrim(coalesce(p_payload ->> 'reason', ''));
  v_pricing_option  text := lower(btrim(coalesce(p_payload ->> 'pricing_option', 'same_rate')));
  v_decision        text := lower(btrim(coalesce(p_payload ->> 'manager_decision', '')));
  v_actor           uuid;
  v_claimed_actor   uuid := nullif(p_payload ->> 'actor_id', '')::uuid;
  v_claimed_by      uuid := nullif(p_payload ->> 'extended_by', '')::uuid;
  v_role            system_role;
  v_booking         bookings%rowtype;
  v_now             timestamptz := now();
  v_old_return      timestamptz;
  v_new_return      timestamptz;
  v_client_uuid     uuid := nullif(coalesce(p_payload ->> 'client_uuid', ''), '')::uuid;
  v_resync          jsonb;
  v_clash_booking_id uuid;
  v_clash_booking_no text;
  v_clash_asset_id   uuid;
begin
  if v_booking_id is null then
    raise exception 'extend_booking: booking_id is required.';
  end if;

  if v_days < 1 then
    raise exception 'extend_booking: extension days must be at least 1 (got %).', v_days;
  end if;

  if char_length(v_reason) < 10 then
    raise exception
      'extend_booking: extension reason must be at least 10 characters (got % characters). State why the booking is being extended.',
      char_length(v_reason);
  end if;

  if v_pricing_option not in ('same_rate', 'standard_rate') then
    raise exception
      'extend_booking: invalid pricing_option "%" (must be "same_rate" or "standard_rate").',
      v_pricing_option;
  end if;

  -- 1. Read booking
  select * into v_booking from bookings where id = v_booking_id;
  if not found then
    raise exception 'extend_booking: booking % does not exist.', v_booking_id;
  end if;

  if v_booking.cancelled_at is not null then
    raise exception 'extend_booking: booking % is cancelled and cannot be extended.', v_booking.booking_no;
  end if;

  if v_booking.closed_at is not null or v_booking.stage = 'Closed' then
    raise exception 'extend_booking: booking % is Closed and cannot be extended.', v_booking.booking_no;
  end if;

  if v_booking.stage = 'Returned' then
    raise exception 'extend_booking: booking % has already Returned and cannot be extended.', v_booking.booking_no;
  end if;

  if v_booking.stage not in ('Quote', 'Booked', 'Packed', 'On Rent') then
    raise exception 'extend_booking: booking % is at stage % and cannot be extended.', v_booking.booking_no, v_booking.stage;
  end if;

  -- 2. Role & permission validation
  v_role := auth_user_role();
  if v_role is null or v_role not in ('Owner', 'Admin', 'Manager', 'Coordinator') then
    raise exception
      'extend_booking: this session (%) may not extend a booking. Coordinator, Manager, Admin and Owner only.',
      coalesce(v_role::text, 'unidentified')
      using errcode = '42501';
  end if;

  v_actor := auth_user_id();
  if v_actor is null then
    raise exception 'extend_booking: an authenticated staff user is required.'
      using errcode = '42501';
  end if;

  if (v_claimed_actor is not null and v_claimed_actor is distinct from v_actor)
     or (v_claimed_by is not null and v_claimed_by is distinct from v_actor) then
    raise exception 'extend_booking: supplied actor does not match the authenticated session.'
      using errcode = '42501';
  end if;

  if v_role = 'Coordinator'
     and (auth_user_branch_id() is null
          or v_booking.branch_id is distinct from auth_user_branch_id()) then
    raise exception 'extend_booking: booking belongs to another branch.'
      using errcode = '42501';
  end if;

  -- 3. Calculate new return timestamp
  v_old_return := v_booking.return_at;
  v_new_return := v_old_return + (v_days || ' days')::interval;

  -- 4. Check for reservation clashes on extended period (T3-29, B41, W10)
  select r.booking_id, r.asset_id, b.booking_no
    into v_clash_booking_id, v_clash_asset_id, v_clash_booking_no
    from inventory_reservations r
    join bookings b on b.id = r.booking_id
   where r.booking_id <> v_booking_id
     and r.released_at is null
     and r.asset_id in (
       select asset_id from inventory_reservations
        where booking_id = v_booking_id and released_at is null and asset_id is not null
     )
     and r.period && tstzrange(v_old_return, v_new_return, '[)')
   limit 1;

  if v_clash_booking_id is not null then
    -- A clash exists! Coordinator cannot decide alone (gate.extend.clash)
    if v_role = 'Coordinator' then
      raise exception 'GATE:gate.extend.clash|Extension clashes with subsequent reservation (%) (no_double_booking exclusion). Sent to Manager for decision.',
        v_clash_booking_no
        using errcode = '42501';
    end if;

    -- Manager / Admin / Owner decision required
    if v_decision = '' or v_decision is null then
      raise exception 'GATE:gate.extend.clash|Extension clashes with subsequent reservation (%) (no_double_booking exclusion). Manager decision required (reassign_next, mark_at_risk, or refuse).',
        v_clash_booking_no
        using errcode = 'P0001';
    end if;

    if v_decision = 'refuse' then
      raise exception 'GATE:gate.extend.clash|Extension refused due to clash with booking %.',
        v_clash_booking_no
        using errcode = 'P0001';
    end if;

    if v_decision not in ('reassign_next', 'mark_at_risk') then
      raise exception 'GATE:gate.extend.clash|Invalid manager decision "%" (must be reassign_next, mark_at_risk, or refuse).',
        v_decision
        using errcode = 'P0001';
    end if;

    -- For both 'mark_at_risk' and 'reassign_next':
    -- 1. Deactivate the colliding reservation hold on the next booking to avoid GiST exclusion violation
    update inventory_reservations
       set released_at = v_now,
           released_reason = 'Displaced by Manager extension approval (at-risk)'
     where booking_id = v_clash_booking_id
       and asset_id = v_clash_asset_id
       and released_at is null;

    -- 2. Insert at-risk record on the next booking
    insert into booking_at_risk_records (
      booking_id,
      clashing_booking_id,
      asset_id,
      cause,
      decision,
      notes,
      client_uuid,
      created_by
    ) values (
      v_clash_booking_id,
      v_booking_id,
      v_clash_asset_id::text,
      'extension_clash',
      v_decision,
      v_reason,
      coalesce(nullif(p_payload ->> 'at_risk_client_uuid', '')::uuid, gen_random_uuid()),
      v_actor
    );
  end if;

  -- 5. Update bookings.return_at
  update bookings
     set return_at = v_new_return,
         updated_at = v_now,
         updated_by = v_actor
   where id = v_booking_id;

  -- 6. Update booking_lines days (and discount according to W41 pricing choice)
  if v_pricing_option = 'same_rate' then
    update booking_lines
       set discount_amount = case
             when days > 0 and discount_amount is not null and discount_amount > 0 then
               round((discount_amount::numeric / days::numeric) * (days + v_days)::numeric, 2)
             else discount_amount
           end,
           days = days + v_days,
           updated_at = v_now
     where booking_id = v_booking_id
       and voided_at is null
       and days is not null;
  else
    update booking_lines
       set days = days + v_days,
           updated_at = v_now
     where booking_id = v_booking_id
       and voided_at is null
       and days is not null;
  end if;

  -- 7. Update inventory_reservations for this booking
  update inventory_reservations
     set period = tstzrange(lower(period), v_new_return, '[)')
   where booking_id = v_booking_id
     and released_at is null;

  -- 8. Re-sync draft invoice if one exists (T3-14b)
  if exists (select 1 from invoices where booking_id = v_booking_id and status = 'Draft') then
    v_resync := resync_draft_invoice(v_booking_id);
  end if;

  -- 9. Audit event
  insert into audit_events (
    client_uuid,
    table_name,
    record_id,
    action,
    actor_id,
    branch_id,
    old_values,
    new_values,
    reason
  ) values (
    coalesce(v_client_uuid, gen_random_uuid()),
    'bookings',
    v_booking_id,
    'Update',
    v_actor,
    v_booking.branch_id,
    jsonb_build_object(
      'return_at', v_old_return
    ),
    jsonb_build_object(
      'return_at', v_new_return,
      'days_added', v_days,
      'pricing_option', v_pricing_option,
      'manager_decision', nullif(v_decision, ''),
      'clash_booking_id', v_clash_booking_id,
      'reason', v_reason
    ),
    v_reason
  );

  return jsonb_build_object(
    'success',           true,
    'booking_id',        v_booking_id,
    'booking_no',        v_booking.booking_no,
    'old_return_at',     v_old_return,
    'new_return_at',     v_new_return,
    'days_added',        v_days,
    'days_extended',     v_days,
    'pricing_option',    v_pricing_option,
    'manager_decision',  nullif(v_decision, ''),
    'clash_detected',    (v_clash_booking_id is not null),
    'at_risk_booking_id', v_clash_booking_id,
    'invoice_resync',    v_resync
  );
end;
$$;

revoke execute on function public.extend_booking(jsonb) from public;
grant execute on function public.extend_booking(jsonb) to authenticated;

commit;
