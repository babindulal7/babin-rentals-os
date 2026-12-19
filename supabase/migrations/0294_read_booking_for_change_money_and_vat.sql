-- 0294_read_booking_for_change_money_and_vat.sql
-- CFG-01 second pass (docs/audits/CONFIGURATION_COVERAGE.md §1a).
--
-- 1. Law 6 (N-2 finding): read_booking_for_change (0243) admitted Warehouse, a money-blind role, and
--    returns line rates, crew day rates, accommodation and meals, delivery and fuel charges, discounts
--    and deposit_required — through SECURITY DEFINER, so column grants do not apply. Nothing lets
--    Warehouse save the result: change_booking admits only Owner, Admin, Manager and Coordinator, and
--    rbac.canChangeBooking matches. The read now admits the same four roles. Stricter only (B-1).
-- 2. CFG-01 N-1: the result carries the booking's vat_rate, so the change editor previews the stored
--    rate instead of a hard-coded 13%. The revision hash now includes it; both the read and
--    change_booking's revision check use this same function, so they stay consistent. An editor
--    opened before this migration and saved after it gets the existing "reload" message once.
--
-- Body otherwise identical to 0243. No figure, default or capability is added.
-- Ledger: docs/plans/MIGRATION_LEDGER.md row 0294. N-5: written, not applied.
-- REVERT: re-run the 0243 definition of public.read_booking_for_change.

begin;

create or replace function public.read_booking_for_change(p_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  b bookings;
  result jsonb;
  line_rows jsonb;
  crew_rows jsonb;
  transport_row jsonb;
  discounts jsonb;
  v_role text;
begin
  v_role := auth_user_role();
  -- RULING 2026-12-12 (CFG-01 N-2): Warehouse removed. This read returns line rates, crew day rates,
  -- delivery charges, discounts and the deposit; Warehouse is money-blind (Law 6, N-1) and
  -- change_booking already refuses it (C+ only), as does rbac.canChangeBooking.
  if v_role is null or v_role not in ('Owner', 'Admin', 'Manager', 'Coordinator') then
    raise exception 'You cannot edit this booking.' using errcode = '42501';
  end if;

  select * into b from bookings where id::text = p_id or booking_no = p_id;
  if b.id is null then
    raise exception 'Booking not found.';
  end if;

  if b.cancelled_at is not null then
    raise exception 'Cancelled bookings cannot be edited.';
  end if;

  if b.stage in ('Returned', 'Closed') or b.closed_at is not null then
    raise exception 'Returned or closed bookings cannot be edited. Use operational corrections.';
  end if;

  select coalesce(jsonb_agg(
    record_editor_private.pick(to_jsonb(l), array[
      'id', 'client_uuid', 'parent_line_id', 'line_type', 'product_id', 'bundle_id',
      'description', 'qty', 'days', 'rate', 'discount_amount', 'is_included',
      'service_basis', 'line_note', 'sort_order'
    ]) || jsonb_build_object(
      'name', coalesce(l.description, p.name, k.name),
      'parent_client_uuid', parent.client_uuid,
      'is_packed', exists (
        select 1 from packing_lines pl
         where pl.booking_line_id = l.id and pl.state = 'Packed'
      ) or (
        b.stage in ('Packed', 'On Rent') and exists (
          select 1 from booking_line_units blu
           where blu.booking_line_id = l.id and blu.released_at is null
        )
      )
    ) order by l.sort_order, l.id
  ), '[]'::jsonb) into line_rows
  from booking_lines l
  left join products p on p.id = l.product_id
  left join bundles k on k.id = l.bundle_id
  left join booking_lines parent on parent.id = l.parent_line_id
  where l.booking_id = b.id and l.voided_at is null;

  select coalesce(jsonb_agg(
    record_editor_private.pick(to_jsonb(c), array[
      'id', 'client_uuid', 'crew_member_id', 'name', 'crew_role', 'phone',
      'day_rate', 'days', 'overtime', 'accommodation', 'meals'
    ]) order by c.id
  ), '[]'::jsonb) into crew_rows
  from booking_crew_lines c
  where c.booking_id = b.id and c.voided_at is null;

  select record_editor_private.pick(to_jsonb(t), array[
    'id', 'vehicle', 'number_plate', 'driver_contact', 'delivery_charge', 'fuel_charge', 'special_instructions'
  ]) into transport_row
  from booking_transport t
  where t.booking_id = b.id;

  select coalesce(jsonb_agg(
    jsonb_build_object('id', id, 'percent', percent) order by id
  ), '[]'::jsonb) into discounts
  from booking_discounts
  where booking_id = b.id;

  result := jsonb_build_object(
    'id', b.id,
    'code', b.booking_no,
    'stage', b.stage,
    'parent_booking_id', b.parent_booking_id,
    'rental_day_start', b.rental_day_start,
    -- CFG-01 N-1: the booking's own VAT rate, so the change editor previews the rate the booking
    -- was priced at instead of a hard-coded 13%. Every caller admitted above is money-visible.
    'vat_rate', b.vat_rate,
    'values', record_editor_private.pick(to_jsonb(b), array[
      'client_id', 'contact_id', 'branch_id', 'project', 'project_name', 'shoot_location',
      'project_type', 'project_type_other', 'pickup_at', 'return_at',
      'delivery_type', 'pickup_location', 'return_location', 'deposit_required',
      'parent_booking_id', 'rental_day_start'
    ]),
    'lines', line_rows,
    'crew', crew_rows,
    'transport', transport_row,
    'discounts', discounts
  );

  return result || jsonb_build_object(
    'revision', md5((result || jsonb_build_object('updated_at', b.updated_at, 'version', b.version))::text)
  );
end;
$$;

revoke all on function public.read_booking_for_change(text) from public, anon;
grant execute on function public.read_booking_for_change(text) to authenticated;

commit;
