-- 0343_public_availability_counts_booqable_holds.sql
-- RULING 2026-12-22 (T9-02, already ruled; built in this round): "Holds block availability
-- exactly like a reservation" (docs/plans/T9_CUTOVER.md:53). The staff readers now read
-- external_holds (src/lib/queries/availability.ts); this does the same for the public
-- calendar, so a client cannot request gear that is out on an open Booqable order.
--
-- Before: public_availability summed inventory_reservations only.
-- After:  it adds active external_holds for the same product and day window. The function is
--         SECURITY DEFINER (0255) and returns only per-day availability, never the hold rows,
--         so anon learns nothing about Booqable orders.
--
-- Ledger: docs/plans/MIGRATION_LEDGER.md row 0343.
-- N-5: written, not applied. Babin applies after the backup step.
-- REVERT: re-run the 0255 definition of public.public_availability(uuid[], date, date).

begin;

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
  -- Only published catalogue IDs can be queried anonymously. Reuse the
  -- catalogue view's visibility/rate/active rules to prevent drift. A private
  -- component can still contribute to a *published bundle*'s availability
  -- without becoming independently queryable by UUID.
  publicly_queryable as (
    select qi.pid, catalogue.kind
    from queried_items qi
    join public.public_catalogue_v catalogue on catalogue.id = qi.pid
  ),
  -- Map the *visible request IDs* to products or published bundle components.
  product_expansion as (
    -- Visible standalone products; bundle-only and unpublished IDs are omitted.
    select
      qi.pid as requested_id,
      p.id as underlying_product_id,
      1 as required_qty,
      false as is_bundle
    from publicly_queryable qi
    join public.products p on p.id = qi.pid
    where qi.kind = 'product'
    union all
    -- Published bundles: include private/bundle-only components for capacity.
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
  -- Compute capacity of each underlying product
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
  -- Check availability for each (requested_id, underlying_product_id, day)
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
      -- RULING 2026-12-22 (T9-02, built): open Booqable rentals hold stock for the public
      -- calendar too, counted with the same day window. status = 'active' is the trigger's
      -- own liveness test (0291, 0310); superseded rows are cancelled by the sync (0311, 0341).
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
      ) as reserved_qty
    from product_expansion pe
    cross join dates d
    join product_capacity pc on pc.product_id = pe.underlying_product_id
  )
  select
    cds.requested_id as product_id,
    cds.day,
    -- Available if capacity minus reservations is at least required_qty
    bool_and((cds.capacity - cds.reserved_qty) >= cds.required_qty) as available
  from component_day_status cds
  group by cds.requested_id, cds.day
  order by cds.requested_id, cds.day;
end;
$$;

revoke all on function public.public_availability(uuid[], date, date) from public;
grant execute on function public.public_availability(uuid[], date, date) to anon, authenticated;

commit;
