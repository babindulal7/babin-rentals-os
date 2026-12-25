-- =============================================================================
-- 0345_quantity_stock_damage_findings.sql — 22 Dec 2026
--
-- RULING 2026-12-22 (R-1222.13): on a partial return of quantity (non-serialised)
-- stock, damaged units count as returned, and the damage blocks closing the rental
-- until it is dealt with.
-- RULING 2026-12-22 (R-1222.16, Babin's answers to O-99):
--   (1) damage on quantity stock is a damage finding with no unit, carrying the
--       product and a quantity;
--   (2) after Close, those damaged units stay out of availability until they are
--       repaired or written off;
--   (3) both ways clear it, chosen per case: repair returns the units to stock;
--       write-off reduces the product's total quantity.
--
-- ## Why
--
-- damage_findings.unit_id was NOT NULL (0003), so a quantity line could raise no
-- finding; the quantity receipt (0177) accepted only Excellent/Good/Fair, so a
-- damaged quantity unit was never counted as returned; and no capacity reader knew
-- that damaged stock was out.
--
-- ## What
--
--   1. damage_findings: unit_id becomes nullable; new product_id and qty; new
--      write-off columns (written_off_at/_by, write_off_notes) and the
--      resolution_client_uuid that makes clearing idempotent. A finding is either a
--      unit, or a product with qty >= 1 on a Return-inspection line — never
--      neither, never both. Serial findings are unchanged (the check keeps them
--      exactly as before: unit set, product_id/qty null).
--   2. validate_quantity_damage_finding(): a quantity finding must name a
--      Quantity-tracked product that is the product of its return line's booking
--      line, and the line's non-voided quantity findings cannot exceed the line
--      quantity. Its shape is immutable after insert, and its repair / write-off
--      columns are written only by resolve_quantity_damage_finding().
--   3. Partial return: the quantity receipt (0177) also accepts a line inspected
--      Damaged when it carries an open quantity finding, so the damaged units
--      release the booking's hold as returned. The damaged quantity can never
--      exceed what was received. The close gate is 0131/0181 gate (f), unchanged:
--      a quantity finding is parented on a return line and starts Pending
--      Approval, so Returned -> Closed is refused until it is decided.
--   4. Availability: quantity_damage_out(product, period) is the damaged quantity
--      that is out of stock and not still covered by the booking's own hold
--      (least(damaged, line qty - live hold qty) per line), from the moment it is
--      recorded until it is repaired, written off or voided — including after
--      Close. It is subtracted from capacity in the reservation trigger,
--      get_available_product_capacity, get_product_availability_with_holds and
--      public_availability; read_quantity_damage_out() serves the staff app.
--   5. resolve_quantity_damage_finding(finding, 'Repaired' | 'Written off', note,
--      client_uuid): repair by Owner/Admin/Manager/Technician (the
--      close_maintenance_job roles, 0184); write-off by Owner/Admin/Manager (the
--      adjust_stock roles, 0140) with a reason of at least 10 characters,
--      lowering products.total_quantity by qty (never below zero) and writing a
--      stock_adjustments row. One audit row per resolution; a replay with the same
--      client_uuid returns the same result and writes nothing.
--   6. The per-unit damage photo gate (0234): a quantity finding needs a saved
--      Damage image linked to the finding itself. Serial units unchanged.
--   7. damage_findings_v gains the new columns at the end.
--
-- N-5: written and tested locally (PGlite). Not applied to any hosted database.
-- REVERT: supabase/rollbacks/0345_revert.sql (refuses while a quantity finding
-- exists; nothing is deleted).
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Schema
-- ---------------------------------------------------------------------------
-- RULING 2026-12-22 (R-1222.16): a quantity finding carries product and quantity, no unit.
alter table public.damage_findings
  alter column unit_id drop not null,
  add column if not exists product_id uuid references public.products (id),
  add column if not exists qty integer,
  add column if not exists written_off_at timestamptz,
  add column if not exists written_off_by uuid references public.users (id),
  add column if not exists write_off_notes text,
  add column if not exists resolution_client_uuid uuid;

alter table public.damage_findings
  add constraint damage_findings_resolution_client_uuid_key unique (resolution_client_uuid);

-- RULING 2026-12-22 (R-1222.16): a finding is a unit, or a product + qty — never neither, never both.
alter table public.damage_findings
  add constraint damage_findings_unit_or_quantity check (
    (unit_id is not null and product_id is null and qty is null)
    or (unit_id is null and product_id is not null and qty is not null and qty >= 1)
  );

-- Quantity damage is recorded at Return inspection, on a return line.
alter table public.damage_findings
  add constraint damage_findings_quantity_on_return_line check (
    unit_id is not null or (source = 'Return inspection' and return_line_id is not null)
  );

-- A write-off is whole, belongs to quantity stock (a serial unit is retired instead), and excludes repair.
alter table public.damage_findings
  add constraint damage_findings_write_off_is_whole check (
    (written_off_at is null and written_off_by is null and write_off_notes is null)
    or (unit_id is null and written_off_at is not null and written_off_by is not null
        and char_length(btrim(write_off_notes)) >= 10)
  ),
  add constraint damage_findings_one_resolution check (
    not (repaired_at is not null and written_off_at is not null)
  ),
  add constraint damage_findings_resolution_key_is_quantity check (
    resolution_client_uuid is null
    or (unit_id is null and (repaired_at is not null or written_off_at is not null))
  );

comment on column public.damage_findings.product_id is
  'R-1222.16: quantity stock only. The damaged product when the finding names no unit.';
comment on column public.damage_findings.qty is
  'R-1222.16: quantity stock only. Damaged units counted as returned (R-1222.13) and held out of availability until repaired or written off.';
comment on column public.damage_findings.written_off_at is
  'R-1222.16: quantity stock written off; products.total_quantity was lowered by qty in the same transaction.';
comment on column public.damage_findings.resolution_client_uuid is
  'Law 8: the client_uuid of the repair or write-off that cleared this quantity finding. A replay returns the same result.';

create index if not exists idx_damage_findings_open_quantity
  on public.damage_findings (product_id)
  where unit_id is null and voided_at is null and repaired_at is null and written_off_at is null;

grant select (product_id, qty, written_off_at, written_off_by, write_off_notes, resolution_client_uuid)
  on public.damage_findings to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Quantity finding integrity
-- ---------------------------------------------------------------------------
create or replace function public.validate_quantity_damage_finding()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_line     public.booking_lines;
  v_tracking public.product_tracking_mode;
  v_recorded integer;
begin
  if tg_op = 'UPDATE' then
    if old.unit_id is null or new.unit_id is null then
      -- RULING 2026-12-22 (R-1222.16): what was found is fixed once recorded; correct by voiding.
      if (new.unit_id, new.product_id, new.qty, new.return_line_id, new.source)
         is distinct from (old.unit_id, old.product_id, old.qty, old.return_line_id, old.source) then
        raise exception 'GATE:damage.quantity.immutable|A quantity damage finding cannot change its product, quantity or line. Void it and record a new one.'
          using errcode = 'check_violation';
      end if;
      if (new.repaired_at, new.repaired_by, new.repair_notes, new.written_off_at, new.written_off_by,
          new.write_off_notes, new.resolution_client_uuid)
         is distinct from (old.repaired_at, old.repaired_by, old.repair_notes, old.written_off_at,
          old.written_off_by, old.write_off_notes, old.resolution_client_uuid) then
        if coalesce(current_setting('app.quantity_damage_resolution', true), '') <> 'on' then
          raise exception 'GATE:damage.quantity.resolve_rpc|Repair or write off damaged quantity stock through the audited action.'
            using errcode = 'insufficient_privilege';
        end if;
        if old.repaired_at is not null or old.written_off_at is not null then
          raise exception 'GATE:damage.quantity.already_resolved|This damaged stock is already repaired or written off.'
            using errcode = 'check_violation';
        end if;
      end if;
    end if;
    return new;
  end if;

  if new.unit_id is not null or new.product_id is null then
    return new; -- serial findings: unchanged behaviour; neither unit nor product: the shape check refuses it
  end if;

  -- An exact replay must reach the client_uuid unique index (23505), not a bounds error.
  if exists (select 1 from public.damage_findings where client_uuid = new.client_uuid) then
    return new;
  end if;

  if num_nonnulls(new.repaired_at, new.written_off_at, new.resolution_client_uuid) > 0 then
    raise exception 'GATE:damage.quantity.arrives_resolved|A new damage finding cannot arrive already repaired or written off.'
      using errcode = 'check_violation';
  end if;

  select p.tracking_mode into v_tracking from public.products p where p.id = new.product_id;
  if v_tracking is distinct from 'Quantity'::public.product_tracking_mode then
    raise exception 'GATE:damage.quantity.tracking|A damage finding without a unit is for Quantity-tracked stock only.'
      using errcode = 'check_violation';
  end if;

  select bl.* into v_line
    from public.return_lines rl
    join public.booking_lines bl on bl.id = rl.booking_line_id
   where rl.id = new.return_line_id
   for update of bl;
  if not found or v_line.voided_at is not null or v_line.product_id is distinct from new.product_id then
    raise exception 'GATE:damage.quantity.line|The damaged product must be the product on this return line.'
      using errcode = 'check_violation';
  end if;

  select coalesce(sum(df.qty), 0)::integer into v_recorded
    from public.damage_findings df
    join public.return_lines rl on rl.id = df.return_line_id
   where rl.booking_line_id = v_line.id
     and df.unit_id is null
     and df.voided_at is null;
  if v_recorded + new.qty > v_line.qty then
    raise exception 'GATE:damage.quantity.bounds|Damaged quantity cannot exceed the quantity on the booking line.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

revoke all on function public.validate_quantity_damage_finding() from public, anon, authenticated;

drop trigger if exists trg_validate_quantity_damage_finding on public.damage_findings;
create trigger trg_validate_quantity_damage_finding
  before insert or update on public.damage_findings
  for each row execute function public.validate_quantity_damage_finding();

-- ---------------------------------------------------------------------------
-- 3. Partial return: damaged quantity units count as returned (0177 bodies)
-- ---------------------------------------------------------------------------
create or replace function public.release_reservations_on_verified_return_receipt()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  session_row operation_sessions;
  inspection return_lines;
  original_receipt record;
  reversed_quantity bigint;
  maximum_quantity integer;
  current_quantity bigint;
  v_delta integer;
  v_damaged bigint;
begin
  if tg_table_name = 'session_line_movements' then
    select * into session_row from operation_sessions where id = new.session_id;
    if session_row.operation='Return' and session_row.state <> 'In Progress' then
      raise exception 'GATE:return.session.sealed|A completed Return cannot accept another receipt.';
    end if;
    if session_row.operation = 'Return' and new.unit_id is null and new.resulting_item_state = 'Returned' then
      if not exists(select 1 from bookings where id=session_row.booking_id and stage='On Rent' and cancelled_at is null) then
        raise exception 'GATE:return.quantity.stage|Quantity receipts require an active On Rent booking.';
      end if;
      perform 1 from booking_lines where id = new.booking_line_id and booking_id = session_row.booking_id for update;
      if not found then raise exception 'GATE:return.quantity.line|Receipt does not belong to this Return booking.'; end if;
      select * into inspection from return_lines rl where rl.booking_line_id = new.booking_line_id
        and rl.session_id = new.session_id and rl.inspection_state = 'Inspected'
        and rl.inspected_at >= coalesce(session_row.started_at, session_row.created_at)
        and (rl.condition in ('Excellent', 'Good', 'Fair')
             -- RULING 2026-12-22 (R-1222.13): damaged quantity units count as returned when the
             -- damage is recorded as an open quantity finding on this line (R-1222.16).
             or (rl.condition = 'Damaged' and exists (
                   select 1 from damage_findings df
                    where df.return_line_id = rl.id and df.unit_id is null and df.voided_at is null)));
      if not found then raise exception 'GATE:return.quantity.inspection|Inspect the received quantity before recording its usable Return.'; end if;
      if new.reverses_movement_id is not null then
        select * into original_receipt from record_editor_private.verified_return_quantities vq
         where vq.movement_id = new.reverses_movement_id and vq.booking_line_id = new.booking_line_id and vq.quantity_delta > 0;
        if not found then raise exception 'GATE:return.quantity.reversal|Only a verified receipt on the same line may be reversed.'; end if;
        select coalesce(sum(sm.qty),0) into reversed_quantity from session_line_movements sm
         where sm.reverses_movement_id = new.reverses_movement_id;
        if reversed_quantity > original_receipt.quantity_delta then
          raise exception 'GATE:return.quantity.reversal|A correction cannot exceed its original receipt.';
        end if;
      end if;
      select greatest(0, bl.qty - (select count(*)::integer from booking_line_units blu
        where blu.booking_line_id=bl.id and blu.asset_id is not null and blu.released_at is null))
        into maximum_quantity from booking_lines bl where bl.id=new.booking_line_id;
      select coalesce(sum(vq.quantity_delta),0) into current_quantity
        from record_editor_private.verified_return_quantities vq where vq.booking_line_id=new.booking_line_id;
      v_delta := case when new.reverses_movement_id is null then new.qty else -new.qty end;
      if current_quantity + v_delta < 0 or current_quantity + v_delta > maximum_quantity then
        raise exception 'GATE:return.quantity.bounds|Verified receipts cannot exceed the line quantity or reverse more than was received.';
      end if;
      -- RULING 2026-12-22 (R-1222.13): damaged units are part of what was received, never more.
      select coalesce(sum(df.qty), 0) into v_damaged
        from damage_findings df join return_lines rl on rl.id = df.return_line_id
       where rl.booking_line_id = new.booking_line_id and df.unit_id is null and df.voided_at is null;
      if v_damaged > current_quantity + v_delta then
        raise exception 'GATE:return.quantity.damage_bounds|Damaged quantity cannot exceed the quantity received.';
      end if;
      insert into record_editor_private.verified_return_quantities(movement_id,booking_line_id,quantity_delta,inspected_at,verified_by)
        values(new.id,new.booking_line_id,v_delta,
          inspection.inspected_at,inspection.inspected_by);
    end if;
  end if;
  perform record_editor_private.release_verified_return_holds(new.booking_line_id);
  return new;
end; $$;
revoke all on function public.release_reservations_on_verified_return_receipt() from public, anon, authenticated;

create or replace function public.guard_verified_return_facts()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare s operation_sessions;
begin
  if tg_table_name='operation_sessions' then
    if old.operation='Return' and old.state='Completed' and new.state is distinct from old.state then
      raise exception 'GATE:return.session.sealed|A completed Return cannot be reopened.';
    end if;
  elsif tg_table_name='booking_line_units' then
    if row(new.returned_at,new.return_session_id,new.condition,new.unit_state)
      is not distinct from row(old.returned_at,old.return_session_id,old.condition,old.unit_state) then return new; end if;
    if exists(select 1 from operation_sessions where id=old.return_session_id and operation='Return' and state='Completed') then
      raise exception 'GATE:return.session.sealed|A completed Return receipt cannot be changed.';
    end if;
    if new.return_session_id is not null then
      select * into s from operation_sessions where id=new.return_session_id;
      if s.operation is distinct from 'Return' or s.state is distinct from 'In Progress'
        or not exists(select 1 from booking_lines where id=new.booking_line_id and booking_id=s.booking_id) then
        raise exception 'GATE:return.session.sealed|New Return facts require this booking''s open Return session.';
      end if;
    end if;
  else
    select * into s from operation_sessions where id=new.session_id;
    if s.operation='Return' and s.state <> 'In Progress' then
      raise exception 'GATE:return.session.sealed|Inspection facts require an open Return session.';
    end if;
    if exists(select 1 from record_editor_private.verified_return_quantities vq
      join session_line_movements sm on sm.id=vq.movement_id
      where sm.session_id=new.session_id and vq.booking_line_id=new.booking_line_id)
      and (new.inspection_state is distinct from 'Inspected' or new.inspected_at is null
        or not coalesce(new.condition in ('Excellent','Good','Fair')
          -- RULING 2026-12-22 (R-1222.13): a Damaged line stays a valid receipt while its
          -- quantity damage finding is recorded (R-1222.16).
          or (new.condition = 'Damaged' and exists (
                select 1 from damage_findings df
                 where df.return_line_id = new.id and df.unit_id is null and df.voided_at is null)),false)) then
      raise exception 'GATE:return.quantity.retry|A persisted usable receipt cannot be changed on retry.';
    end if;
  end if;
  return new;
end; $$;
revoke all on function public.guard_verified_return_facts() from public,anon,authenticated;

-- ---------------------------------------------------------------------------
-- 4. Availability: open quantity damage is out of stock
-- ---------------------------------------------------------------------------
-- RULING 2026-12-22 (R-1222.16): damaged quantity units stay out of availability from the
-- moment they are recorded until repaired or written off, including after Close. Per line,
-- only the part no longer covered by the booking's own live hold counts, so a unit is never
-- counted twice (once as held, once as damaged).
create or replace function public.quantity_damage_out(p_product_id uuid, p_period tstzrange)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(sum(per_line.counted), 0)::integer
    from (
      select least(sum(df.qty), greatest(0, bl.qty - coalesce((
               select sum(ir.qty)
                 from public.inventory_reservations ir
                where ir.booking_line_id = bl.id
                  and ir.asset_id is null
                  and ir.released_at is null
                  and ir.hold_state in ('confirmed', 'active_hold')), 0))) as counted
        from public.damage_findings df
        join public.return_lines rl on rl.id = df.return_line_id
        join public.booking_lines bl on bl.id = rl.booking_line_id
       where df.unit_id is null
         and df.product_id = p_product_id
         and df.voided_at is null
         and df.repaired_at is null
         and df.written_off_at is null
         and (p_period is null or upper_inf(p_period) or df.created_at < upper(p_period))
       group by bl.id, bl.qty
    ) per_line;
$$;

revoke all on function public.quantity_damage_out(uuid, tstzrange) from public, anon, authenticated;

-- The staff app's capacity reader (src/lib/queries/availability.ts) asks the same question.
create or replace function public.read_quantity_damage_out(p_product_ids uuid[])
returns table (booking_line_id uuid, product_id uuid, qty_out integer, recorded_at timestamptz)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or not public.auth_is_staff() then
    raise exception 'Only staff can read damaged stock' using errcode = '42501';
  end if;
  if p_product_ids is null or cardinality(p_product_ids) > 500 then
    raise exception 'read_quantity_damage_out: between 0 and 500 products' using errcode = '22023';
  end if;
  return query
  select bl.id, df.product_id,
         least(sum(df.qty), greatest(0, bl.qty - coalesce((
           select sum(ir.qty)
             from public.inventory_reservations ir
            where ir.booking_line_id = bl.id
              and ir.asset_id is null
              and ir.released_at is null
              and ir.hold_state in ('confirmed', 'active_hold')), 0)))::integer,
         min(df.created_at)
    from public.damage_findings df
    join public.return_lines rl on rl.id = df.return_line_id
    join public.booking_lines bl on bl.id = rl.booking_line_id
   where df.unit_id is null
     and df.product_id = any (p_product_ids)
     and df.voided_at is null
     and df.repaired_at is null
     and df.written_off_at is null
   group by bl.id, bl.qty, df.product_id;
end;
$$;

revoke all on function public.read_quantity_damage_out(uuid[]) from public, anon;
grant execute on function public.read_quantity_damage_out(uuid[]) to authenticated;

-- 4a. The reservation capacity trigger (0310 body; only the quantity capacity line changes).
create or replace function public.enforce_inventory_reservation_capacity()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_product_id     uuid;
  v_tracking_mode  product_tracking_mode;
  v_total_quantity int;
  v_capacity       int;
  v_peak           int;
  v_held_order_no  text;
begin
  -- Released or expired holds consume nothing
  if NEW.released_at is not null or NEW.hold_state in ('released', 'expired_hold') then
    return NEW;
  end if;

  -- 3a. Serialized asset collision check against active external holds
  if NEW.asset_id is not null then
    select eh.booqable_order_number into v_held_order_no
    from public.external_holds eh
    where eh.asset_id = NEW.asset_id
      and eh.status = 'active'
      and eh.period && NEW.period
    limit 1;

    if v_held_order_no is not null then
      raise exception
        'Reservation rejected: asset % is held by Booqable booking #% over period %.',
        NEW.asset_id, v_held_order_no, NEW.period
        using errcode = '23P01';
    end if;
  end if;

  if NEW.product_id is not null then
    v_product_id := NEW.product_id;
  else
    select pu.product_id into v_product_id
    from public.product_units pu
    where pu.id = NEW.asset_id;

    if v_product_id is null then
      raise exception
        'Reservation rejected: asset % does not resolve to a product.', NEW.asset_id;
    end if;
  end if;

  select p.tracking_mode, p.total_quantity
    into v_tracking_mode, v_total_quantity
  from public.products p
  where p.id = v_product_id
  for update;

  if not found then
    raise exception
      'Reservation rejected: product % does not exist.', v_product_id;
  end if;

  if v_tracking_mode = 'Serialised' then
    select count(*) into v_capacity
    from public.product_units pu
    where pu.product_id = v_product_id
      and pu.status not in ('Maintenance', 'Missing', 'Retired')
      and (
        coalesce(pu.is_partner_unit, false) = false
        or exists (
          select 1 from public.temporary_stock ts
           where ts.id = pu.temporary_stock_id
             and ts.status = 'Active'
             and tstzrange(ts.available_from, ts.available_until, '[)') @> NEW.period
        )
      );
  else
    v_capacity := coalesce(v_total_quantity, 0) + coalesce((
      select sum(ts.quantity) from public.temporary_stock ts
       where ts.product_id = v_product_id
         and ts.tracking_mode = 'Quantity'
         and ts.status = 'Active'
         and tstzrange(ts.available_from, ts.available_until, '[)') @> NEW.period
    ), 0)
    -- RULING 2026-12-22 (R-1222.16): open quantity damage is out of stock.
    - public.quantity_damage_out(v_product_id, NEW.period);
  end if;

  -- 3b. Peak concurrency calculation including OS reservations AND active external holds
  with live as (
    select r.period, r.qty
    from public.inventory_reservations r
    where r.released_at is null
      and r.hold_state in ('confirmed', 'active_hold')
      and r.product_id = v_product_id
      and r.period && NEW.period
    union all
    select r.period, r.qty
    from public.inventory_reservations r
    join public.product_units pu on pu.id = r.asset_id
    where r.released_at is null
      and r.hold_state in ('confirmed', 'active_hold')
      and pu.product_id = v_product_id
      and r.period && NEW.period
    union all
    select eh.period, eh.qty
    from public.external_holds eh
    where eh.status = 'active'
      and eh.product_id = v_product_id
      and eh.period && NEW.period
    union all
    select eh.period, eh.qty
    from public.external_holds eh
    join public.product_units pu on pu.id = eh.asset_id
    where eh.status = 'active'
      and pu.product_id = v_product_id
      and eh.period && NEW.period
  ),
  candidates as (
    select distinct lower(l.period) as at
    from live l
    where NEW.period @> lower(l.period)
  )
  select coalesce(max(occupancy.held), 0) into v_peak
  from (
    select (
      select coalesce(sum(l.qty), 0)
      from live l
      where l.period @> c.at
    ) as held
    from candidates c
  ) occupancy;

  if v_peak > v_capacity then
    raise exception
      'Reservation rejected: product % would have % units held at once (including Booqable holds) between % and %, but stock on hand is %.',
      v_product_id, v_peak, lower(NEW.period), upper(NEW.period), v_capacity;
  end if;

  return NEW;
end;
$$;

-- 4b. get_available_product_capacity (0309 body; only the quantity capacity changes).
create or replace function public.get_available_product_capacity(
  p_product_id  uuid,
  p_period      tstzrange,
  p_ignore_booking_id uuid default null
)
returns integer
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_tracking_mode  product_tracking_mode;
  v_total_quantity integer;
  v_capacity       integer;
  v_peak           integer;
begin
  if auth.uid() is not null and not public.auth_is_staff() then
    raise exception 'Only staff can read product capacity' using errcode = '42501';
  end if;

  select tracking_mode, total_quantity
    into v_tracking_mode, v_total_quantity
    from products
   where id = p_product_id;

  if not found then
    return 0;
  end if;

  if v_tracking_mode = 'Serialised' then
    select count(*) into v_capacity
      from product_units pu
     where pu.product_id = p_product_id
       and coalesce(pu.is_partner_unit, false) = false
       and pu.status not in ('Maintenance', 'Missing', 'Retired');

    select v_capacity + count(*) into v_capacity
      from product_units pu
      join temporary_stock ts on ts.id = pu.temporary_stock_id
     where pu.product_id = p_product_id
       and pu.is_partner_unit = true
       and ts.status = 'Active'
       and tstzrange(ts.available_from, ts.available_until, '[)') @> p_period
       and pu.status not in ('Maintenance', 'Missing', 'Retired');
  else
    v_capacity := coalesce(v_total_quantity, 0);

    select v_capacity + coalesce(sum(ts.quantity), 0) into v_capacity
      from temporary_stock ts
     where ts.product_id = p_product_id
       and ts.tracking_mode = 'Quantity'
       and ts.status = 'Active'
       and tstzrange(ts.available_from, ts.available_until, '[)') @> p_period;

    -- RULING 2026-12-22 (R-1222.16): open quantity damage is out of stock.
    v_capacity := v_capacity - public.quantity_damage_out(p_product_id, p_period);
  end if;

  with live as (
    select r.period, r.qty
      from inventory_reservations r
     where r.released_at is null
       and r.hold_state in ('confirmed', 'active_hold')
       and (p_ignore_booking_id is null or r.booking_id is distinct from p_ignore_booking_id)
       and r.product_id = p_product_id
       and r.period && p_period
    union all
    select r.period, r.qty
      from inventory_reservations r
      join product_units pu on pu.id = r.asset_id
     where r.released_at is null
       and r.hold_state in ('confirmed', 'active_hold')
       and (p_ignore_booking_id is null or r.booking_id is distinct from p_ignore_booking_id)
       and pu.product_id = p_product_id
       and r.period && p_period
    union all
    select eh.period, eh.qty
      from external_holds eh
     where eh.status = 'active'
       and eh.product_id = p_product_id
       and eh.period && p_period
    union all
    select eh.period, eh.qty
      from external_holds eh
      join product_units pu on pu.id = eh.asset_id
     where eh.status = 'active'
       and pu.product_id = p_product_id
       and eh.period && p_period
  ),
  candidates as (
    select lower(p_period) as at
    union
    select distinct lower(l.period) as at
      from live l
     where p_period @> lower(l.period)
  )
  select coalesce(max(occupancy.held), 0) into v_peak
    from (
      select (
        select coalesce(sum(l.qty), 0)
          from live l
         where l.period @> c.at
      ) as held
      from candidates c
    ) occupancy;

  return greatest(0, v_capacity - v_peak);
end;
$$;

revoke all on function public.get_available_product_capacity(uuid, tstzrange, uuid) from public, anon;
grant execute on function public.get_available_product_capacity(uuid, tstzrange, uuid) to authenticated;

-- 4c. get_product_availability_with_holds (0308 body; available_count subtracts damage).
create or replace function public.get_product_availability_with_holds(p_product_id uuid, p_start timestamp with time zone, p_end timestamp with time zone)
 returns table(total_stock integer, reserved_count integer, external_hold_count integer, available_count integer)
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_total_stock int := 0;
  v_reserved int := 0;
  v_holds int := 0;
  v_damaged int := 0;
  v_period tstzrange;
begin
  if auth.uid() is not null and not public.auth_is_staff() then
    raise exception 'Only staff can read product availability' using errcode = '42501';
  end if;

  v_period := tstzrange(p_start, p_end, '[)');

  select coalesce(p.total_quantity, 0)
    into v_total_stock
    from public.products p
   where p.id = p_product_id;

  select coalesce(sum(r.qty), 0)
    into v_reserved
    from public.inventory_reservations r
   where r.product_id = p_product_id
     and r.hold_state in ('confirmed', 'active_hold')
     and r.released_at is null
     and r.period && v_period;

  select coalesce(sum(h.qty), 0)
    into v_holds
    from public.external_holds h
   where h.product_id = p_product_id
     and h.status = 'active'
     and h.period && v_period;

  -- RULING 2026-12-22 (R-1222.16): open quantity damage is out of stock.
  v_damaged := public.quantity_damage_out(p_product_id, v_period);

  total_stock := v_total_stock;
  reserved_count := v_reserved;
  external_hold_count := v_holds;
  available_count := greatest(0, v_total_stock - v_reserved - v_holds - v_damaged);
  return next;
end;
$function$;

-- 4d. public_availability (0343 body; reserved_qty adds open quantity damage per day).
create or replace function public.public_availability(
  p_product_ids uuid[],
  p_from date,
  p_to date
)
returns table (
  product_id uuid,
  day date,
  available boolean
)
language plpgsql
security definer
stable
set search_path = public, pg_temp
set statement_timeout = '2s'
as $$
declare
  v_count integer;
  v_span integer;
begin
  if p_product_ids is null then
    raise exception 'public_availability: product_ids array is required';
  end if;

  v_count := cardinality(p_product_ids);
  if v_count is null or v_count < 1 or v_count > 30 then
    raise exception 'public_availability: product_ids count must be between 1 and 30 (got %)', coalesce(v_count, 0);
  end if;

  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'public_availability: invalid date range';
  end if;

  v_span := p_to - p_from;
  if v_span > 60 then
    raise exception 'public_availability: date range cannot exceed 60 days (got %)', v_span;
  end if;

  if p_from < (current_date - 1) then
    raise exception 'public_availability: date range cannot start before yesterday';
  end if;

  return query
  with dates as (
    select d::date as day
    from generate_series(p_from::timestamp, p_to::timestamp, '1 day'::interval) as d
  ),
  queried_items as (
    select distinct unnest(p_product_ids) as pid
  ),
  publicly_queryable as (
    select qi.pid, catalogue.kind
    from queried_items qi
    join public.public_catalogue_v catalogue on catalogue.id = qi.pid
  ),
  product_expansion as (
    select
      qi.pid as requested_id,
      p.id as underlying_product_id,
      1 as required_qty,
      false as is_bundle
    from publicly_queryable qi
    join public.products p on p.id = qi.pid
    where qi.kind = 'product'
    union all
    select
      qi.pid as requested_id,
      bi.product_id as underlying_product_id,
      bi.quantity as required_qty,
      true as is_bundle
    from publicly_queryable qi
    join public.bundles b on b.id = qi.pid
    join public.bundle_items bi on bi.bundle_id = b.id
    where qi.kind = 'bundle'
  ),
  product_capacity as (
    select
      p.id as product_id,
      case
        when p.tracking_mode = 'Serialised' then (
          select count(*)::integer
          from public.product_units pu
          where pu.product_id = p.id
            and pu.retired_at is null
            and pu.status not in ('Maintenance', 'Missing', 'Retired')
        )
        else coalesce(p.total_quantity, 0)
      end as capacity
    from public.products p
    where p.id in (select underlying_product_id from product_expansion)
  ),
  component_day_status as (
    select
      pe.requested_id,
      pe.underlying_product_id,
      d.day,
      pe.required_qty,
      pc.capacity,
      coalesce(
        (
          select sum(ir.qty)::integer
          from public.inventory_reservations ir
          where ir.released_at is null
            and (
              ir.product_id = pe.underlying_product_id
              or ir.asset_id in (
                select pu.id
                from public.product_units pu
                where pu.product_id = pe.underlying_product_id
              )
            )
            and ir.period && tstzrange(
              (d.day::text || ' 06:00:00+05:45')::timestamptz,
              ((d.day + 1)::text || ' 06:00:00+05:45')::timestamptz,
              '[)'
            )
        ),
        0
      )
      + coalesce(
        (
          select sum(eh.qty)::integer
          from public.external_holds eh
          where eh.status = 'active'
            and eh.product_id = pe.underlying_product_id
            and eh.period && tstzrange(
              (d.day::text || ' 06:00:00+05:45')::timestamptz,
              ((d.day + 1)::text || ' 06:00:00+05:45')::timestamptz,
              '[)'
            )
        ),
        0
      )
      -- RULING 2026-12-22 (R-1222.16): damaged quantity stock is out until repaired or written off.
      + public.quantity_damage_out(
          pe.underlying_product_id,
          tstzrange(
            (d.day::text || ' 06:00:00+05:45')::timestamptz,
            ((d.day + 1)::text || ' 06:00:00+05:45')::timestamptz,
            '[)'
          )
        ) as reserved_qty
    from product_expansion pe
    cross join dates d
    join product_capacity pc on pc.product_id = pe.underlying_product_id
  )
  select
    cds.requested_id as product_id,
    cds.day,
    bool_and((cds.capacity - cds.reserved_qty) >= cds.required_qty) as available
  from component_day_status cds
  group by cds.requested_id, cds.day
  order by cds.requested_id, cds.day;
end;
$$;

revoke all on function public.public_availability(uuid[], date, date) from public;
grant execute on function public.public_availability(uuid[], date, date) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Clearing: repair or write-off, per case
-- ---------------------------------------------------------------------------
create or replace function public.resolve_quantity_damage_finding(
  p_finding_id  uuid,
  p_outcome     text,
  p_note        text,
  p_client_uuid uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid     uuid := auth.uid();
  v_role    text := public.auth_user_role()::text;
  v_note    text := btrim(coalesce(p_note, ''));
  v_finding public.damage_findings;
  v_before  integer;
  v_after   integer;
begin
  if v_uid is null or v_role is null then
    raise exception 'GATE:damage.quantity.signed_in|Sign in to clear damaged stock.' using errcode = '42501';
  end if;
  if p_client_uuid is null then
    raise exception 'GATE:damage.quantity.idempotency|Clearing damaged stock requires a client UUID.' using errcode = 'P0001';
  end if;
  if p_outcome is null or p_outcome not in ('Repaired', 'Written off') then
    raise exception 'GATE:damage.quantity.outcome|Choose Repaired or Written off.' using errcode = 'P0001';
  end if;

  -- Law 8: a replay returns the result of the write that landed.
  select * into v_finding from public.damage_findings where resolution_client_uuid = p_client_uuid;
  if found then
    if v_finding.id <> p_finding_id
       or (p_outcome = 'Repaired') <> (v_finding.repaired_at is not null) then
      raise exception 'GATE:damage.quantity.idempotency_conflict|This client UUID already cleared different damaged stock.' using errcode = 'P0001';
    end if;
    return jsonb_build_object(
      'damage_finding_id', v_finding.id,
      'product_id', v_finding.product_id,
      'qty', v_finding.qty,
      'outcome', case when v_finding.repaired_at is not null then 'Repaired' else 'Written off' end,
      'resolved_at', coalesce(v_finding.repaired_at, v_finding.written_off_at),
      'total_quantity', (select total_quantity from public.products where id = v_finding.product_id),
      'replayed', true);
  end if;

  -- RULING 2026-12-22 (R-1222.16): repair follows close_maintenance_job's roles (0184, D4:
  -- Technician or Manager+); write-off lowers stock, so it follows adjust_stock's roles
  -- (0140, RULING 2026-09-29: Owner, Admin, Manager, with a reason).
  if p_outcome = 'Repaired' then
    if v_role not in ('Owner', 'Admin', 'Manager', 'Technician') then
      raise exception 'GATE:damage.quantity.repair_role|Only a Technician, Manager, Admin or Owner can return repaired stock.' using errcode = '42501';
    end if;
    if char_length(v_note) < 3 then
      raise exception 'GATE:damage.quantity.note|Write what was repaired (at least 3 characters).' using errcode = 'P0001';
    end if;
  else
    if v_role not in ('Owner', 'Admin', 'Manager') then
      raise exception 'GATE:damage.quantity.write_off_role|Only Owner, Admin or Manager can write off stock.' using errcode = '42501';
    end if;
    if char_length(v_note) < 10 then
      raise exception 'GATE:damage.quantity.reason|A write-off needs a reason of at least 10 characters.' using errcode = 'P0001';
    end if;
  end if;

  select * into v_finding from public.damage_findings where id = p_finding_id for update;
  if not found or v_finding.unit_id is not null then
    raise exception 'GATE:damage.quantity.not_found|This is not a damage finding on quantity stock.' using errcode = 'P0001';
  end if;
  if v_finding.voided_at is not null then
    raise exception 'GATE:damage.quantity.voided|This damage finding is voided.' using errcode = 'P0001';
  end if;
  if v_finding.repaired_at is not null or v_finding.written_off_at is not null then
    raise exception 'GATE:damage.quantity.already_resolved|This damaged stock is already repaired or written off.' using errcode = 'P0001';
  end if;

  perform set_config('app.quantity_damage_resolution', 'on', true);

  if p_outcome = 'Repaired' then
    update public.damage_findings
       set repaired_at = clock_timestamp(),
           repaired_by = v_uid,
           repair_notes = v_note,
           resolution_client_uuid = p_client_uuid,
           updated_at = now()
     where id = p_finding_id;
    select total_quantity into v_after from public.products where id = v_finding.product_id;
  else
    -- Nothing is deleted: the product row stays; only its quantity goes down.
    select total_quantity into v_before from public.products where id = v_finding.product_id for update;
    if coalesce(v_before, 0) < v_finding.qty then
      raise exception 'GATE:damage.quantity.write_off_below_zero|Writing this off would take stock below zero.' using errcode = 'P0001';
    end if;
    v_after := v_before - v_finding.qty;
    update public.products
       set total_quantity = v_after, updated_at = now(), updated_by = v_uid
     where id = v_finding.product_id;
    insert into public.stock_adjustments
      (client_uuid, product_id, delta, quantity_before, quantity_after, reason, created_by)
    values
      (md5(p_client_uuid::text || ':quantity-damage-write-off')::uuid, v_finding.product_id,
       -v_finding.qty, v_before, v_after, 'Damaged stock written off: ' || v_note, v_uid);
    update public.damage_findings
       set written_off_at = clock_timestamp(),
           written_off_by = v_uid,
           write_off_notes = v_note,
           resolution_client_uuid = p_client_uuid,
           updated_at = now()
     where id = p_finding_id;
  end if;

  perform set_config('app.quantity_damage_resolution', 'off', true);

  insert into public.audit_events
    (client_uuid, event_class, category, module, action, severity, status,
     table_name, record_id, actor_id, actor_role, old_values, new_values, reason)
  values
    (p_client_uuid, 'status change', 'Inventory'::audit_category, 'Inventory'::audit_module,
     'Update'::audit_action, 'Informational', 'Success', 'damage_findings', p_finding_id,
     v_uid, public.auth_user_role(),
     jsonb_build_object('state', 'Damaged', 'total_quantity', v_before),
     jsonb_build_object('outcome', p_outcome, 'product_id', v_finding.product_id,
       'qty', v_finding.qty, 'total_quantity', v_after),
     v_note);

  return jsonb_build_object(
    'damage_finding_id', p_finding_id,
    'product_id', v_finding.product_id,
    'qty', v_finding.qty,
    'outcome', p_outcome,
    'resolved_at', clock_timestamp(),
    'total_quantity', v_after,
    'replayed', false);
end;
$$;

revoke all on function public.resolve_quantity_damage_finding(uuid, text, text, uuid) from public, anon;
grant execute on function public.resolve_quantity_damage_finding(uuid, text, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Damage photo gate (0234 body): quantity findings need a photo of their own
-- ---------------------------------------------------------------------------
create or replace function public.require_return_damage_photo_per_unit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_return_session_id uuid;
begin
  if tg_table_name = 'operation_sessions' then
    if new.operation <> 'Return' or new.state <> 'Completed'
      or old.state is not distinct from new.state then
      return new;
    end if;
    v_return_session_id := new.id;
  else
    if new.to_stage <> 'Returned' or new.from_stage is distinct from 'On Rent' then
      return new;
    end if;
    select session.id into v_return_session_id
    from public.operation_sessions session
    where session.booking_id = new.booking_id and session.operation = 'Return'
      and session.state in ('In Progress', 'Completed')
    order by session.created_at desc
    limit 1;
  end if;

  if exists (
    select 1
    from (
      select finding.unit_id
      from public.damage_findings finding
      join public.return_lines receipt on receipt.id = finding.return_line_id
      where receipt.session_id = v_return_session_id and finding.voided_at is null
        and finding.unit_id is not null
      union
      select unit.asset_id
      from public.booking_line_units unit
      where unit.return_session_id = v_return_session_id
        and unit.unit_state = 'Damaged'
    ) flagged
    where not exists (
      select 1
      from public.evidence_references reference
      join public.evidence_files file on file.id = reference.evidence_file_id
      where reference.booking_id = new.booking_id
        and reference.item_id = flagged.unit_id
        and reference.removed_at is null
        and file.removed_at is null
        and file.media_type = 'Image'
        and file.category = 'Damage'
    )
  ) then
    raise exception 'GATE:gate.return.damage_photo_per_unit|Save a damage photo for each flagged unit before completing Return.';
  end if;

  -- RULING 2026-12-22 (R-1222.16): a quantity finding has no unit, so its photo is linked
  -- to the finding itself.
  if exists (
    select 1
    from public.damage_findings finding
    join public.return_lines receipt on receipt.id = finding.return_line_id
    where receipt.session_id = v_return_session_id
      and finding.voided_at is null
      and finding.unit_id is null
      and not exists (
        select 1
        from public.evidence_references reference
        join public.evidence_files file on file.id = reference.evidence_file_id
        where reference.booking_id = new.booking_id
          and reference.damage_finding_id = finding.id
          and reference.removed_at is null
          and file.removed_at is null
          and file.media_type = 'Image'
          and file.category = 'Damage'
      )
  ) then
    raise exception 'GATE:gate.return.damage_photo_per_unit|Save a damage photo for each damaged quantity before completing Return.';
  end if;

  return new;
end;
$$;

revoke all on function public.require_return_damage_photo_per_unit() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7. Masked read surface (0303 view, new columns appended)
-- ---------------------------------------------------------------------------
create or replace view public.damage_findings_v as
select
  id,
  client_uuid,
  source,
  return_line_id,
  cleaning_queue_entry_id,
  unit_id,
  damage_type,
  description,
  severity,
  case
    when auth_can_view_money() then estimated_cost
    else null::numeric
  end as estimated_cost,
  approval_state,
  approved_by,
  approved_at,
  disposition,
  case_id,
  charge_id,
  voided_at,
  created_at,
  created_by,
  updated_at,
  repaired_at,
  repaired_by,
  repair_maintenance_id,
  repair_notes,
  declined_at,
  declined_by,
  case when auth_can_view_money() then decline_reason else null::text end as decline_reason,
  product_id,
  qty,
  written_off_at,
  written_off_by,
  write_off_notes
from public.damage_findings
where auth_is_staff();

revoke all on public.damage_findings_v from anon, public;
revoke insert, update, delete, truncate on public.damage_findings_v from authenticated;
grant select on public.damage_findings_v to authenticated;

do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'damage_findings'
                and column_name = 'unit_id' and is_nullable = 'NO') then
    raise exception '0345 post-condition failed: damage_findings.unit_id is still NOT NULL.';
  end if;
  if (select count(*) from pg_constraint
        where conrelid = 'public.damage_findings'::regclass
          and conname in ('damage_findings_unit_or_quantity', 'damage_findings_quantity_on_return_line',
                          'damage_findings_write_off_is_whole', 'damage_findings_one_resolution',
                          'damage_findings_resolution_key_is_quantity')) <> 5 then
    raise exception '0345 post-condition failed: the five shape checks must exist.';
  end if;
  if has_column_privilege('authenticated', 'public.damage_findings', 'estimated_cost', 'select') then
    raise exception '0345 post-condition failed: estimated_cost is readable on the base table (Law 6).';
  end if;
end
$$;

commit;
