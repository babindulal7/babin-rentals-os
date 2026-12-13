-- T9-01 OS snapshot for the Booqable migration preview (Settings > System > Booqable migration).
--
-- Read-only. Run it in the Supabase SQL editor of STAGING, copy the single cell it returns, save it
-- as os-snapshot.json and load that file in the preview. The preview refuses a snapshot older than
-- 24 hours, so take it shortly before the comparison.
--
-- Every field is a string ('' for null), as `targetSnapshot()` in src/lib/booqableMigration.ts
-- requires. Times are UTC ISO 8601 with a Z. All rows are included, archived ones too, so the
-- preview can see duplicates. The file holds client names: keep it inside the company.
--
-- To use it on another database, change 'staging' below to 'disposable' or 'production'.
with
fmt as (select 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'::text as f)
select json_build_object(
  'asOf', to_char(now() at time zone 'UTC', (select f from fmt)),
  'environment', 'staging',
  'products', coalesce((
    select json_agg(json_build_object(
      'id', p.id::text,
      'name', coalesce(p.name, ''),
      'asset_code', coalesce(p.asset_code, ''),
      'daily_rate', coalesce(p.daily_rate::text, ''),
      'tracking_mode', coalesce(p.tracking_mode::text, '')
    ) order by p.id) from public.products p), '[]'::json),
  'bundles', coalesce((
    select json_agg(json_build_object(
      'id', b.id::text,
      'name', coalesce(b.name, ''),
      'bundle_code', coalesce(b.bundle_code, '')
    ) order by b.id) from public.bundles b), '[]'::json),
  'clients', coalesce((
    select json_agg(json_build_object(
      'id', c.id::text,
      'name', coalesce(c.name, '')
    ) order by c.id) from public.clients c), '[]'::json),
  'units', coalesce((
    select json_agg(json_build_object(
      'id', u.id::text,
      'product_id', coalesce(u.product_id::text, ''),
      'serial_no', coalesce(u.serial_no, ''),
      'asset_tag', coalesce(u.asset_tag, ''),
      'barcode', coalesce(u.barcode, '')
    ) order by u.id) from public.product_units u), '[]'::json),
  'bookings', coalesce((
    select json_agg(json_build_object(
      'id', k.id::text,
      'booking_no', coalesce(k.booking_no::text, '')
    ) order by k.id) from public.bookings k), '[]'::json),
  'refs', coalesce((
    select json_agg(json_build_object(
      'provider', coalesce(r.provider, ''),
      'entity', coalesce(r.entity, ''),
      'external_id', coalesce(r.external_id, ''),
      'local_id', coalesce(r.local_id::text, '')
    ) order by r.entity, r.external_id) from public.external_refs r where r.provider = 'booqable'), '[]'::json),
  'holds', coalesce((
    select json_agg(json_build_object(
      'id', h.id::text,
      'booqable_order_id', coalesce(h.booqable_order_id, ''),
      'product_id', coalesce(h.product_id::text, ''),
      'asset_id', coalesce(h.asset_id::text, ''),
      'qty', coalesce(h.qty::text, ''),
      'start', coalesce(to_char(lower(h.period) at time zone 'UTC', (select f from fmt)), ''),
      'end', coalesce(to_char(upper(h.period) at time zone 'UTC', (select f from fmt)), ''),
      'status', coalesce(h.status, '')
    ) order by h.id) from public.external_holds h), '[]'::json)
)::text as os_snapshot;
