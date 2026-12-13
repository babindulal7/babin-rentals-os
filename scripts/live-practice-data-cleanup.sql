-- live-practice-data-cleanup.sql
--
-- One-off removal of the practice records typed into live in Sep-Oct 2026
-- (see docs/verification/LIVE_TEST_DATA_CHECK_2026-12-13.md).
--
-- NOT a migration. Never copy it into supabase/migrations.
-- Law 3 ("nothing is deleted") is set aside for these rows only, by Babin's
-- ruling. The delete guards are switched off inside this one transaction and
-- switched back on before it ends.
--
-- Before running on live:
--   1. Take a fresh backup (scripts/backup-db.mjs or the Supabase dashboard).
--   2. Babin says yes to this run in his own words.
--   3. Run once with v_commit := false (dry run). It does everything, reports
--      every table and row count, then undoes it all.
--   4. Run again with v_commit := true only if the dry-run report matches.
--
-- What it starts from (the live values are the defaults below):
--   - client C-1 and every booking of that client;
--   - invoices and payments of those bookings or that client;
--   - product units whose serial has no digit, and their product when it has
--     no other unit.
-- From there it follows every foreign key that points at those rows (lines,
-- sessions, packing, handover, returns, movements, signatures, evidence,
-- messages, drafts and so on) and removes those rows too, children first.
-- Foreign keys marked ON DELETE SET NULL are left to Postgres.
--
-- Number counters (booking, client, invoice, payment) go down to the highest
-- number still in use, so the first real record starts at 1. A counter is
-- never raised.
--
-- If a starting count differs from what is expected, or a delete is blocked
-- by anything other than the known guards, it stops and changes nothing.

do $cleanup$
declare
  -- ---- settings -------------------------------------------------------
  v_client_code   text    := 'C-1';
  v_commit        boolean := false;   -- false = dry run, everything undone
  e_bookings      int := 7;
  e_clients       int := 1;
  e_invoices      int := 4;
  e_payments      int := 2;
  e_units         int := 2;
  e_products      int := 1;
  -- Triggers that only exist to refuse deletes (Law 3) or to recalculate a
  -- parent that is being removed anyway. Switched off for this transaction.
  -- Any trigger function named like reject_delete% or %prevent_delete% counts
  -- too; any other trigger that refuses a delete stops the script.
  v_guard_functions text[] := array[
    'guard_invoice_lines_parent_status',
    'recalculate_invoice_totals'
  ];
  -- ---------------------------------------------------------------------
  n_bookings int; n_clients int; n_invoices int; n_payments int;
  n_units int; n_products int;
  v_report text := '';
  v_n bigint;
  v_added bigint;
  v_round int := 0;
  v_fk record;
  v_tbl text;
  v_disabled text[] := '{}';
  v_trg record;
begin
  begin
    -- ---- starting rows -------------------------------------------------
    create temp table _del (tbl text not null, id uuid not null, primary key (tbl, id)) on commit drop;

    insert into _del select 'clients', id from public.clients where client_code = v_client_code;
    insert into _del select 'bookings', id from public.bookings
      where client_id in (select id from _del where tbl = 'clients');
    insert into _del select 'invoices', id from public.invoices
      where booking_id in (select id from _del where tbl = 'bookings')
         or client_id in (select id from _del where tbl = 'clients');
    insert into _del select 'payments', id from public.payments
      where booking_id in (select id from _del where tbl = 'bookings')
         or client_id in (select id from _del where tbl = 'clients')
         or invoice_id in (select id from _del where tbl = 'invoices');
    insert into _del select 'product_units', id from public.product_units where serial_no !~ '[0-9]';
    insert into _del select distinct 'products', u.product_id from public.product_units u
      where u.id in (select id from _del where tbl = 'product_units')
        and not exists (select 1 from public.product_units x
                        where x.product_id = u.product_id
                          and x.id not in (select id from _del where tbl = 'product_units'));

    select count(*) filter (where tbl = 'bookings'), count(*) filter (where tbl = 'clients'),
           count(*) filter (where tbl = 'invoices'), count(*) filter (where tbl = 'payments'),
           count(*) filter (where tbl = 'product_units'), count(*) filter (where tbl = 'products')
      into n_bookings, n_clients, n_invoices, n_payments, n_units, n_products
      from _del;

    if (n_bookings, n_clients, n_invoices, n_payments, n_units, n_products)
       is distinct from (e_bookings, e_clients, e_invoices, e_payments, e_units, e_products) then
      raise exception 'cleanup_count_mismatch: found bookings=% clients=% invoices=% payments=% units=% products=%, expected % % % % % %',
        n_bookings, n_clients, n_invoices, n_payments, n_units, n_products,
        e_bookings, e_clients, e_invoices, e_payments, e_units, e_products;
    end if;

    -- ---- follow every foreign key that points at rows being removed ----
    create temp table _fk on commit drop as
      select cl.relname::text as child, pa.relname::text as parent,
             ca.attname::text as col, c.confdeltype as del_type
      from pg_constraint c
      join pg_class cl on cl.oid = c.conrelid
      join pg_class pa on pa.oid = c.confrelid
      join pg_namespace ns on ns.oid = cl.relnamespace and ns.nspname = 'public'
      join pg_namespace nsp on nsp.oid = pa.relnamespace and nsp.nspname = 'public'
      join pg_attribute ca on ca.attrelid = c.conrelid and ca.attnum = c.conkey[1]
      where c.contype = 'f' and array_length(c.conkey, 1) = 1
        and c.confdeltype <> 'n';   -- 'n' = ON DELETE SET NULL, left to Postgres

    loop
      v_round := v_round + 1;
      v_added := 0;
      for v_fk in select * from _fk where parent in (select distinct tbl from _del) loop
        if not exists (select 1 from information_schema.columns
                       where table_schema = 'public' and table_name = v_fk.child
                         and column_name = 'id' and data_type = 'uuid') then
          -- a table without a uuid id: only allowed when nothing points at our rows
          execute format('select count(*) from public.%I where %I in (select id from _del where tbl = %L)',
                         v_fk.child, v_fk.col, v_fk.parent) into v_n;
          if v_n > 0 then
            raise exception 'cleanup_unhandled_table: %.% has % rows pointing at %', v_fk.child, v_fk.col, v_n, v_fk.parent;
          end if;
          continue;
        end if;
        execute format(
          'insert into _del select %L, x.id from public.%I x
             where x.%I in (select id from _del where tbl = %L)
           on conflict do nothing',
          v_fk.child, v_fk.child, v_fk.col, v_fk.parent);
        get diagnostics v_n = row_count;
        v_added := v_added + v_n;
      end loop;
      exit when v_added = 0;
      if v_round > 20 then
        raise exception 'cleanup_too_deep';
      end if;
    end loop;

    -- ---- switch the delete guards off (this transaction only) ----------
    for v_trg in
      select c.relname::text as tbl, t.tgname::text as trg
      from pg_trigger t
      join pg_class c on c.oid = t.tgrelid
      join pg_namespace ns on ns.oid = c.relnamespace and ns.nspname = 'public'
      join pg_proc p on p.oid = t.tgfoid
      where not t.tgisinternal and t.tgtype & 8 = 8   -- fires on DELETE
        and t.tgenabled <> 'D'
        and (p.proname = any(v_guard_functions)
             or p.proname like 'reject_delete%' or p.proname like '%prevent_delete%')
        and c.relname in (select distinct tbl from _del)
    loop
      execute format('alter table public.%I disable trigger %I', v_trg.tbl, v_trg.trg);
      v_disabled := v_disabled || array[v_trg.tbl || '.' || v_trg.trg];
    end loop;

    -- ---- delete, children first ----------------------------------------
    -- A table goes once no other table still waiting points at it.
    create temp table _left on commit drop as select distinct tbl from _del;
    loop
      exit when not exists (select 1 from _left);
      select l.tbl into v_tbl from _left l
      where not exists (select 1 from _fk f join _left o on o.tbl = f.child
                        where f.parent = l.tbl and f.child <> l.tbl)
      order by l.tbl limit 1;
      if v_tbl is null then
        raise exception 'cleanup_cycle: %', (select string_agg(tbl, ',') from _left);
      end if;
      execute format('delete from public.%I where id in (select id from _del where tbl = %L)', v_tbl, v_tbl);
      get diagnostics v_n = row_count;
      v_report := v_report || v_tbl || '=' || v_n || ' ';
      delete from _left where tbl = v_tbl;
      v_tbl := null;
    end loop;

    -- ---- switch the guards back on --------------------------------------
    for v_n in 1 .. coalesce(array_length(v_disabled, 1), 0) loop
      execute format('alter table public.%I enable trigger %I',
                     split_part(v_disabled[v_n], '.', 1), split_part(v_disabled[v_n], '.', 2));
    end loop;

    -- ---- counters: down to the highest number still in use --------------
    update public.number_sequences s set current_value = least(s.current_value, m.mx), updated_at = now()
    from (
      select 'booking' k, coalesce(max(substring(booking_no from '(\d+)$')::bigint), 0) mx from public.bookings
      union all select 'client', coalesce(max(substring(client_code from '(\d+)$')::bigint), 0) from public.clients
      union all select 'invoice', coalesce(max(substring(invoice_no from '(\d+)$')::bigint), 0) from public.invoices
      union all select 'payment', coalesce(max(substring(payment_no from '(\d+)$')::bigint), 0) from public.payments
    ) m
    where s.sequence_key = m.k;

    v_report := v_report || '| counters: ' || (
      select string_agg(sequence_key || '=' || current_value, ' ' order by sequence_key)
      from public.number_sequences where sequence_key in ('booking','client','invoice','payment'));

    -- ---- checks after ----------------------------------------------------
    select count(*) into v_n
    from pg_trigger t join pg_class c on c.oid = t.tgrelid
    where t.tgenabled = 'D'
      and c.relname || '.' || t.tgname = any(v_disabled);
    if v_n > 0 then
      raise exception 'cleanup_guard_left_off: % triggers', v_n;
    end if;
    v_report := v_report || ' | ' || coalesce(array_length(v_disabled, 1), 0) || ' guards switched off and back on';

    if not v_commit then
      raise exception 'cleanup_dry_run';
    end if;
  exception when raise_exception then
    if sqlerrm <> 'cleanup_dry_run' then
      raise;
    end if;
    -- dry run: everything in the block above is undone; v_report survives
    perform set_config('cleanup.report', 'DRY RUN, nothing kept: ' || v_report, false);
    return;
  end;
  perform set_config('cleanup.report', 'DONE: ' || v_report, false);
end
$cleanup$;

select current_setting('cleanup.report', true) as report;
