-- =============================================================================
-- 0292_definer_views_read_only_and_row_scoped.sql — 13 Dec 2026
-- (Supabase advisor: 48 SECURITY DEFINER views; review in
--  docs/verification/DEFINER_VIEWS_REVIEW_2026-12-13.md)
--
-- ## Why
--
-- The `_v` views are DEFINER-rights on purpose: base-table SELECT is revoked
-- at table level and handed back per column (0062, 0077), and each view puts
-- back a row predicate (auth_is_staff(), auth_user_role(), auth_client_id())
-- and the Law 6 money masks (auth_can_view_money()). Converting them all to
-- security_invoker would break those reads, so this file does not.
--
-- The 13 Dec review of all 48 found three problems the design did not mean:
--
--   1. Writes through views came back. 0095 (6 Sep) revoked INSERT, UPDATE,
--      DELETE and TRUNCATE on every view in `public` from anon, authenticated
--      and PUBLIC, and noted that every LATER view is born writable by
--      authenticated (Supabase default privileges cannot single out views).
--      Views created or recreated after 0095 did not restate the revoke.
--      Simple single-table views are auto-updatable and run the write as the
--      view's owner (`postgres`, BYPASSRLS), with no CHECK OPTION.
--      Staging, 13 Dec, read from the catalogue: 9 auto-updatable views held
--      authenticated INSERT/UPDATE/DELETE (booking_requests_v,
--      client_collectors_v, client_id_documents_v, collateral_documents_v,
--      consumable_restock_movements_v, notification_preferences_v,
--      notifications_v, online_profiles_v, problem_reports_v). Live had those
--      plus clients_v, products_v and client_directory_v.
--      Proven on staging in a rolled-back transaction, signed in as a brand
--      new account (role Client): UPDATE booking_requests_v hit 1 row and
--      DELETE hit 2 (the base table allows 0); INSERT into notifications_v and
--      consumable_restock_movements_v succeeded (the base table's RLS refuses).
--
--   2. booking_requests_v (0256/0257) has no row predicate. Its base table
--      lets a client see only their own request (requester_auth_uid =
--      auth.uid()) and staff see Owner/Admin/Manager/Coordinator/Accounts.
--      Through the view any signed-in account read every online request:
--      name, email, phone, address, shoot location. Proven on staging: the
--      new account read 2 rows through the view and 0 from the table.
--
--   3. external_holds_v (0261) has no row predicate either. Its base table is
--      staff only. On live, anon also held SELECT on the view, so the anon key
--      alone could list Booqable holds (order number, product, asset, dates).
--
-- ## What this does
--
--   a. Every view in `public` loses INSERT, UPDATE, DELETE, TRUNCATE,
--      REFERENCES, TRIGGER (and MAINTAIN where the server has it) for anon,
--      authenticated and PUBLIC. SELECT is untouched. Nothing in src/ writes a
--      view (grep at 95abcaa: every `.from('<x>_v')` is a select).
--   b. Every view in `public` loses SELECT for anon, except the two public
--      catalogue views (scripts/allowed-anon-views.mjs). This is already true
--      on a fresh build (0148); it closes the live drift on external_holds_v.
--   c. booking_requests_v gets the row predicate it was missing: staff, or
--      the account that sent the request. That closes the leak to clients and
--      new sign-ups without changing what any staff role sees today. Which
--      staff should see the queue is left open: the base table allows
--      Owner/Admin/Manager/Coordinator/Accounts, while the Rentals screen and
--      check:lifecycle let Warehouse read the queue too. That is Babin's call
--      (review doc, item A-1); this file does not narrow staff.
--      The view stays definer-rights so its money masks and the Warehouse read
--      keep working; columns are unchanged, so CREATE OR REPLACE keeps grants.
--   d. external_holds_v becomes security_invoker, so the base table's RLS
--      (staff only) decides the rows. ALTER VIEW does not touch columns, so it
--      works on live too, where the view has start_at/end_at instead of
--      start_date_utc/end_date_utc. Authenticated already holds SELECT on
--      external_holds and column SELECT on products(id, name) and
--      product_units(id, asset_tag), which is all the view reads.
--
--   Tested on staging in rolled-back transactions, 13 Dec:
--      external_holds_v as invoker, with one test hold: Owner, Warehouse,
--        Coordinator, Technician, Driver, Accounts read 1 row with product
--        name and asset tag; Client 0; new account 0.
--      the whole of a and d: a new account's UPDATE on booking_requests_v and
--        DELETE on notifications_v refused; Owner, Warehouse and Driver still
--        read the 12 views the app screens use; anon still reads
--        public_catalogue_v and is refused external_holds_v.

-- ## Obligation for later migrations
--
--   * A migration that creates or recreates a view must revoke writes from
--     anon/authenticated/public. check:pglite now has a view-write gate.
--   * CREATE OR REPLACE VIEW on external_holds_v must restate
--     `with (security_invoker = true)`; on booking_requests_v it must keep the
--     row predicate. The post-conditions below and the view-write gate check
--     the first; the post-conditions check the second.
--
-- ## Effect on live
--
-- Not applied (N-5). Live's external_holds_v has start_at/end_at instead of
-- start_date_utc/end_date_utc; ALTER VIEW ... SET (security_invoker) does not
-- touch columns, so the same statements work on both.
-- =============================================================================

-- a. Views are read-only for the API roles.
do $$
declare v record;
begin
  for v in
    select c.oid::regclass as rel
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('v', 'm')
  loop
    execute format(
      'revoke insert, update, delete, truncate, references, trigger on %s from anon, authenticated, public',
      v.rel);
    begin
      execute format('revoke maintain on %s from anon, authenticated, public', v.rel);
    exception when syntax_error or feature_not_supported or invalid_parameter_value then
      null; -- server older than Postgres 17 has no MAINTAIN privilege
    end;
  end loop;
end $$;

-- b. anon reads only the two public catalogue views.
do $$
declare v record;
begin
  for v in
    select c.oid::regclass as rel
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('v', 'm')
      and c.relname not in ('public_catalogue_v', 'public_product_family_options_v')
  loop
    execute format('revoke select on %s from anon', v.rel);
  end loop;
end $$;

-- c. booking_requests_v: staff, or the account that sent the request.
create or replace view public.booking_requests_v as
select
  r.id,
  r.request_number,
  r.client_name,
  r.client_email,
  r.client_phone,
  r.project_name,
  r.shoot_location,
  r.start_date,
  r.end_date,
  r.fulfillment_type,
  r.delivery_zone_id,
  r.delivery_address,
  r.status,
  r.decline_reason,
  r.booking_id,
  r.requester_auth_uid,
  r.client_id,
  r.portal_user_id,
  case when auth_can_view_money() or r.requester_auth_uid = auth.uid() then r.total_paisa else null end as total_paisa,
  case when auth_can_view_money() or r.requester_auth_uid = auth.uid() then r.vat_paisa else null end as vat_paisa,
  case when auth_can_view_money() or r.requester_auth_uid = auth.uid() then r.advance_due_paisa else null end as advance_due_paisa,
  r.created_at,
  r.updated_at
from public.booking_requests r
where public.auth_is_staff()
   or r.requester_auth_uid = (select auth.uid());

revoke all on public.booking_requests_v from public, anon;
revoke insert, update, delete, truncate, references, trigger on public.booking_requests_v from authenticated;
grant select on public.booking_requests_v to authenticated;

-- d. external_holds_v: the base table's RLS decides the rows.
alter view public.external_holds_v set (security_invoker = true);

-- Post-conditions.
do $$
declare bad text;
begin
  select string_agg(c.relname || ':' || r.role || ':' || p.priv, ', ' order by c.relname)
    into bad
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  cross join (values ('anon'), ('authenticated')) r(role)
  cross join (values ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) p(priv)
  where n.nspname = 'public' and c.relkind in ('v', 'm')
    and has_table_privilege(r.role, c.oid, p.priv);
  if bad is not null then
    raise exception '0292: views still writable by an API role: %', bad;
  end if;

  select string_agg(c.relname, ', ' order by c.relname)
    into bad
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('v', 'm')
    and c.relname not in ('public_catalogue_v', 'public_product_family_options_v')
    and has_table_privilege('anon', c.oid, 'SELECT');
  if bad is not null then
    raise exception '0292: views still readable by anon: %', bad;
  end if;

  select string_agg(c.relname, ', ' order by c.relname)
    into bad
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname = 'external_holds_v'
    and not coalesce('security_invoker=true' = any (c.reloptions), false);
  if bad is not null then
    raise exception '0292: view is not security_invoker: %', bad;
  end if;

  if pg_get_viewdef('public.booking_requests_v'::regclass) !~ 'auth_is_staff\(\)' then
    raise exception '0292: booking_requests_v lost its row predicate';
  end if;

  if not has_table_privilege('authenticated', 'public.booking_requests_v', 'SELECT')
     or not has_table_privilege('authenticated', 'public.external_holds_v', 'SELECT') then
    raise exception '0292: signed-in staff lost SELECT on a view';
  end if;
end $$;
