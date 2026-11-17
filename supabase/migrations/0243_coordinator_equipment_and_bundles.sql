-- =============================================================================
-- 0243 — Coordinator creates equipment and edits bundles (R-9.13).
--
-- RULING 2026-11-09 (owner: Babin): Coordinator may create equipment and create
-- and edit bundles. Written and tested locally only. NOT APPLIED to the live
-- project (N-5).
--
-- Coordinator is already in the money-visible set (auth_can_view_money), so
-- this does not touch Law 6 / N-1. Coordinator still cannot see purchase cost,
-- book value or ROI (asset-finance), and products_update is unchanged.
--
-- Policies widened, each from its latest definition:
--   products_insert            0027  (+ Coordinator)
--   product_units_insert       0018  (+ Coordinator)
--   bundles_manage             0035  (+ Coordinator)
--   bundle_items_all           0033  (+ Coordinator)
-- =============================================================================

drop policy if exists products_insert on products;
create policy products_insert on products
  for insert
  with check (auth_user_role() in ('Owner', 'Admin', 'Manager', 'Warehouse', 'Coordinator'));

drop policy if exists product_units_insert on product_units;
create policy product_units_insert on product_units
  for insert
  with check (auth_user_role() in ('Owner', 'Admin', 'Manager', 'Warehouse', 'Coordinator'));

drop policy if exists bundles_manage on bundles;
create policy bundles_manage on bundles
  for all
  using (auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator'))
  with check (auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator'));

drop policy if exists bundle_items_all on bundle_items;
create policy bundle_items_all on bundle_items
  for all
  using (auth_user_role() in ('Owner', 'Admin', 'Manager', 'Warehouse', 'Coordinator'))
  with check (auth_user_role() in ('Owner', 'Admin', 'Manager', 'Warehouse', 'Coordinator'));

-- -----------------------------------------------------------------------------
-- Post-conditions: each policy exists, is permissive, and admits Coordinator.
-- -----------------------------------------------------------------------------
create or replace function pg_temp.r913_admits_coordinator(p_table text, p_policy text)
returns boolean
language sql
stable
as $$
  select coalesce(
    (select coalesce(pg_get_expr(p.polwithcheck, p.polrelid), pg_get_expr(p.polqual, p.polrelid)) like '%Coordinator%'
       from pg_policy p
       join pg_class c on c.oid = p.polrelid
      where c.relname = p_table
        and p.polname = p_policy
        and p.polpermissive = true),
    false)
$$;

do $$
begin
  if not pg_temp.r913_admits_coordinator('products', 'products_insert') then
    raise exception '0243 post-condition failed: products_insert does not admit Coordinator';
  end if;
  if not pg_temp.r913_admits_coordinator('product_units', 'product_units_insert') then
    raise exception '0243 post-condition failed: product_units_insert does not admit Coordinator';
  end if;
  if not pg_temp.r913_admits_coordinator('bundles', 'bundles_manage') then
    raise exception '0243 post-condition failed: bundles_manage does not admit Coordinator';
  end if;
  if not pg_temp.r913_admits_coordinator('bundle_items', 'bundle_items_all') then
    raise exception '0243 post-condition failed: bundle_items_all does not admit Coordinator';
  end if;
end
$$;
