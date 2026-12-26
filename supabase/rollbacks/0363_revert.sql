-- Reverts 0363 (R-1223.3): what is added after a bill is issued is again not billed.
-- Bills already made stay, and invoices.additional_to stays because it says what they charge. Issue or void any open additional
-- Draft first: the older resync would rebuild it from the whole rental.

begin;

do $$ begin
  if exists (select 1 from public.invoices where additional_to is not null and status = 'Draft') then
    raise exception 'Issue or void the open additional bills before reverting 0363.';
  end if;
end $$;
drop trigger trg_bill_line_added_after_issue on public.booking_lines;
drop function public.bill_line_added_after_issue();
drop trigger a01_invoice_additional_to on public.invoices;
drop function public.guard_invoice_additional_to();
drop trigger zz_billed_line_lowered on public.booking_lines;
drop function public.guard_billed_line_lowered();
drop function public.rental_has_issued_bill(uuid);
drop trigger a02_first_bill_void on public.invoices;
drop function public.guard_first_bill_void();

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
    select i.id, i.booking_id, i.subtotal, i.discount_percent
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
    v_pct := public.booking_discount_percent_of(r.booking_id, r.subtotal);
    if v_pct is distinct from r.discount_percent then
      -- trg_invoices_recompute_on_header_change recomputes the figures.
      update invoices set discount_percent = v_pct where id = r.id;
    end if;
  end loop;

  return null;
end;
$function$;
drop function public.additional_bill_discount_percent(uuid);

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
     and status = 'Draft';
  if not found then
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
