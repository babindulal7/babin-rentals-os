-- 0363_additional_bill_after_issue.sql - 23 Dec 2026
-- RULING 2026-12-23 (R-1223.3, O-110): what is added to a rental after its bill is issued goes on a separate additional bill.
--
-- WRITTEN, NOT APPLIED (N-5). Tested locally: check:pglite, check:lifecycle, scripts/test-additional-bill.mjs.
-- Revert: supabase/rollbacks/0363_revert.sql.
--
-- Why (VAT-2, reproduced). A bill is numbered the moment it is paid in full. After that, Extend, a consumable and a
-- sub-rental still changed the rental but no bill, and the rental closed with the extra never charged.
--
-- What. One trigger on booking_lines, so every path that adds gear or days is covered:
--   * a Draft first bill: nothing changes, the Draft is rebuilt as before;
--   * an issued first bill: the increase goes on one Draft marked additional_to that bill, with the rental's VAT rate and
--     discount. Once that one is issued or paid, the next increase starts another.
-- The issued bill is never edited (Law 4), and is not voided while an additional bill to it is live. The close gate already refuses while any live bill is unpaid.
--
-- Not changed: Edit booking still refuses once a bill is issued; a waiting charge is still refused when the newest bill is
-- issued (RULING 2026-11-19 row 11); a reduction needs Void + Credit Note. Flat items are not charged again for extra days
-- on an additional bill.

begin;

alter table public.invoices add column if not exists additional_to uuid references public.invoices(id);
comment on column public.invoices.additional_to is
  'Set when this bill charges only what was added after the named bill was issued (0363, O-110).';
create index if not exists invoices_additional_to_idx on public.invoices(additional_to) where additional_to is not null;

create or replace function public.guard_invoice_additional_to()
 returns trigger language plpgsql set search_path to 'public', 'pg_temp'
as $$
begin
  if public.is_direct_browser_write()
     and NEW.additional_to is distinct from (case when TG_OP = 'UPDATE' then OLD.additional_to end) then
    raise exception 'GATE:gate.invoice.additional_direct|An additional bill is made by the system when gear or days are added. Nothing was saved.'
      using errcode = '42501';
  end if;
  return NEW;
end $$;
revoke execute on function public.guard_invoice_additional_to() from public, anon, authenticated;
create trigger a01_invoice_additional_to before insert or update on public.invoices
  for each row execute function public.guard_invoice_additional_to();

create or replace function public.bill_line_added_after_issue()
 returns trigger language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
declare
  v_first   invoices%rowtype;
  v_booking bookings%rowtype;
  v_bill    uuid;
  v_before  numeric(14,2) := 0;
  v_after   numeric(14,2);
  v_days    integer := greatest(1, coalesce(NEW.days, 1));
  v_name    text;
  -- Read from the item, not from price_breakdown: extending a rental clears that.
  v_one_off boolean := coalesce(NEW.service_basis::text = 'Flat', false)
                       or exists (select 1 from products where id = NEW.product_id and tracking_mode = 'Consumable');
begin
  if NEW.voided_at is not null then return null; end if;
  v_after := coalesce(NEW.line_total, greatest(0, greatest(1, NEW.qty) * v_days * NEW.rate - coalesce(NEW.discount_amount, 0)));
  if TG_OP = 'UPDATE' then
    v_before := coalesce(OLD.line_total, greatest(0, greatest(1, OLD.qty) * greatest(1, coalesce(OLD.days, 1)) * OLD.rate - coalesce(OLD.discount_amount, 0)));
    if v_one_off and NEW.qty is not distinct from OLD.qty and NEW.rate is not distinct from OLD.rate then return null; end if;
  end if;
  if v_after <= v_before then return null; end if;
  if not exists (select 1 from invoices where booking_id = NEW.booking_id and invoice_no is not null and status <> 'Void') then return null; end if;

  select * into v_booking from bookings where id = NEW.booking_id for update;
  if exists (select 1 from invoices where booking_id = NEW.booking_id and status = 'Draft' and additional_to is null) then return null; end if;
  select * into v_first from invoices
   where booking_id = NEW.booking_id and invoice_no is not null and status <> 'Void' and voided_at is null
   order by (additional_to is not null), created_at, id limit 1;
  if not found then return null; end if;

  select id into v_bill from invoices
   where booking_id = NEW.booking_id and status = 'Draft' and additional_to is not null order by created_at limit 1;
  if v_bill is null then
    insert into invoices (client_uuid, booking_id, client_id, branch_id, status, due_date, currency, discount_percent, vat_rate,
                          notes, additional_to, created_by, updated_by)
    select gen_random_uuid(), v_booking.id, v_booking.client_id, v_booking.branch_id, 'Draft',
           current_date + case c.payment_terms::text when '7 days' then 7 when '15 days' then 15 when '30 days' then 30 else 0 end,
           v_first.currency, (select coalesce(sum(percent), 0) from booking_discounts where booking_id = v_booking.id),
           coalesce(v_booking.vat_rate, v_first.vat_rate), 'Additional bill: added after ' || v_first.invoice_no || ' was issued',
           v_first.id, coalesce(auth_user_id(), NEW.created_by), coalesce(auth_user_id(), NEW.created_by)
      from clients c where c.id = v_booking.client_id
    returning id into v_bill;
  end if;

  -- These two write their own bill line, on the Draft that now exists.
  if TG_OP = 'INSERT' and (coalesce(NEW.price_breakdown ->> 'is_consumable', '') = 'true'
                           or NEW.price_breakdown ->> 'kind' = 'waiting_charge') then
    return null;
  end if;

  v_name := coalesce(nullif(btrim(NEW.description), ''), (select name from products where id = NEW.product_id), NEW.line_type::text);
  if TG_OP = 'UPDATE' and NEW.days > OLD.days and NEW.qty is not distinct from OLD.qty then
    v_days := NEW.days - OLD.days;
    v_name := v_name || ' (' || v_days || case when v_days = 1 then ' extra day)' else ' extra days)' end;
  end if;
  insert into invoice_lines (client_uuid, invoice_id, line_kind, description, quantity, days, unit_rate, line_total, discount_percent, sort_order, price_breakdown)
  values (gen_random_uuid(), v_bill,
          (case NEW.line_type when 'Service' then 'Services' when 'Sub-rental' then 'Sub-Rental' else 'Equipment Rental' end)::line_kind,
          v_name, greatest(1, NEW.qty), v_days, NEW.rate, v_after - v_before, 0, coalesce(NEW.sort_order, 0),
          jsonb_build_object('added_from_line', NEW.id));
  return null;
end $$;
revoke execute on function public.bill_line_added_after_issue() from public, anon, authenticated;
create trigger trg_bill_line_added_after_issue after insert or update of qty, days, rate, line_total, discount_amount on public.booking_lines
  for each row execute function public.bill_line_added_after_issue();


-- Lowering a billed item by hand and raising it again would charge it twice. The app changes items only through its functions.
create or replace function public.rental_has_issued_bill(p_booking_id uuid)
 returns boolean language sql stable security definer set search_path to 'public', 'pg_temp'
-- Staff only: a client learns nothing here, and cannot change a rental's items anyway.
as $$ select coalesce(auth_is_staff(), false) and exists (select 1 from invoices where booking_id = p_booking_id and invoice_no is not null and status <> 'Void') $$;
revoke execute on function public.rental_has_issued_bill(uuid) from public, anon;
grant execute on function public.rental_has_issued_bill(uuid) to authenticated;

create or replace function public.guard_billed_line_lowered()
 returns trigger language plpgsql set search_path to 'public', 'pg_temp'
as $$
begin
  if public.is_direct_browser_write()
     and (NEW.qty < OLD.qty or NEW.days < OLD.days or NEW.rate < OLD.rate or NEW.line_total < OLD.line_total
          or NEW.discount_amount > OLD.discount_amount or (NEW.voided_at is not null and OLD.voided_at is null))
     and public.rental_has_issued_bill(OLD.booking_id) then
    raise exception 'GATE:gate.invoice.line_lowered|This item is already on an issued bill. Void that bill first. Nothing was saved.' using errcode = '42501';
  end if;
  return NEW;
end $$;
revoke execute on function public.guard_billed_line_lowered() from public, anon, authenticated;
-- Last, so the older and more exact refusals answer first.
create trigger zz_billed_line_lowered before update on public.booking_lines
  for each row execute function public.guard_billed_line_lowered();

-- The member plan's percent of an additional bill: the plan's share of the items on THIS bill, with the same rounding and
-- stacking cap as booking_discount_percent_of (0316).
create or replace function public.additional_bill_discount_percent(p_invoice_id uuid)
 returns numeric language sql stable set search_path to 'public', 'pg_temp'
as $$
  with bill as (select id, booking_id, subtotal from invoices where id = p_invoice_id),
  gear as (
    select coalesce(sum(il.line_total) filter (where bl.line_type = 'Bundle'), 0) as bundles,
           -- A line with no source is a consumable, which the rental counts as an item.
           coalesce(sum(il.line_total) filter (where (bl.id is null and il.line_kind = 'Equipment Rental')
             or (bl.line_type in ('Equipment', 'Accessory') and not coalesce(bl.is_included, false) and bl.parent_line_id is null)), 0) as items
      from invoice_lines il left join booking_lines bl on bl.id = (il.price_breakdown ->> 'added_from_line')::uuid
     where il.invoice_id = p_invoice_id),
  d as (
    select coalesce(sum(x.percent) filter (where x.member_item_percent is null and x.member_bundle_percent is null), 0) as plain,
           coalesce(sum(round((coalesce(x.member_item_percent, 0) * g.items + coalesce(x.member_bundle_percent, 0) * g.bundles)
                              / nullif(b.subtotal, 0), 2)), 0) as scoped,
           case when count(*) filter (where x.percent > 0 or coalesce(x.member_item_percent, 0) > 0 or coalesce(x.member_bundle_percent, 0) > 0) > 1
                then 25 else 100 end as cap
      from bill b cross join gear g join booking_discounts x on x.booking_id = b.booking_id)
  select plain + greatest(0, least(scoped, cap - plain)) from d
$$;
revoke execute on function public.additional_bill_discount_percent(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sync_invoice_member_discount()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_ids uuid[];
  r     record;
  v_pct numeric;
begin
  if tg_op = 'INSERT' then
    select array_agg(distinct n.invoice_id) into v_ids from new_lines n;
  elsif tg_op = 'DELETE' then
    select array_agg(distinct o.invoice_id) into v_ids from old_lines o;
  else
    select array_agg(distinct x.invoice_id) into v_ids
      from (select n.invoice_id from new_lines n union select o.invoice_id from old_lines o) x;
  end if;

  if v_ids is null then
    return null;
  end if;

  for r in
    select i.id, i.booking_id, i.subtotal, i.discount_percent, i.additional_to
      from invoices i
     where i.id = any(v_ids)
       and i.status = 'Draft'
       and i.invoice_no is null
       and i.voided_at is null
       and i.booking_id is not null
       and exists (
         select 1 from booking_discounts d
          where d.booking_id = i.booking_id
            and (d.member_item_percent is not null or d.member_bundle_percent is not null)
       )
  loop
    -- 0363: an additional bill is discounted on its own gear, not on the whole rental's.
    v_pct := case when r.additional_to is null then public.booking_discount_percent_of(r.booking_id, r.subtotal)
                  else public.additional_bill_discount_percent(r.id) end;
    if v_pct is distinct from r.discount_percent then
      -- trg_invoices_recompute_on_header_change recomputes the figures.
      update invoices set discount_percent = v_pct where id = r.id;
    end if;
  end loop;

  return null;
end;
$function$;

-- The first bill carries the rental's main charge. Voided under a live additional bill, that charge would be lost: the close gate
-- would find a paid bill and let the rental close.
create or replace function public.guard_first_bill_void()
 returns trigger language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
begin
  if NEW.status = 'Void' and OLD.status <> 'Void' then
    perform 1 from bookings where id = NEW.booking_id for no key update;
    if exists (select 1 from invoices where additional_to = NEW.id and status <> 'Void' and voided_at is null)
       and not exists (select 1 from bookings where id = NEW.booking_id and cancelled_at is not null) then
      raise exception 'GATE:gate.invoice.void_additional_first|This rental has an additional bill. Void that one first, then this one. Nothing was saved.'
        using errcode = '23514';
    end if;
  end if;
  return NEW;
end $$;
revoke execute on function public.guard_first_bill_void() from public, anon, authenticated;
create trigger a02_first_bill_void before update of status on public.invoices
  for each row execute function public.guard_first_bill_void();

CREATE OR REPLACE FUNCTION public.resync_draft_invoice(p_booking_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_booking       bookings%rowtype;
  v_invoice_id    uuid;
  v_invoice       invoices%rowtype;
  v_line_count    integer := 0;
  v_written       integer;
  v_discount_pct  numeric := 0;
  v_vat_rate      numeric(5,4);
begin
  -- 1. Read booking
  select * into v_booking from bookings where id = p_booking_id;
  if not found then
    raise exception 'resync_draft_invoice: booking % does not exist.', p_booking_id;
  end if;

  if v_booking.cancelled_at is not null then
    raise exception 'resync_draft_invoice: booking % is cancelled; cannot resync a Draft.', v_booking.booking_no;
  end if;

  -- 2. Find the Draft invoice for this booking
  select id into v_invoice_id
    from invoices
   where booking_id = p_booking_id
     and status = 'Draft'
     and additional_to is null;
  if not found then
    -- 0363: an additional bill holds only what was added after the first bill was issued; it is never rebuilt from the whole rental.
    if exists (select 1 from invoices where booking_id = p_booking_id and status = 'Draft' and additional_to is not null) then
      return jsonb_build_object('skipped', 'additional_bill');
    end if;
    raise exception 'resync_draft_invoice: no Draft invoice for booking %.', v_booking.booking_no;
  end if;

  select * into v_invoice from invoices where id = v_invoice_id;
  if v_invoice.status <> 'Draft' or v_invoice.invoice_no is not null then
    raise exception 'resync_draft_invoice: invoice % is not a Draft (status %, invoice_no %).', v_invoice_id, v_invoice.status, v_invoice.invoice_no;
  end if;

  -- 3. Synchronize invoice header (discount & VAT) from booking
  select coalesce(sum(percent), 0) into v_discount_pct
    from public.booking_discounts where booking_id = p_booking_id;
  v_vat_rate := coalesce(v_booking.vat_rate, 0.1300);

  update invoices
     set discount_percent = v_discount_pct,
         vat_rate         = v_vat_rate,
         updated_at       = now()
   where id = v_invoice_id;

  -- 4. Delete existing automatically generated lines for this invoice.
  --    Any charges referencing these draft lines are cleanly unlinked by ON DELETE SET NULL.
  update public.charges
     set invoice_line_id = null
   where invoice_line_id in (select id from public.invoice_lines where invoice_id = v_invoice_id);

  delete from invoice_lines
   where invoice_id = v_invoice_id;

  -- 5. Equipment / Bundle / Accessory / Service / Sub-rental lines
  insert into invoice_lines (
    client_uuid, invoice_id, line_kind, description,
    quantity, days, unit_rate, line_total, discount_percent, sort_order,
    price_breakdown
  )
  select
    gen_random_uuid(),
    v_invoice_id,
    (case bl.line_type
       when 'Equipment'   then 'Equipment Rental'
       when 'Bundle'      then 'Equipment Rental'
       when 'Accessory'   then 'Equipment Rental'
       when 'Manual item' then 'Equipment Rental'
       when 'Service'     then 'Services'
       when 'Sub-rental'  then 'Sub-Rental'
     end)::line_kind,
    coalesce(nullif(btrim(bl.description), ''), bl.line_type::text),
    greatest(1, bl.qty),
    greatest(1, bl.days),
    bl.rate,
    coalesce(bl.line_total, greatest(0, greatest(1, bl.qty) * greatest(1, bl.days) * bl.rate - coalesce(bl.discount_amount, 0))),
    0,
    coalesce(bl.sort_order, 0),
    bl.price_breakdown
  from booking_lines bl
  where bl.booking_id = p_booking_id
    and bl.voided_at is null;
  get diagnostics v_written = row_count;
  v_line_count := v_line_count + v_written;

  -- 6. Crew lines
  insert into invoice_lines (
    client_uuid, invoice_id, line_kind, description,
    quantity, days, unit_rate, line_total, discount_percent, sort_order
  )
  select
    gen_random_uuid(),
    v_invoice_id,
    'Crew Charges'::line_kind,
    coalesce(
      nullif(btrim(concat_ws(' - ', nullif(btrim(cl.name), ''), cl.crew_role::text)), ''),
      'Crew'
    ),
    1,
    greatest(1, cl.days),
    cl.day_rate
      + (coalesce(cl.overtime, 0) + coalesce(cl.accommodation, 0) + coalesce(cl.meals, 0))
        / greatest(1, cl.days),
    cl.day_rate * greatest(1, cl.days)
      + coalesce(cl.overtime, 0) + coalesce(cl.accommodation, 0) + coalesce(cl.meals, 0),
    0,
    1000 + (row_number() over (order by cl.created_at, cl.id))::integer - 1
  from booking_crew_lines cl
  where cl.booking_id = p_booking_id
    and cl.voided_at is null;
  get diagnostics v_written = row_count;
  v_line_count := v_line_count + v_written;

  -- 7. Transport lines
  insert into invoice_lines (
    client_uuid, invoice_id, line_kind, description,
    quantity, days, unit_rate, line_total, discount_percent, sort_order
  )
  select
    gen_random_uuid(),
    v_invoice_id,
    'Transport'::line_kind,
    case
      when nullif(btrim(coalesce(bt.vehicle, '')), '') is not null
        then 'Transport - ' || btrim(bt.vehicle)
      else 'Transport'
    end,
    1,
    1,
    coalesce(bt.delivery_charge, 0) + coalesce(bt.fuel_charge, 0),
    coalesce(bt.delivery_charge, 0) + coalesce(bt.fuel_charge, 0),
    0,
    2000 + (row_number() over (order by bt.created_at, bt.id))::integer - 1
  from booking_transport bt
  where bt.booking_id = p_booking_id
    and coalesce(bt.delivery_charge, 0) + coalesce(bt.fuel_charge, 0) > 0;
  get diagnostics v_written = row_count;
  v_line_count := v_line_count + v_written;

  -- 8. Return result
  return jsonb_build_object(
    'invoice_id',   v_invoice_id,
    'invoice_no',   v_invoice.invoice_no,
    'status',       v_invoice.status,
    'line_count',   v_line_count,
    'resynced_at',  now()
  );
end;
$function$;

commit;
