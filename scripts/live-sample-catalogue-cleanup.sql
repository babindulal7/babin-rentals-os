-- Live sample-catalogue clean-up (plan step 3.2, Babin's "Replace with Booqable", 13 Dec 2026)
--
-- One-off script, NOT a migration. Run by hand in the Supabase SQL editor.
-- Law 3 ("nothing is deleted") exception ruled by Babin: the sample catalogue
-- loaded on 29 Aug 2026 is replaced by the Booqable import (T9-01).
--
-- What it does, all in one transaction:
--   1. Deletes the sample products created before v_cutoff, their units,
--      their bundle items, and bundles left with no items.
--   2. Stops if anything else still points at those products or units
--      (a booking line, a reservation, a stock movement ...). Nothing is
--      removed in that case.
--   3. Switches the Pokhara branch and its warehouses off (is_active = false).
--      Nothing about the branch is deleted.
--
-- Kept: the Kathmandu HQ branch and its warehouse, inventory categories,
-- bank accounts, users, audit history.
--
-- Before a real run on live: a fresh backup, a dry run, and Babin's yes.
-- Dry run is the default (v_commit := false): it does everything, reports,
-- then rolls back.

do $cleanup$
declare
  v_cutoff        timestamptz := '2026-09-01 00:00:00+00';  -- products created before this are samples
  v_branch_off    text        := 'BR-PKR-01';
  v_commit        boolean     := false;
  e_products      int := 204;
  e_units         int := 28;
  e_bundles       int := 1;
  e_bundle_items  int := 7;
  n_products int; n_units int; n_bundles int; n_items int;
  n_branch int; n_wh int;
  l_products int; l_units int; l_bundles int; l_branches int; l_wh int;
  l_clients int; l_bookings int; l_invoices int; l_payments int; l_audit int;
  r record; n bigint; v_refs text := '';
begin
  begin
    create temp table _p on commit drop as
      select id from products where created_at < v_cutoff;
    create temp table _u on commit drop as
      select id from product_units where product_id in (select id from _p);
    create temp table _bi on commit drop as
      select id, bundle_id from bundle_items where product_id in (select id from _p);
    create temp table _b on commit drop as
      select b.id from bundles b
      where exists (select 1 from _bi where _bi.bundle_id = b.id)
        and not exists (select 1 from bundle_items i where i.bundle_id = b.id and i.id not in (select id from _bi));

    select count(*) into n_products from _p;
    select count(*) into n_units from _u;
    select count(*) into n_items from _bi;
    select count(*) into n_bundles from _b;

    if (n_products, n_units, n_bundles, n_items) <> (e_products, e_units, e_bundles, e_bundle_items) then
      raise exception 'cleanup_count_mismatch: products %/% units %/% bundles %/% bundle_items %/%',
        n_products, e_products, n_units, e_units, n_bundles, e_bundles, n_items, e_bundle_items;
    end if;

    -- Anything else pointing at these products, units or bundles stops the run,
    -- including links that would otherwise be blanked (ON DELETE SET NULL).
    for r in
      select cl.relname::text child, a.attname::text col, pc.relname::text parent
      from pg_constraint c
      join pg_class cl on cl.oid = c.conrelid
      join pg_namespace ns on ns.oid = cl.relnamespace and ns.nspname = 'public'
      join pg_class pc on pc.oid = c.confrelid
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      where c.contype = 'f' and array_length(c.conkey, 1) = 1
        and pc.relname in ('products', 'product_units', 'bundles')
        and not (cl.relname = 'product_units' and a.attname = 'product_id')
        and not (cl.relname = 'bundle_items')
    loop
      execute format('select count(*) from %I where %I in (select id from %I)', r.child, r.col,
        case r.parent when 'products' then '_p' when 'product_units' then '_u' else '_b' end) into n;
      if n > 0 then v_refs := v_refs || r.child || '.' || r.col || '=' || n || ' '; end if;
    end loop;
    if v_refs <> '' then
      raise exception 'cleanup_unexpected_reference: %', v_refs;
    end if;

    delete from bundle_items where id in (select id from _bi);
    delete from bundles where id in (select id from _b);
    delete from product_units where id in (select id from _u);
    delete from products where id in (select id from _p);

    update warehouses set is_active = false
      where branch_id in (select id from branches where branch_code = v_branch_off) and is_active;
    get diagnostics n_wh = row_count;
    update branches set is_active = false where branch_code = v_branch_off and is_active;
    get diagnostics n_branch = row_count;

    select count(*) into l_products from products;
    select count(*) into l_units from product_units;
    select count(*) into l_bundles from bundles;
    select count(*) into l_branches from branches where is_active;
    select count(*) into l_wh from warehouses where is_active;
    select count(*) into l_clients from clients;
    select count(*) into l_bookings from bookings;
    select count(*) into l_invoices from invoices;
    select count(*) into l_payments from payments;
    select count(*) into l_audit from audit_events;

    perform set_config('cleanup.report', format(
      'DONE: removed products %s, units %s, bundles %s, bundle items %s; branch %s off (%s), warehouses off %s. Left: products %s, units %s, bundles %s, active branches %s, active warehouses %s, clients %s, bookings %s, invoices %s, payments %s, audit events %s',
      n_products, n_units, n_bundles, n_items, v_branch_off, n_branch, n_wh,
      l_products, l_units, l_bundles, l_branches, l_wh, l_clients, l_bookings, l_invoices, l_payments, l_audit), false);

    if not v_commit then
      raise exception 'cleanup_dry_run';
    end if;
  exception when others then
    if sqlerrm <> 'cleanup_dry_run' then raise; end if;
    perform set_config('cleanup.report', format(
      'DRY RUN, nothing kept: would remove products %s, units %s, bundles %s, bundle items %s; branch %s off (%s), warehouses off %s. Would leave: products %s, units %s, bundles %s, active branches %s, active warehouses %s, clients %s, bookings %s, invoices %s, payments %s, audit events %s',
      n_products, n_units, n_bundles, n_items, v_branch_off, n_branch, n_wh,
      l_products, l_units, l_bundles, l_branches, l_wh, l_clients, l_bookings, l_invoices, l_payments, l_audit), false);
  end;
end $cleanup$;

select current_setting('cleanup.report', true) as report;
