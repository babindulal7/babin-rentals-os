-- 0226 · T3-18 / T3-32 · Shared booking form and atomic pre-Pack amendments.
-- RULING W88 (2026-10-26): desk edits update reservations and the Draft together.
-- Issued invoices remain immutable (O-14); packed/custody changes use floor operations.
-- N-5: LOCAL ONLY. Revert by revoking the two new RPC grants; old quote RPCs are unchanged.
begin;

-- 0200 attempted DELETE under a BEFORE DELETE guard that returns NEW (NULL).
-- Supersede old Draft snapshots explicitly; no DELETE policy/permission is added.
alter table invoice_lines add column if not exists superseded_at timestamptz;
alter table invoice_lines add column if not exists superseded_values jsonb;
create or replace function public.resync_draft_invoice(p_booking_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking       bookings%rowtype;
  v_invoice_id    uuid;
  v_invoice       invoices%rowtype;
  v_line_count    integer := 0;
  v_written       integer;
  v_client_uuid   uuid;
begin
  if pg_trigger_depth()=0 and (auth.uid() is null or not coalesce(auth_user_role()::text in ('Owner','Admin','Manager','Coordinator'),false)) then
    raise exception 'Permission denied to recalculate a Draft invoice.' using errcode='42501';
  end if;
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

  -- 3. Supersede previous Draft snapshots, retaining their complete historical values.
  -- Old amounts remain in superseded_values. Zero contribution keeps the canonical
  -- subtotal trigger and all existing ledger sums correct without deleting history.
  update invoice_lines set
    superseded_values=to_jsonb(invoice_lines)-'superseded_values',
    superseded_at=now(),unit_rate=0,line_total=0,discount_percent=0,price_breakdown=null
    where invoice_id=v_invoice_id and superseded_at is null;

  -- 4. Equipment / Bundle / Accessory / Service / Sub-rental lines
  --    Source: booking_lines (voided_at is null)
  --    Arithmetic mirrors 0168:848-877
  --    client_uuid is NEW for each line (gen_random_uuid) to avoid unique constraint
  --    collisions across source tables and on concurrent resyncs.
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

  -- 5. Crew lines
  --    Source: booking_crew_lines (voided_at is null)
  --    Arithmetic mirrors 0168:896-912
  --    line_total = day_rate * days + overtime + accommodation + meals
  --    unit_rate = day_rate + (extras / days)
  --    client_uuid is NEW for each line (gen_random_uuid) to avoid unique constraint
  --    collisions across source tables and on concurrent resyncs.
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

  -- 6. Transport lines
  --    Source: booking_transport
  --    Arithmetic mirrors 0168:927-946
  --    client_uuid is NEW for each line (gen_random_uuid) to avoid unique constraint
  --    collisions across source tables and on concurrent resyncs.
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

  -- 7. Discount lines (booking-level percentage already on invoice header;
  --    here we only record line-level discounts if any were explicitly set)
  --    No separate discount lines needed — the header's discount_percent drives
  --    the invoice_discount_amount() in recalculate_invoice_totals.

  -- 8. Return result
  return jsonb_build_object(
    'invoice_id',   v_invoice_id,
    'invoice_no',   v_invoice.invoice_no,
    'status',       v_invoice.status,
    'line_count',   v_line_count,
    'resynced_at',  now()
  );
end;
$$;


comment on function resync_draft_invoice(uuid) is 'Rebuilds active Draft lines atomically; superseded values and rows are retained. Issued invoices refuse changes.';

create function read_booking_editor(p_id text) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare b bookings; result jsonb; line_rows jsonb; crew_rows jsonb; transport_row jsonb; discounts jsonb;
begin
  if auth.uid() is null or not coalesce(auth_user_role()::text in ('Owner','Admin','Manager','Coordinator'),false) then raise exception 'You cannot edit this booking.' using errcode='42501'; end if;
  select * into b from bookings where id::text=p_id or booking_no=p_id;
  if b.id is null then raise exception 'Booking not found.'; end if;
  if b.stage not in ('Quote','Booked') or b.cancelled_at is not null or b.closed_at is not null then raise exception 'Use the operational actions for packed, on-rent or closed bookings.'; end if;
  select coalesce(jsonb_agg(record_editor_private.pick(to_jsonb(l),array['id','client_uuid','parent_line_id','line_type','product_id','bundle_id','description','qty','days','rate','discount_amount','is_included','service_basis','line_note','sort_order','line_total','price_breakdown'])||jsonb_build_object('name',coalesce(l.description,p.name,k.name),'parent_client_uuid',parent.client_uuid) order by l.sort_order,l.id),'[]') into line_rows
  from booking_lines l left join products p on p.id=l.product_id left join bundles k on k.id=l.bundle_id left join booking_lines parent on parent.id=l.parent_line_id where l.booking_id=b.id and l.voided_at is null;
  select coalesce(jsonb_agg(record_editor_private.pick(to_jsonb(c),array['id','client_uuid','crew_member_id','name','crew_role','phone','day_rate','days','overtime','accommodation','meals']) order by c.id),'[]') into crew_rows from booking_crew_lines c where c.booking_id=b.id and c.voided_at is null;
  select record_editor_private.pick(to_jsonb(t),array['id','vehicle','number_plate','driver_contact','delivery_charge','fuel_charge','special_instructions']) into transport_row from booking_transport t where t.booking_id=b.id;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'percent',percent) order by id),'[]') into discounts from booking_discounts where booking_id=b.id;
  result:=jsonb_build_object('id',b.id,'code',b.booking_no,'values',record_editor_private.pick(to_jsonb(b),array['client_id','contact_id','branch_id','project','project_type','project_type_other','pickup_at','return_at','delivery_type','pickup_location','return_location','deposit_required','stage','vat_rate']),'lines',line_rows,'crew',crew_rows,'transport',transport_row,'discounts',discounts);
  result:=result||jsonb_build_object('revision',md5((result||jsonb_build_object('updated_at',b.updated_at,'version',b.version))::text));
  if not auth_can_view_money() then raise exception 'Complete the money sign-in step before opening this booking form.' using errcode='42501'; end if;
  if auth_user_role()='Coordinator' then
    select coalesce(jsonb_agg(value - array['day_rate','overtime','accommodation','meals']),'[]') into crew_rows from jsonb_array_elements(result->'crew');
    result:=jsonb_set(result,'{crew}',crew_rows);
  end if;
  return result||jsonb_build_object(
    'bookingSubtotal',
      coalesce((select sum(coalesce(line_total,qty*days*rate-coalesce(discount_amount,0))) from booking_lines where booking_id=b.id and voided_at is null),0)
      +coalesce((select sum(day_rate*greatest(1,days)+coalesce(overtime,0)+coalesce(accommodation,0)+coalesce(meals,0)) from booking_crew_lines where booking_id=b.id and voided_at is null),0)
      +coalesce((select sum(delivery_charge+fuel_charge) from booking_transport where booking_id=b.id),0),
    'editable',not exists(select 1 from invoices where booking_id=b.id and (status::text not in ('Draft','Void') or invoice_no is not null and status::text<>'Void')),
    'invoice',(select jsonb_build_object(
      'id',(array_agg(id order by created_at desc))[1],
      'invoice_no',case when count(*)=1 then max(invoice_no) else null end,
      'subtotal',sum(subtotal),'discount_amount',sum(discount_amount),'taxable_amount',sum(taxable_amount),
      'vat_amount',sum(vat_amount),'vat_rate',max(vat_rate),'mixed_vat',count(distinct vat_rate)>1,
      'total_amount',sum(total_amount),'paid_amount',sum(paid_amount),'outstanding_amount',sum(outstanding_amount)
    ) from invoices where booking_id=b.id and status::text<>'Void' having count(*)>0)
  );
end; $$;

revoke all on function read_booking_editor(text) from public,anon;
grant execute on function read_booking_editor(text) to authenticated;
create function change_booking(p_payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare p_id uuid:=(p_payload->>'booking_id')::uuid; p_revision text:=p_payload->>'revision'; p_key uuid:=(p_payload->>'client_uuid')::uuid; v_patch jsonb:=p_payload->'patch'; v_hold_expiry timestamptz; b bookings; req jsonb; receipt record; result jsonb; row_data jsonb; patch jsonb; existing jsonb; row_id uuid; kept uuid[]:='{}'; kept_crew uuid[]:='{}'; mapping jsonb:='{}'; parent_id uuid; transport_id uuid; audit_id uuid:=gen_random_uuid(); first_discount uuid; discount_pct numeric; rate numeric; base_rate numeric;
begin
  if auth.uid() is null or not coalesce(auth_user_role()::text in ('Owner','Admin','Manager','Coordinator'),false) then raise exception 'You cannot edit this booking.' using errcode='42501'; end if;
  if not auth_can_view_money() then raise exception 'Complete the money sign-in step before saving this booking.' using errcode='42501'; end if;
  if p_key is null or p_revision is null then raise exception 'Reload this booking before saving.'; end if;
  req:=jsonb_build_object('booking',p_id,'revision',p_revision,'payload',v_patch,'role',auth_user_role());
  perform pg_advisory_xact_lock(hashtextextended(p_key::text,0));
  select * into receipt from record_editor_private.receipts where key=p_key;
  if found then if receipt.actor<>auth.uid() or receipt.request<>req then raise exception 'This save key belongs to another change.'; end if; return receipt.response; end if;
  select * into b from bookings where id=p_id for update;
  if b.id is null then raise exception 'Booking not found.'; end if;
  if b.stage not in ('Quote','Booked') or b.cancelled_at is not null or b.closed_at is not null then raise exception 'Use the operational actions for packed, on-rent or closed bookings.'; end if;
  perform 1 from booking_lines where booking_id=p_id for update;
  perform 1 from booking_crew_lines where booking_id=p_id for update;
  perform 1 from booking_transport where booking_id=p_id for update;
  perform 1 from booking_discounts where booking_id=p_id for update;
  perform 1 from invoices where booking_id=p_id for update;
  if exists(select 1 from invoices where booking_id=p_id and (status::text not in ('Draft','Void') or invoice_no is not null and status::text<>'Void')) then raise exception 'This booking has an issued financial document. Use the finance correction workflow.'; end if;
  if (read_booking_editor(p_id::text)->>'revision')<>p_revision then raise exception 'This booking changed since you opened it. Reload the latest record before saving.' using errcode='40001'; end if;
  if jsonb_typeof(v_patch->'values') is distinct from 'object' or jsonb_typeof(v_patch->'lines') is distinct from 'array' or jsonb_typeof(v_patch->'crew') is distinct from 'array' then raise exception 'Invalid booking lines.'; end if;
  if jsonb_array_length(v_patch->'lines')=0 then raise exception 'Add at least one item before saving.'; end if;
  -- Lock all affected products in a stable order before replacing holds. Transaction rollback restores everything on conflict.
  perform 1 from products where id in (
    select product_id from booking_lines where booking_id=p_id
    union select (value->>'product_id')::uuid from jsonb_array_elements(v_patch->'lines')
  ) order by id for update;
  perform 1 from booking_line_units u join booking_lines l on l.id=u.booking_line_id where l.booking_id=p_id for update of u;
  perform 1 from inventory_reservations where booking_id=p_id for update;
  select min(expires_at) into v_hold_expiry from inventory_reservations where booking_id=p_id and hold_state='active_hold' and released_at is null;
  if exists(select 1 from booking_lines l join booking_line_units u on u.booking_line_id=l.id
    where l.booking_id=p_id and u.released_at is null and (u.packed or u.handover_session_id is not null)
    and not exists(select 1 from jsonb_array_elements(v_patch->'lines') x where x->>'id'=l.id::text
      and (x->>'product_id')::uuid is not distinct from l.product_id and (x->>'qty')::int>=l.qty)) then
    raise exception 'Ask Warehouse to unpack this item before removing, swapping or reducing it. Your changes have not been saved.';
  end if;
  update inventory_reservations set released_at=now(),released_reason='Replaced by booking form amendment',hold_state='released'
    where booking_id=p_id and released_at is null;
  patch:=v_patch->'values';
  if patch ? 'vat_rate' and ((patch->>'vat_rate')::numeric<0 or (patch->>'vat_rate')::numeric>1) then raise exception 'Choose a valid VAT rate.'; end if;
  if exists(select 1 from jsonb_object_keys(patch) k where not k=any(array['client_id','project','project_type','project_type_other','pickup_at','return_at','delivery_type','pickup_location','return_location','deposit_required','vat_rate'])) then raise exception 'This booking field cannot be edited.'; end if;
  -- Client reassignment may not detach existing receipts from their account.
  if patch->>'client_id' is distinct from b.client_id::text and exists(select 1 from invoices where booking_id=p_id) then raise exception 'The client cannot change after a financial document has been created.'; end if;
  perform record_editor_private.write_row('bookings',p_id,patch||jsonb_build_object('updated_at',clock_timestamp(),'updated_by',auth.uid()));
  for row_data in select value from jsonb_array_elements(v_patch->'lines') loop
    row_id:=(row_data->>'id')::uuid;
    if row_id is not null then
      select to_jsonb(l) into existing from booking_lines l where id=row_id and booking_id=p_id and voided_at is null;
      if existing is null then raise exception 'A line no longer belongs to this quote. Reload before saving.'; end if;
      if row_data->>'client_uuid' is distinct from existing->>'client_uuid' then raise exception 'A line identity cannot change.'; end if;
    else existing:=null; end if;
    if row_data->>'client_uuid' is null then raise exception 'Every line needs a stable key.'; end if;
    patch:=record_editor_private.pick(row_data,array['line_type','product_id','bundle_id','description','qty','days','rate','discount_amount','is_included','service_basis','line_note','sort_order']);
    if row_data->>'parent_client_uuid' is not null or coalesce((patch->>'is_included')::boolean,false) then rate:=0; base_rate:=0;
    else
      base_rate:=get_model_daily_rate((patch->>'product_id')::uuid,(patch->>'bundle_id')::uuid);
      rate:=coalesce((patch->>'rate')::numeric,base_rate,0);
    end if;
    patch:=patch||jsonb_build_object('rate',rate,'rate_overridden',base_rate is not null and rate<>base_rate);
    if row_id is null then patch:=patch||jsonb_build_object('booking_id',p_id,'client_uuid',row_data->>'client_uuid','created_by',auth.uid()); end if;
    -- Structured quotes survive unchanged edits. A changed commercial input uses the reviewed flat-rate form total.
    if existing is not null and exists(select 1 from unnest(array['qty','days','rate','discount_amount','product_id','bundle_id']) k where patch->k is distinct from existing->k) then
      patch:=patch||jsonb_build_object('line_total',null,'price_breakdown',null);
    end if;
    row_id:=record_editor_private.write_row('booking_lines',row_id,patch);
    if row_id=any(kept) then raise exception 'A booking line appears twice.'; end if;
    kept:=array_append(kept,row_id);mapping:=mapping||jsonb_build_object(row_data->>'client_uuid',row_id);
  end loop;
  for row_data in select value from jsonb_array_elements(v_patch->'lines') loop
    row_id:=(mapping->>(row_data->>'client_uuid'))::uuid;
    parent_id:=(mapping->>(row_data->>'parent_client_uuid'))::uuid;
    if row_data->>'parent_client_uuid' is not null and parent_id is null then raise exception 'The bundle parent is missing.'; end if;
    update booking_lines set parent_line_id=parent_id where id=row_id;
  end loop;
  update booking_lines set voided_at=now(),voided_reason='Removed while editing booking' where booking_id=p_id and voided_at is null and not id=any(kept);
  -- Release only unpicked allocations. Packed allocations have already failed closed above.
  with ranked as (
    select u.id, l.voided_at, l.product_id, u.asset_id,
      row_number() over(partition by l.id order by u.packed desc,u.created_at,u.id) n,l.qty
    from booking_line_units u join booking_lines l on l.id=u.booking_line_id where l.booking_id=p_id and u.released_at is null
  )
  update booking_line_units u set released_at=now(),released_by=auth.uid() from ranked r
    where r.id=u.id and (r.voided_at is not null or r.n>r.qty or r.asset_id is not null and not exists(select 1 from product_units pu where pu.id=r.asset_id and pu.product_id=r.product_id));
  for row_data in select value from jsonb_array_elements(v_patch->'crew') loop
    row_id:=(row_data->>'id')::uuid;
    if row_id is not null and not exists(select 1 from booking_crew_lines where id=row_id and booking_id=p_id and voided_at is null) then raise exception 'This crew row does not belong to the booking.'; end if;
    if auth_user_role()='Coordinator' then
      if row_id is null then raise exception 'A Manager must assign priced crew.' using errcode='42501'; end if;
      kept_crew:=array_append(kept_crew,row_id);
      continue;
    end if;
    patch:=record_editor_private.pick(row_data,array['crew_member_id','name','crew_role','phone','day_rate','days','overtime','accommodation','meals']);
    if row_id is null then patch:=patch||jsonb_build_object('booking_id',p_id,'client_uuid',gen_random_uuid(),'created_by',auth.uid()); end if;
    row_id:=record_editor_private.write_row('booking_crew_lines',row_id,patch);kept_crew:=array_append(kept_crew,row_id);
  end loop;
  if auth_user_role()='Coordinator' and exists(select 1 from booking_crew_lines where booking_id=p_id and voided_at is null and not id=any(kept_crew)) then raise exception 'A Manager must change assigned crew.' using errcode='42501'; end if;
  update booking_crew_lines set voided_at=now() where booking_id=p_id and voided_at is null and not id=any(kept_crew);
  select id into transport_id from booking_transport where booking_id=p_id;
  patch:=record_editor_private.pick(coalesce(v_patch->'transport','{}'),array['vehicle','number_plate','driver_contact','delivery_charge','fuel_charge','special_instructions']);
  if transport_id is not null or patch<>'{}' then
    if transport_id is null then patch:=patch||jsonb_build_object('booking_id',p_id,'client_uuid',gen_random_uuid(),'created_by',auth.uid()); end if;
    perform record_editor_private.write_row('booking_transport',transport_id,patch);
  end if;
  discount_pct:=(v_patch->>'discount_percent')::numeric;
  if discount_pct is null or discount_pct<0 or discount_pct>100 then raise exception 'Discount must be between 0 and 100 percent.'; end if;
  insert into audit_events(id,client_uuid,event_class,category,module,action,severity,status,table_name,record_id,actor_id,actor_role,branch_id,old_values,new_values)
  values(audit_id,p_key,'status change','Rentals','Rentals','Update','Informational','Success','bookings',p_id,auth.uid(),auth_user_role(),b.branch_id,jsonb_build_object('revision',p_revision),jsonb_build_object('edited',b.stage,'patch',v_patch));
  if discount_pct is distinct from (select coalesce(sum(percent),0) from booking_discounts where booking_id=p_id) then
    select id into first_discount from booking_discounts where booking_id=p_id order by id limit 1;
    if first_discount is null and discount_pct>0 then
      insert into booking_discounts(client_uuid,booking_id,branch_id,discount_source,percent,reason,applied_by,audit_event_id) values(gen_random_uuid(),p_id,b.branch_id,'Manual',discount_pct,'Booking edited',auth.uid(),audit_id);
    else update booking_discounts set percent=case when id=first_discount then discount_pct else 0 end,reason='Booking edited',audit_event_id=audit_id where booking_id=p_id; end if;
  end if;
  if b.stage='Booked' or v_hold_expiry>now() then
    update inventory_reservations set released_at=now(),hold_state='expired_hold',released_reason='Expired before booking amendment'
      where hold_state='active_hold' and expires_at<=now() and released_at is null
      and (product_id in (select product_id from booking_lines where booking_id=p_id and voided_at is null)
        or asset_id in (select u.asset_id from booking_line_units u join booking_lines l on l.id=u.booking_line_id where l.booking_id=p_id and u.released_at is null));
    insert into inventory_reservations(client_uuid,booking_id,booking_line_id,asset_id,qty,period,created_by,hold_state,expires_at)
      select gen_random_uuid(),p_id,l.id,u.asset_id,1,tstzrange(bk.pickup_at,bk.return_at,'[)'),auth.uid(),case when b.stage='Booked' then 'confirmed' else 'active_hold' end,case when b.stage='Booked' then null else v_hold_expiry end
      from booking_lines l join bookings bk on bk.id=l.booking_id join booking_line_units u on u.booking_line_id=l.id
      where l.booking_id=p_id and l.voided_at is null and u.released_at is null and u.asset_id is not null;
    insert into inventory_reservations(client_uuid,booking_id,booking_line_id,product_id,qty,period,created_by,hold_state,expires_at)
      select gen_random_uuid(),p_id,l.id,l.product_id,l.qty-(select count(*) from booking_line_units u where u.booking_line_id=l.id and u.released_at is null and u.asset_id is not null),tstzrange(bk.pickup_at,bk.return_at,'[)'),auth.uid(),case when b.stage='Booked' then 'confirmed' else 'active_hold' end,case when b.stage='Booked' then null else v_hold_expiry end
      from booking_lines l join bookings bk on bk.id=l.booking_id where l.booking_id=p_id and l.voided_at is null and l.product_id is not null
      and l.line_type::text not in ('Service','Sub-rental','Manual item')
      and l.qty>(select count(*) from booking_line_units u where u.booking_line_id=l.id and u.released_at is null and u.asset_id is not null);
  end if;
  if exists(select 1 from invoices where booking_id=p_id and status='Draft') then
    update invoices set vat_rate=coalesce((select vat_rate from bookings where id=p_id),vat_rate,0.13),discount_percent=discount_pct where booking_id=p_id and status='Draft';
    perform resync_draft_invoice(p_id);
  end if;
  result:=read_booking_editor(p_id::text);
  insert into record_editor_private.receipts(key,actor,request,response) values(p_key,auth.uid(),req,result);
  return result;
end; $$;

revoke all on function change_booking(jsonb) from public,anon;
grant execute on function change_booking(jsonb) to authenticated;
commit;
