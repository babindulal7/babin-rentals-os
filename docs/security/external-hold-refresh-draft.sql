-- REVIEW ONLY: rehearse on disposable DB after 0261; do not apply hosted.
-- Source allocation key = stable provider planning allocation identity, not order number.
begin;
alter table public.external_holds add column source_allocation_key text;
alter table public.external_holds add constraint external_holds_source_allocation_unique unique(source_allocation_key);
alter view public.external_holds_v set (security_invoker = true);
revoke all on public.external_holds_v from public, anon, authenticated;
grant select on public.external_holds_v to authenticated;
-- Existing staff predicate must be tested against active/deactivated users and client JWTs.
drop policy if exists external_holds_staff_select on public.external_holds;
drop policy if exists external_holds_staff_write on public.external_holds;
create policy external_holds_staff_select on public.external_holds for select to authenticated
  using (public.auth_is_staff());
revoke all on public.external_holds from public, anon, authenticated;
grant select on public.external_holds to authenticated;
-- Retire the non-idempotent legacy writer; no caller may use it.
revoke execute on function public.sync_external_holds(jsonb) from public, anon, authenticated, service_role;

create table public.external_hold_refresh_receipt (
  singleton boolean primary key default true check(singleton),
  observed_at timestamptz not null,
  row_count integer not null check(row_count >= 0)
);
alter table public.external_hold_refresh_receipt enable row level security;
revoke all on public.external_hold_refresh_receipt from public, anon, authenticated, service_role;
grant select on public.external_hold_refresh_receipt to authenticated;
grant select, insert, update on public.external_hold_refresh_receipt to service_role;
create policy external_hold_receipt_staff on public.external_hold_refresh_receipt for select to authenticated using(public.auth_is_staff());
grant select, insert, update on public.external_holds to service_role;

create function public.publish_external_hold_snapshot(p_rows jsonb, p_observed_at timestamptz, p_expected_count integer)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  r jsonb;
  v_key text;
  v_product uuid;
  v_asset uuid;
  v_start timestamptz;
  v_end timestamptz;
  v_qty integer;
  v_status text;
  v_previous timestamptz;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or p_expected_count is null or
     jsonb_array_length(p_rows) <> p_expected_count or p_expected_count < 0 or
     p_observed_at is null or p_observed_at > clock_timestamp() or
     p_observed_at < clock_timestamp() - interval '24 hours' then
    raise exception 'Incomplete or stale hold snapshot' using errcode='22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(713548291);
  select observed_at into v_previous from public.external_hold_refresh_receipt where singleton;
  if v_previous is not null and p_observed_at <= v_previous then
    raise exception 'Nonmonotonic hold snapshot' using errcode='22023';
  end if;
  if exists(select 1 from public.external_holds where status='active' and source_allocation_key is null) then
    raise exception 'Unmapped legacy active holds; reconcile first' using errcode='22023';
  end if;
  if exists(select 1 from jsonb_array_elements(p_rows) x group by trim(x->>'source_allocation_key') having count(*)>1) then
    raise exception 'Duplicate source allocation' using errcode='22023';
  end if;
  for r in select * from jsonb_array_elements(p_rows) order by value->>'source_allocation_key' loop
    v_key := nullif(trim(r->>'source_allocation_key'),'');
    v_product := (r->>'product_id')::uuid;
    v_asset := (r->>'asset_id')::uuid;
    v_start := (r->>'start_date')::timestamptz;
    v_end := (r->>'end_date')::timestamptz;
    v_qty := (r->>'qty')::integer;
    v_status := r->>'status';
    if v_key is null or v_key is distinct from (r->>'source_allocation_key') or length(v_key)>250 or v_product is null or
       nullif(trim(r->>'booqable_order_id'),'') is null or nullif(trim(r->>'booqable_order_number'),'') is null or
       v_start is null or v_end is null or not isfinite(v_start) or not isfinite(v_end) or v_start>=v_end or
       v_qty is null or v_qty<1 or v_status is null or v_status not in ('active','completed','cancelled') or
       (v_asset is not null and (v_qty<>1 or not exists(select 1 from public.product_units where id=v_asset and product_id=v_product))) then
      raise exception 'Invalid mapped hold' using errcode='22023';
    end if;
    -- Preserve existing cross-reservation triggers. A failed write aborts the full snapshot.
    insert into public.external_holds(source_allocation_key,booqable_order_id,booqable_order_number,product_id,asset_id,qty,period,status)
      values(v_key,r->>'booqable_order_id',r->>'booqable_order_number',v_product,v_asset,v_qty,tstzrange(v_start,v_end,'[)'),v_status)
      on conflict(source_allocation_key) do update set booqable_order_id=excluded.booqable_order_id,
        booqable_order_number=excluded.booqable_order_number,product_id=excluded.product_id,
        asset_id=excluded.asset_id,qty=excluded.qty,period=excluded.period,status=excluded.status,updated_at=clock_timestamp();
  end loop;
  -- Never cancel a hold merely because a provider row is absent.
  insert into public.external_hold_refresh_receipt(singleton,observed_at,row_count)
    values(true,p_observed_at,p_expected_count)
    on conflict(singleton) do update set observed_at=excluded.observed_at,row_count=excluded.row_count;
  return p_expected_count;
end;
$$;
revoke all on function public.publish_external_hold_snapshot(jsonb,timestamptz,integer) from public, anon, authenticated, service_role;
grant execute on function public.publish_external_hold_snapshot(jsonb,timestamptz,integer) to service_role;

-- One statement returns matching rows and receipt from the same MVCC snapshot.
create function public.read_external_calendar_holds(p_from timestamptz,p_to timestamptz)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'observed_at', (select observed_at from public.external_hold_refresh_receipt where singleton),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
      'id', h.id, 'order_number', h.booqable_order_number, 'product_name', h.product_name,
      'asset_id', h.asset_id, 'asset_tag', h.asset_tag, 'qty', h.qty,
      'start_at', h.start_date_utc, 'end_at', h.end_date_utc
    ) order by h.start_date_utc,h.id)
    from public.external_holds_v h
    where h.status='active' and h.start_date_utc<p_to and h.end_date_utc>p_from), '[]'::jsonb)
  )
  where public.auth_is_staff() and p_from<p_to and p_to-p_from<=interval '100 days';
$$;
revoke all on function public.read_external_calendar_holds(timestamptz,timestamptz) from public, anon, authenticated;
grant execute on function public.read_external_calendar_holds(timestamptz,timestamptz) to authenticated;

commit;
-- Promotion gates: effective RLS/grants, legacy identity reconciliation, real provider
-- pagination and mapping, same-product locking/capacity in BOTH directions, concurrency
-- and swap-order tests, transactional rollback, zero financial fields, staff/Client JWTs.
-- 24h freshness is a proposed maximum for daily refresh, not an owner-approved SLA.
