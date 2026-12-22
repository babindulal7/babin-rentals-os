begin;

-- 0316 — Membership discount follows the CURRENT gear lines (bug-review #6)
--
-- Why: bug-review 2026-12-15 #6 and ruling T8-05
-- (docs/plans/T8_MEMBERSHIP_CREW.md:74): a member's plan discount is the
-- individual % on items and the bundle % on bundles — never on crew, transport
-- or services. Commit c084584 made New Rental send that as one percent OF THE
-- WHOLE SUBTOTAL, which is exact only on the day of booking: the invoice
-- applies booking_discounts.percent to whatever the subtotal is later, so when
-- crew or transport are added (change_booking -> resync_draft_invoice) the
-- member amount grows with them.
--
-- What:
--   1. booking_discounts gains member_item_percent and member_bundle_percent
--      (nullable, Membership rows only). `percent` keeps the booking-time
--      figure (what was quoted and audited). A row with either column set is a
--      SCOPED row: its share of the discount is recomputed from the booking's
--      current lines — item % x Equipment/Accessory lines (not included parts)
--      + bundle % x Bundle lines — as a percent of the bill it is applied to.
--   2. booking_discount_percent_of(booking, gross): the stacked percent for a
--      bill of `gross`. Plain rows add their stored percent (unchanged); scoped
--      rows add their recomputed share, each rounded to 2 dp like the stored
--      percent, and trimmed so the stack stays inside the existing Law 10 cap
--      (25 when more than one row applies, 100 for a lone row — the same rule
--      enforce_booking_discount_stacking applies to the rows).
--   3. Statement triggers on invoice_lines re-pin a DRAFT invoice's
--      discount_percent from (2) whenever its lines change and its booking has a
--      scoped row. create_invoice, resync_draft_invoice (change_booking,
--      extend_booking, counter sale, confirm), add_consumable_line and charge
--      lines all write invoice_lines, so every one of them now bills the member
--      discount on the current gear only, without each being rewritten.
--   4. booking_estimate_total (the payment ceiling before an invoice exists)
--      uses (2) for the same reason.
--   5. An editor that rewrites a scoped row (update_rental_quote /
--      change_booking collapse the rows into one plain percent when staff type
--      a new discount) turns it into a plain row: the scope columns are cleared,
--      so the typed percent is what bills.
--   6. create_booking (from its 0315 body) stores the two new columns when the
--      payload sends them.
--
-- Existing bookings: rows written before this migration have no scope, so
-- every path above reads them exactly as before (sum of stored percents). Their
-- history is NOT recomputed.
--
-- Status: WRITTEN. Not applied to staging or live (N-5).

-- -----------------------------------------------------------------------------
-- 1. Schema
-- -----------------------------------------------------------------------------
alter table public.booking_discounts
  add column if not exists member_item_percent   numeric(5,2),
  add column if not exists member_bundle_percent numeric(5,2);

alter table public.booking_discounts
  drop constraint if exists booking_discounts_member_scope;
alter table public.booking_discounts
  add constraint booking_discounts_member_scope check (
    (member_item_percent is null and member_bundle_percent is null)
    or (
      discount_source = 'Membership'
      and coalesce(member_item_percent, 0) between 0 and 100
      and coalesce(member_bundle_percent, 0) between 0 and 100
    )
  );

comment on column public.booking_discounts.member_item_percent is
  '0316 (bug-review #6, T8-05): the member plan''s individual % on items. When set (with or without member_bundle_percent) the row is scoped: invoices apply it to the booking''s current Equipment/Accessory lines only. `percent` keeps the booking-time figure.';
comment on column public.booking_discounts.member_bundle_percent is
  '0316 (bug-review #6, T8-05): the member plan''s bundle % on Bundle lines. See member_item_percent.';

-- -----------------------------------------------------------------------------
-- 2. The stacked percent of a bill, from the current lines
-- -----------------------------------------------------------------------------
create or replace function public.booking_discount_percent_of(p_booking_id uuid, p_gross numeric)
returns numeric
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_plain      numeric := 0;
  v_scoped     numeric := 0;
  v_has_scoped boolean := false;
  v_rows       integer := 0;
  v_items      numeric := 0;
  v_bundles    numeric := 0;
  v_cap        numeric;
begin
  select coalesce(sum(d.percent) filter (where d.member_item_percent is null and d.member_bundle_percent is null), 0),
         bool_or(d.member_item_percent is not null or d.member_bundle_percent is not null),
         count(*) filter (where d.percent > 0
                             or coalesce(d.member_item_percent, 0) > 0
                             or coalesce(d.member_bundle_percent, 0) > 0)
    into v_plain, v_has_scoped, v_rows
    from booking_discounts d
   where d.booking_id = p_booking_id;

  -- No scoped row: exactly the old reading, the sum of the stored percents.
  if not coalesce(v_has_scoped, false) then
    return v_plain;
  end if;

  -- The gear the plan applies to, billed as create_invoice bills a line.
  select coalesce(sum(l.amount) filter (where l.line_type in ('Equipment', 'Accessory')
                                          and not l.is_included and l.parent_line_id is null), 0),
         coalesce(sum(l.amount) filter (where l.line_type = 'Bundle'), 0)
    into v_items, v_bundles
    from (
      select bl.line_type, coalesce(bl.is_included, false) as is_included, bl.parent_line_id,
             coalesce(bl.line_total,
                      greatest(0, greatest(1, bl.qty) * greatest(1, bl.days) * bl.rate - coalesce(bl.discount_amount, 0))) as amount
        from booking_lines bl
       where bl.booking_id = p_booking_id
         and bl.voided_at is null
    ) l;

  if coalesce(p_gross, 0) > 0 then
    -- item % x items is already a percent of the bill once divided by it.
    select coalesce(sum(round(
             (coalesce(d.member_item_percent, 0) * v_items + coalesce(d.member_bundle_percent, 0) * v_bundles) / p_gross,
             2)), 0)
      into v_scoped
      from booking_discounts d
     where d.booking_id = p_booking_id
       and (d.member_item_percent is not null or d.member_bundle_percent is not null);
  end if;

  -- Law 10 stacking cap, as enforce_booking_discount_stacking applies it to the
  -- rows: 25 for a stack, 100 for a lone row. The plain rows were stored
  -- inside it, so only the recomputed share can need trimming.
  -- TODO(decision): when the cap bites, the member share is the one trimmed
  -- (the plain rows are fixed stored figures). At booking time this matches the
  -- quote, which already allocated the cap.
  v_cap := case when v_rows > 1 then 25 else 100 end;
  return v_plain + greatest(0, least(v_scoped, v_cap - v_plain));
end;
$$;

comment on function public.booking_discount_percent_of(uuid, numeric) is
  '0316 (bug-review #6): the booking''s stacked discount as a percent of a bill of p_gross. Plain rows: stored percent. Scoped Membership rows: item % x current item lines + bundle % x current bundle lines, as a percent of p_gross.';

revoke all on function public.booking_discount_percent_of(uuid, numeric) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. A Draft invoice re-pins its discount when its lines change
-- -----------------------------------------------------------------------------
create or replace function public.sync_invoice_member_discount()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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
$$;

comment on function public.sync_invoice_member_discount() is
  '0316 (bug-review #6): after invoice_lines change, a Draft invoice whose booking has a scoped Membership discount re-pins discount_percent from booking_discount_percent_of(booking, subtotal).';

revoke all on function public.sync_invoice_member_discount() from public, anon, authenticated;

drop trigger if exists trg_invoice_lines_member_discount_ins on public.invoice_lines;
create trigger trg_invoice_lines_member_discount_ins
  after insert on public.invoice_lines
  referencing new table as new_lines
  for each statement execute function public.sync_invoice_member_discount();

drop trigger if exists trg_invoice_lines_member_discount_upd on public.invoice_lines;
create trigger trg_invoice_lines_member_discount_upd
  after update on public.invoice_lines
  referencing old table as old_lines new table as new_lines
  for each statement execute function public.sync_invoice_member_discount();

drop trigger if exists trg_invoice_lines_member_discount_del on public.invoice_lines;
create trigger trg_invoice_lines_member_discount_del
  after delete on public.invoice_lines
  referencing old table as old_lines
  for each statement execute function public.sync_invoice_member_discount();

-- -----------------------------------------------------------------------------
-- 4. The payment ceiling before an invoice exists (body from 0164)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.booking_estimate_total(p_booking_id uuid)
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_lines_subtotal numeric(14,2) := 0;
  v_crew_subtotal numeric(14,2) := 0;
  v_transport_subtotal numeric(14,2) := 0;
  v_subtotal numeric(14,2) := 0;
  v_percent numeric(5,2) := 0;
  v_vat_rate numeric(5,4) := 0.1300;
  v_invoice_total numeric(14,2);
  v_discount numeric(14,2) := 0;
  v_taxable numeric(14,2) := 0;
  v_vat numeric(14,2) := 0;
begin
  if p_booking_id is null then return 0; end if;
  -- An issued/draft non-voided invoice is the authoritative payment ceiling.
  select i.total_amount into v_invoice_total from public.invoices i
    where i.booking_id=p_booking_id and i.voided_at is null
    order by i.created_at desc limit 1;
  if found then return v_invoice_total; end if;
  -- A null pinned VAT is a legacy booking: preserve previous 13% behavior.
  select coalesce(b.vat_rate,0.1300) into v_vat_rate
    from public.bookings b where b.id=p_booking_id;

  select coalesce(sum(greatest(0, greatest(1, qty) * greatest(1, days) * rate - coalesce(discount_amount, 0))), 0)
    into v_lines_subtotal
    from booking_lines
   where booking_id = p_booking_id
     and voided_at is null;

  select coalesce(sum(day_rate * greatest(1, days) + coalesce(overtime, 0) + coalesce(accommodation, 0) + coalesce(meals, 0)), 0)
    into v_crew_subtotal
    from booking_crew_lines
   where booking_id = p_booking_id
     and voided_at is null;

  select coalesce(sum(coalesce(delivery_charge, 0) + coalesce(fuel_charge, 0)), 0)
    into v_transport_subtotal
    from booking_transport
   where booking_id = p_booking_id
     and (coalesce(delivery_charge, 0) + coalesce(fuel_charge, 0)) > 0;

  v_subtotal := v_lines_subtotal + v_crew_subtotal + v_transport_subtotal;

  -- 0316 (bug-review #6): the stacked percent of THIS subtotal. A plain row
  -- counts its stored percent as before; a Membership row carrying the plan's
  -- item % / bundle % counts those on the current gear lines only.
  v_percent := public.booking_discount_percent_of(p_booking_id, v_subtotal);

  if v_percent < 0 or v_percent > 100 then raise exception 'Invalid booking discount %',v_percent; end if;
  v_discount:=public.invoice_discount_amount(v_subtotal,v_percent);
  v_taxable:=v_subtotal-v_discount;
  v_vat:=public.invoice_vat_amount(v_taxable,v_vat_rate);

  return v_taxable + v_vat;
end;
$function$;

-- -----------------------------------------------------------------------------
-- 5. An editor's rewrite turns a scoped row into a plain one
-- -----------------------------------------------------------------------------
create or replace function public.booking_discounts_scope_follows_edit()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  -- update_rental_quote (0147) and change_booking (0288) rewrite every row of
  -- the booking (new percent, new reason, new audit_event_id) when staff type a
  -- new total discount. The typed percent is then the discount; a scope left on
  -- the row would override it.
  if (old.member_item_percent is not null or old.member_bundle_percent is not null)
     and new.member_item_percent is not distinct from old.member_item_percent
     and new.member_bundle_percent is not distinct from old.member_bundle_percent
     and (new.percent is distinct from old.percent or new.audit_event_id is distinct from old.audit_event_id) then
    new.member_item_percent := null;
    new.member_bundle_percent := null;
  end if;
  return new;
end;
$$;

revoke all on function public.booking_discounts_scope_follows_edit() from public, anon, authenticated;

drop trigger if exists trg_booking_discounts_scope_follows_edit on public.booking_discounts;
create trigger trg_booking_discounts_scope_follows_edit
  before update on public.booking_discounts
  for each row execute function public.booking_discounts_scope_follows_edit();

-- -----------------------------------------------------------------------------
-- 6. create_booking stores the scope (body from 0315)
-- -----------------------------------------------------------------------------
create or replace function public.create_booking(p_payload jsonb)
returns jsonb
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_client_uuid     uuid := (p_payload ->> 'client_uuid')::uuid;
  v_existing_id     uuid;
  v_existing_no     text;
  v_existing_stage  text;
  v_booking_id      uuid;
  v_booking_no      text;
  v_actor           uuid := (p_payload ->> 'created_by')::uuid;
  v_branch          uuid := (p_payload ->> 'branch_id')::uuid;
  v_lines           jsonb;
  v_line            jsonb;
  v_discount        jsonb;
  v_audit_id        uuid;
  v_line_count      integer := 0;
  v_unit_count      integer := 0;
  v_pending         jsonb;
  v_next            jsonb;
  v_parent_key      uuid;
  v_parent_id       uuid;
  v_wrote           integer;
  v_line_id         uuid;
  v_unit            jsonb;
  v_asset_product   uuid;
  v_dupe_assets     integer;
  v_base_rate       numeric;
  v_payload_rate    numeric;
  v_final_rate      numeric;
  v_rate_overridden boolean;
  /* 0168 */
  v_payload_total     numeric;
  v_payload_breakdown jsonb;
  v_final_total       numeric;
  v_line_qty          integer;
  v_line_days         integer;
  v_line_discount     numeric;
  v_computed_total    numeric;
  /* 0132 */
  v_crew            jsonb;
  v_transport       jsonb;
  v_crew_count      integer := 0;
  v_transport_written boolean := false;
  /* 0144 */
  v_project_type       text := nullif(btrim(p_payload ->> 'project_type'), '');
  v_project_type_other text := nullif(btrim(p_payload ->> 'project_type_other'), '');
  /* 0229 */
  v_project_name       text := nullif(btrim(coalesce(p_payload ->> 'project_name', p_payload ->> 'project', '')), '');
  v_shoot_location     text := nullif(btrim(coalesce(p_payload ->> 'shoot_location', '')), '');
  /* 0238 */
  v_rental_day_start          integer;
  v_existing_rental_day_start integer;
  v_setting_val               text;
  /* T3-30 */
  v_is_consumable     boolean;
  /* T3-18 */
  v_parent_booking_id  uuid := nullif(p_payload ->> 'parent_booking_id', '')::uuid;
  v_existing_parent_id uuid;
  /* 0315 (bug-review #5) */
  v_is_included_part   boolean;
begin
  if v_client_uuid is null then
    raise exception 'create_booking: client_uuid is required (Law 8 — every write carries one)';
  end if;
  if v_actor is null then
    raise exception 'create_booking: created_by is required; there is no system actor';
  end if;

  /* 0229 length validation */
  if length(v_project_name) > 120 then
    raise exception 'create_booking: project_name must be 120 characters or fewer. Nothing was created.'
      using errcode = '22026';
  end if;
  if length(v_shoot_location) > 120 then
    raise exception 'create_booking: shoot_location must be 120 characters or fewer. Nothing was created.'
      using errcode = '22026';
  end if;

  -- ── 0238: Resolve rental_day_start ───────────────────────────────────────
  if p_payload ? 'rental_day_start' and (p_payload ->> 'rental_day_start') is not null then
    v_rental_day_start := (p_payload ->> 'rental_day_start')::integer;
  else
    select s.value #>> '{}' into v_setting_val
      from settings s
     where s.key = 'operationalDayStart'
       and (s.location_id = v_branch or s.location_id is null)
     order by s.location_id nulls last
     limit 1;

    if v_setting_val is not null and v_setting_val ~ '^([01][0-9]|2[0-3]):(00|15|30|45)$' then
      v_rental_day_start := split_part(v_setting_val, ':', 1)::integer * 60 + split_part(v_setting_val, ':', 2)::integer;
    else
      v_rental_day_start := 360; -- 06:00 default
    end if;
  end if;

  if v_rental_day_start is null or v_rental_day_start < 0 or v_rental_day_start >= 1440 or (v_rental_day_start % 15) <> 0 then
    raise exception 'create_booking: rental_day_start must be between 0 and 1439 in 15-minute increments. Nothing was created.'
      using errcode = '22026';
  end if;

  -- ── 0144: Validate project_type ──────────────────────────────────────────
  if v_project_type is not null and v_project_type not in (
    'Feature Film',
    'Documentary',
    'Commercial / Ad',
    'Music Video',
    'Corporate Video',
    'Wedding / Event',
    'Short Film',
    'Television / Series',
    'Personal / Test Shoot',
    'Rental House / Sub-rental',
    'Other'
  ) then
    raise exception 'create_booking: project_type "%" is not an allowed value. Nothing was created.', v_project_type;
  end if;
  if v_project_type_other is not null and v_project_type <> 'Other' then
    raise exception 'create_booking: project_type_other is only used with project_type Other. Nothing was created.';
  end if;
  if v_project_type = 'Other' and v_project_type_other is null then
    raise exception 'create_booking: project_type Other requires project_type_other. Nothing was created.';
  end if;

  -- ── Law 8 replay check, BEFORE anything is written or any counter moves ──
  select id, booking_no, stage::text, rental_day_start, parent_booking_id
    into v_existing_id, v_existing_no, v_existing_stage, v_existing_rental_day_start, v_existing_parent_id
    from bookings
   where client_uuid = v_client_uuid;
  if found then
    return jsonb_build_object(
      'booking_id',        v_existing_id,
      'booking_no',        v_existing_no,
      'stage',             v_existing_stage,
      'project_name',      v_project_name,
      'shoot_location',    v_shoot_location,
      'rental_day_start',  v_existing_rental_day_start,
      'parent_booking_id', v_existing_parent_id,
      'replayed',          true
    );
  end if;

  -- Mark transaction as inside create_booking so the lines guard admits our writes
  perform set_config('app.in_create_booking', 'on', true);

  -- Never let money-blind callers override VAT (including selecting 0%).
  if p_payload ? 'vat_rate' and not coalesce(auth_can_view_money(), false) then
    raise exception 'GATE:gate.vat.money_blind|Only authorized money-visible staff can select a booking VAT rate'
      using errcode = '42501';
  end if;

  -- ── Discount gate for money-blind callers (Law 6) ─────────────────────────
  if jsonb_array_length(coalesce(p_payload -> 'discounts', '[]'::jsonb)) > 0 and not auth_can_view_money() then
    raise exception 'GATE:gate.discount.money_blind|Money-blind callers may not apply discounts (Law 6)'
      using errcode = 'P0001';
  end if;

  v_booking_no := next_document_number('booking');

  insert into bookings (
    client_uuid, booking_no, branch_id, client_id, contact_id,
    project, project_name, shoot_location, project_type, project_type_other, pickup_at, return_at, delivery_type,
    pickup_location, return_location, quote_expires_at, deposit_required,
    vat_rate, rental_day_start, parent_booking_id, created_by, updated_by
  )
  values (
    v_client_uuid,
    v_booking_no,
    v_branch,
    (p_payload ->> 'client_id')::uuid,
    (p_payload ->> 'contact_id')::uuid,
    coalesce(v_project_name, p_payload ->> 'project'),
    v_project_name,
    v_shoot_location,
    v_project_type,
    v_project_type_other,
    (p_payload ->> 'pickup_at')::timestamptz,
    (p_payload ->> 'return_at')::timestamptz,
    (p_payload ->> 'delivery_type')::delivery_type,
    p_payload ->> 'pickup_location',
    p_payload ->> 'return_location',
    (p_payload ->> 'quote_expires_at')::timestamptz,
    coalesce((p_payload ->> 'deposit_required')::numeric, 0),
    case when p_payload ? 'vat_rate' then (p_payload ->> 'vat_rate')::numeric else null end,
    v_rental_day_start,
    v_parent_booking_id,
    v_actor,
    v_actor
  )
  returning id into v_booking_id;

  -- ── Lines, in dependency order ────────────────────────────────────────────
  v_lines := coalesce(p_payload -> 'lines', '[]'::jsonb);

  for v_line in select * from jsonb_array_elements(v_lines)
  loop
    if v_line ->> 'client_uuid' is null then
      raise exception 'create_booking: every line needs its own client_uuid (one per ROW, not per action)';
    end if;
    if v_line ->> 'days' is null then
      raise exception 'create_booking: line % has no days; Law 9 requires it stated, not defaulted', v_line ->> 'client_uuid';
    end if;

    if jsonb_array_length(coalesce(v_line -> 'units', '[]'::jsonb))
         > coalesce((v_line ->> 'qty')::integer, 1) then
      raise exception
        'create_booking: line % carries more units (%) than its qty (%). Nothing was created.',
        v_line ->> 'client_uuid',
        jsonb_array_length(v_line -> 'units'),
        coalesce((v_line ->> 'qty')::integer, 1);
    end if;
  end loop;

  select count(*) - count(distinct u ->> 'asset_id')
    into v_dupe_assets
    from jsonb_array_elements(v_lines) l,
         jsonb_array_elements(coalesce(l -> 'units', '[]'::jsonb)) u;
  if coalesce(v_dupe_assets, 0) > 0 then
    raise exception 'create_booking: the same asset cannot be assigned to multiple lines. Nothing was created.';
  end if;

  v_pending := v_lines;

  while jsonb_array_length(v_pending) > 0 loop
    v_next := '[]'::jsonb;
    v_wrote := 0;

    for v_line in select * from jsonb_array_elements(v_pending)
    loop
      v_parent_key := (v_line ->> 'parent_client_uuid')::uuid;

      if v_parent_key is null then
        v_parent_id := null;
      else
        select id into v_parent_id
          from booking_lines
         where client_uuid = v_parent_key
           and booking_id = v_booking_id;

        if v_parent_id is null then
          v_next := v_next || jsonb_build_array(v_line);
          continue;
        end if;
      end if;

      -- T3-30: Check consumable tracking mode
      v_is_consumable := false;
      if (v_line ->> 'product_id') is not null then
        select (p.tracking_mode = 'Consumable') into v_is_consumable
          from products p where p.id = (v_line ->> 'product_id')::uuid;
        v_is_consumable := coalesce(v_is_consumable, false);
      end if;

      -- ── S1-7: Line pricing calculation ─────────────────────────────────────
      -- 0315 (bug-review #5): an included bundle part, or any line linked to a
      -- parent line, is inside its parent's price. It is never priced on its
      -- own, whatever rate / line_total / discount_amount the payload carries.
      v_is_included_part := v_parent_id is not null or coalesce((v_line ->> 'is_included')::boolean, false);
      if v_is_included_part then
        v_base_rate := 0;
      elsif (v_line ->> 'product_id') is not null or (v_line ->> 'bundle_id') is not null then
        v_base_rate := get_model_daily_rate((v_line ->> 'product_id')::uuid, (v_line ->> 'bundle_id')::uuid);
      else
        v_base_rate := coalesce((v_line ->> 'rate')::numeric, 0);
      end if;

      v_payload_rate := (v_line ->> 'rate')::numeric;
      v_rate_overridden := false;

      if auth_can_view_money() then
        if v_payload_rate is not null then
          v_final_rate := v_payload_rate;
          if v_base_rate is not null and v_final_rate <> v_base_rate then
            v_rate_overridden := true;
          end if;
        else
          v_final_rate := coalesce(v_base_rate, 0);
        end if;
      else
        -- Money-blind caller: silently use server price
        v_final_rate := coalesce(v_base_rate, 0);
        v_rate_overridden := false;

        if v_payload_rate is not null and v_payload_rate <> v_final_rate then
          insert into audit_events (
            id, client_uuid, event_class, category, module, action, severity, status,
            table_name, record_id, actor_id, branch_id, reason, new_values
          )
          values (
            gen_random_uuid(),
            gen_random_uuid(),
            'override',
            'Rentals',
            'Rentals',
            'price.server_applied',
            'Informational',
            'Success',
            'booking_lines',
            v_booking_id,
            v_actor,
            v_branch,
            'Server-side price applied for money-blind caller (Law 6)',
            jsonb_build_object(
              'booking_no',   v_booking_no,
              'product_id',   v_line ->> 'product_id',
              'payload_rate', v_payload_rate,
              'applied_rate', v_final_rate
            )
          );
        end if;
      end if;

      -- 0315 (bug-review #5): a money-visible caller's payload rate is not kept
      -- for an included part either.
      if v_is_included_part then
        v_final_rate := 0;
        v_rate_overridden := false;
      end if;

      -- ── S1-10: Total and breakdown ─────────────────────────────────────────
      v_payload_total := (v_line ->> 'line_total')::numeric;
      v_payload_breakdown := v_line -> 'price_breakdown';
      v_line_qty := coalesce((v_line ->> 'qty')::integer, 1);
      v_line_days := coalesce((v_line ->> 'days')::integer, 1);
      v_line_discount := case when v_is_included_part then 0 else coalesce((v_line ->> 'discount_amount')::numeric, 0) end;

      -- T3-30: Consumables do not multiply by days
      if v_is_consumable then
        v_computed_total := greatest(0, (v_line_qty * coalesce(v_final_rate, 0)) - v_line_discount);
      else
        v_computed_total := greatest(0, (v_line_qty * v_line_days * coalesce(v_final_rate, 0)) - v_line_discount);
      end if;

      if v_is_included_part then
        v_final_total := 0;  -- 0315 (bug-review #5): never the payload's line_total
      elsif auth_can_view_money() and v_payload_total is not null then
        v_final_total := v_payload_total;
      else
        v_final_total := v_computed_total;
      end if;

      insert into booking_lines (
        client_uuid, booking_id, line_type, parent_line_id, product_id, bundle_id,
        description, qty, days, rate, discount_amount, is_included, service_basis,
        supplier_id, supplier_cost, markup_amount, line_note, sort_order, created_by,
        rate_overridden, line_total, price_breakdown
      )
      values (
        (v_line ->> 'client_uuid')::uuid,
        v_booking_id,
        coalesce((v_line ->> 'line_type')::booking_line_type, 'Equipment'::booking_line_type),
        v_parent_id,
        (v_line ->> 'product_id')::uuid,
        (v_line ->> 'bundle_id')::uuid,
        v_line ->> 'description',
        coalesce((v_line ->> 'qty')::integer, 1),
        case when v_is_consumable then 1 else (v_line ->> 'days')::integer end,
        v_final_rate,
        case when auth_can_view_money() and not v_is_included_part then coalesce((v_line ->> 'discount_amount')::numeric, 0) else 0 end,
        coalesce((v_line ->> 'is_included')::boolean, false),
        (v_line ->> 'service_basis')::service_basis,
        (v_line ->> 'supplier_id')::uuid,
        case when auth_can_view_money() then (v_line ->> 'supplier_cost')::numeric else null end,
        case when auth_can_view_money() then (v_line ->> 'markup_amount')::numeric else null end,
        v_line ->> 'line_note',
        coalesce((v_line ->> 'sort_order')::integer, v_line_count),
        v_actor,
        v_rate_overridden,
        v_final_total,
        v_payload_breakdown
      )
      returning id into v_line_id;

      -- ── D5: creation-time unit assignment ──────────────────────────────────
      for v_unit in select * from jsonb_array_elements(coalesce(v_line -> 'units', '[]'::jsonb))
      loop
        if v_line ->> 'product_id' is not null then
          select product_id into v_asset_product
            from product_units
           where id = (v_unit ->> 'asset_id')::uuid;
          if v_asset_product is null then
            raise exception 'create_booking: unit % on line % names no known product_unit',
              v_unit ->> 'asset_id', v_line ->> 'client_uuid';
          end if;
          if v_asset_product <> (v_line ->> 'product_id')::uuid then
            raise exception
              'create_booking: unit % belongs to a different product than line %. Nothing was created.',
              v_unit ->> 'asset_id', v_line ->> 'client_uuid';
          end if;
        end if;

        insert into booking_line_units (client_uuid, booking_line_id, asset_id, qty, created_by)
        values (
          (v_unit ->> 'client_uuid')::uuid,
          v_line_id,
          (v_unit ->> 'asset_id')::uuid,
          1,
          v_actor
        );
        v_unit_count := v_unit_count + 1;
      end loop;

      v_line_count := v_line_count + 1;
      v_wrote := v_wrote + 1;
    end loop;

    if v_wrote = 0 and jsonb_array_length(v_pending) > 0 then
      raise exception 'create_booking: cyclic or unresolvable parent_client_uuid in lines payload. Nothing was created.';
    end if;

    v_pending := v_next;
  end loop;

  -- ── Discounts ─────────────────────────────────────────────────────────────
  for v_discount in select * from jsonb_array_elements(coalesce(p_payload -> 'discounts', '[]'::jsonb))
  loop
    v_audit_id := gen_random_uuid();

    insert into audit_events (
      id, client_uuid, event_class, category, module, action, severity, status,
      table_name, record_id, actor_id, branch_id, reason, new_values
    )
    values (
      v_audit_id,
      coalesce((v_discount ->> 'audit_client_uuid')::uuid, gen_random_uuid()),
      'discount',
      'Rentals',
      'Rentals',
      'Create',
      'Informational',
      'Success',
      'booking_discounts',
      v_booking_id,
      v_actor,
      v_branch,
      v_discount ->> 'reason',
      jsonb_build_object(
        'discount_source', v_discount ->> 'discount_source',
        'percent',         v_discount ->> 'percent',
        'member_item_percent',   v_discount ->> 'member_item_percent',
        'member_bundle_percent', v_discount ->> 'member_bundle_percent',
        'booking_no',      v_booking_no
      )
    );

    -- 0316 (bug-review #6): a Membership row may carry the plan's item % and
    -- bundle % so the invoice can apply them to the CURRENT gear lines. A
    -- payload without them (an older client, a queued replay) stores a plain
    -- percent exactly as before.
    insert into booking_discounts (
      client_uuid, booking_id, branch_id, discount_source, percent,
      reason, approver_id, applied_by, coupon_id, audit_event_id,
      member_item_percent, member_bundle_percent
    )
    values (
      (v_discount ->> 'client_uuid')::uuid,
      v_booking_id,
      v_branch,
      (v_discount ->> 'discount_source')::discount_source,
      (v_discount ->> 'percent')::numeric,
      v_discount ->> 'reason',
      (v_discount ->> 'approver_id')::uuid,
      v_actor,
      (v_discount ->> 'coupon_id')::uuid,
      v_audit_id,
      (v_discount ->> 'member_item_percent')::numeric,
      (v_discount ->> 'member_bundle_percent')::numeric
    );
  end loop;

  -- ── Crew (0132) ───────────────────────────────────────────────────────────
  for v_crew in select * from jsonb_array_elements(coalesce(p_payload -> 'crew', '[]'::jsonb))
  loop
    if v_crew ->> 'client_uuid' is null then
      raise exception 'create_booking: every crew row needs its own client_uuid (Law 8, one per ROW)';
    end if;

    insert into booking_crew_lines (
      client_uuid, booking_id, crew_member_id, name, crew_role, phone,
      day_rate, days, overtime, accommodation, meals, created_by
    )
    values (
      (v_crew ->> 'client_uuid')::uuid,
      v_booking_id,
      (v_crew ->> 'crew_member_id')::uuid,
      v_crew ->> 'name',
      (v_crew ->> 'crew_role')::crew_role,
      v_crew ->> 'phone',
      coalesce((v_crew ->> 'day_rate')::numeric, 0),
      (v_crew ->> 'days')::integer,
      coalesce((v_crew ->> 'overtime')::numeric, 0),
      coalesce((v_crew ->> 'accommodation')::numeric, 0),
      coalesce((v_crew ->> 'meals')::numeric, 0),
      v_actor
    );
    v_crew_count := v_crew_count + 1;
  end loop;

  -- ── Transport (0132) ──────────────────────────────────────────────────────
  if jsonb_typeof(p_payload -> 'transport') = 'object' then
    v_transport := p_payload -> 'transport';
    if v_transport ->> 'client_uuid' is null then
      raise exception 'create_booking: the transport row needs its own client_uuid (Law 8)';
    end if;

    insert into booking_transport (
      client_uuid, booking_id, delivery_charge, fuel_charge,
      vehicle, number_plate, driver_contact, special_instructions, created_by
    )
    values (
      (v_transport ->> 'client_uuid')::uuid,
      v_booking_id,
      coalesce((v_transport ->> 'delivery_charge')::numeric, 0),
      coalesce((v_transport ->> 'fuel_charge')::numeric, 0),
      v_transport ->> 'vehicle',
      v_transport ->> 'number_plate',
      v_transport ->> 'driver_contact',
      v_transport ->> 'special_instructions',
      v_actor
    );
    v_transport_written := true;
  end if;

  return jsonb_build_object(
    'booking_id',        v_booking_id,
    'booking_no',        v_booking_no,
    'stage',             'Quote',
    'line_count',        v_line_count,
    'unit_count',        v_unit_count,
    'crew_lines',        v_crew_count,
    'transport_written', v_transport_written,
    'project_name',      v_project_name,
    'shoot_location',    v_shoot_location,
    'rental_day_start',  v_rental_day_start,
    'parent_booking_id', v_parent_booking_id,
    'replayed',          false
  );
end;
$$;

revoke all on function public.create_booking(jsonb) from public, anon;
grant execute on function public.create_booking(jsonb) to authenticated;

-- RULING 2026-12-20: revert block for 0316 (batch revert-b). Restores the pre-0316 state; the member_* columns are kept (they hold data), everything else created here is dropped and the replaced bodies are restored.
-- REVERT BEGIN
-- REVERT KEEPS column public.booking_discounts.member_item_percent
-- REVERT KEEPS column public.booking_discounts.member_bundle_percent
-- drop trigger if exists trg_booking_discounts_scope_follows_edit on public.booking_discounts;
-- drop function if exists public.booking_discounts_scope_follows_edit();
-- drop trigger if exists trg_invoice_lines_member_discount_del on public.invoice_lines;
-- drop trigger if exists trg_invoice_lines_member_discount_upd on public.invoice_lines;
-- drop trigger if exists trg_invoice_lines_member_discount_ins on public.invoice_lines;
-- drop function if exists public.sync_invoice_member_discount();
--
-- CREATE OR REPLACE FUNCTION public.booking_estimate_total(p_booking_id uuid)
--  RETURNS numeric
--  LANGUAGE plpgsql
--  STABLE SECURITY DEFINER
--  SET search_path TO 'public', 'pg_temp'
-- AS $function$
-- declare
--   v_lines_subtotal numeric(14,2) := 0;
--   v_crew_subtotal numeric(14,2) := 0;
--   v_transport_subtotal numeric(14,2) := 0;
--   v_subtotal numeric(14,2) := 0;
--   v_percent numeric(5,2) := 0;
--   v_vat_rate numeric(5,4) := 0.1300;
--   v_invoice_total numeric(14,2);
--   v_discount numeric(14,2) := 0;
--   v_taxable numeric(14,2) := 0;
--   v_vat numeric(14,2) := 0;
-- begin
--   if p_booking_id is null then return 0; end if;
--   -- An issued/draft non-voided invoice is the authoritative payment ceiling.
--   select i.total_amount into v_invoice_total from public.invoices i
--     where i.booking_id=p_booking_id and i.voided_at is null
--     order by i.created_at desc limit 1;
--   if found then return v_invoice_total; end if;
--   -- A null pinned VAT is a legacy booking: preserve previous 13% behavior.
--   select coalesce(b.vat_rate,0.1300) into v_vat_rate
--     from public.bookings b where b.id=p_booking_id;
--
--   select coalesce(sum(greatest(0, greatest(1, qty) * greatest(1, days) * rate - coalesce(discount_amount, 0))), 0)
--     into v_lines_subtotal
--     from booking_lines
--    where booking_id = p_booking_id
--      and voided_at is null;
--
--   select coalesce(sum(day_rate * greatest(1, days) + coalesce(overtime, 0) + coalesce(accommodation, 0) + coalesce(meals, 0)), 0)
--     into v_crew_subtotal
--     from booking_crew_lines
--    where booking_id = p_booking_id
--      and voided_at is null;
--
--   select coalesce(sum(coalesce(delivery_charge, 0) + coalesce(fuel_charge, 0)), 0)
--     into v_transport_subtotal
--     from booking_transport
--    where booking_id = p_booking_id
--      and (coalesce(delivery_charge, 0) + coalesce(fuel_charge, 0)) > 0;
--
--   v_subtotal := v_lines_subtotal + v_crew_subtotal + v_transport_subtotal;
--
--   select coalesce(sum(percent), 0)
--     into v_percent
--     from booking_discounts
--    where booking_id = p_booking_id;
--
--   if v_percent < 0 or v_percent > 100 then raise exception 'Invalid booking discount %',v_percent; end if;
--   v_discount:=public.invoice_discount_amount(v_subtotal,v_percent);
--   v_taxable:=v_subtotal-v_discount;
--   v_vat:=public.invoice_vat_amount(v_taxable,v_vat_rate);
--
--   return v_taxable + v_vat;
-- end;
-- $function$;
--
-- drop function if exists public.booking_discount_percent_of(uuid, numeric);
-- alter table public.booking_discounts drop constraint if exists booking_discounts_member_scope;
-- comment on column public.booking_discounts.member_item_percent is null;
-- comment on column public.booking_discounts.member_bundle_percent is null;
--
-- create or replace function public.create_booking(p_payload jsonb)
-- returns jsonb
-- language plpgsql
-- set search_path = public, pg_temp
-- as $$
-- declare
--   v_client_uuid     uuid := (p_payload ->> 'client_uuid')::uuid;
--   v_existing_id     uuid;
--   v_existing_no     text;
--   v_existing_stage  text;
--   v_booking_id      uuid;
--   v_booking_no      text;
--   v_actor           uuid := (p_payload ->> 'created_by')::uuid;
--   v_branch          uuid := (p_payload ->> 'branch_id')::uuid;
--   v_lines           jsonb;
--   v_line            jsonb;
--   v_discount        jsonb;
--   v_audit_id        uuid;
--   v_line_count      integer := 0;
--   v_unit_count      integer := 0;
--   v_pending         jsonb;
--   v_next            jsonb;
--   v_parent_key      uuid;
--   v_parent_id       uuid;
--   v_wrote           integer;
--   v_line_id         uuid;
--   v_unit            jsonb;
--   v_asset_product   uuid;
--   v_dupe_assets     integer;
--   v_base_rate       numeric;
--   v_payload_rate    numeric;
--   v_final_rate      numeric;
--   v_rate_overridden boolean;
--   /* 0168 */
--   v_payload_total     numeric;
--   v_payload_breakdown jsonb;
--   v_final_total       numeric;
--   v_line_qty          integer;
--   v_line_days         integer;
--   v_line_discount     numeric;
--   v_computed_total    numeric;
--   /* 0132 */
--   v_crew            jsonb;
--   v_transport       jsonb;
--   v_crew_count      integer := 0;
--   v_transport_written boolean := false;
--   /* 0144 */
--   v_project_type       text := nullif(btrim(p_payload ->> 'project_type'), '');
--   v_project_type_other text := nullif(btrim(p_payload ->> 'project_type_other'), '');
--   /* 0229 */
--   v_project_name       text := nullif(btrim(coalesce(p_payload ->> 'project_name', p_payload ->> 'project', '')), '');
--   v_shoot_location     text := nullif(btrim(coalesce(p_payload ->> 'shoot_location', '')), '');
--   /* 0238 */
--   v_rental_day_start          integer;
--   v_existing_rental_day_start integer;
--   v_setting_val               text;
--   /* T3-30 */
--   v_is_consumable     boolean;
--   /* T3-18 */
--   v_parent_booking_id  uuid := nullif(p_payload ->> 'parent_booking_id', '')::uuid;
--   v_existing_parent_id uuid;
--   /* 0315 (bug-review #5) */
--   v_is_included_part   boolean;
-- begin
--   if v_client_uuid is null then
--     raise exception 'create_booking: client_uuid is required (Law 8 — every write carries one)';
--   end if;
--   if v_actor is null then
--     raise exception 'create_booking: created_by is required; there is no system actor';
--   end if;
--
--   /* 0229 length validation */
--   if length(v_project_name) > 120 then
--     raise exception 'create_booking: project_name must be 120 characters or fewer. Nothing was created.'
--       using errcode = '22026';
--   end if;
--   if length(v_shoot_location) > 120 then
--     raise exception 'create_booking: shoot_location must be 120 characters or fewer. Nothing was created.'
--       using errcode = '22026';
--   end if;
--
--   -- ── 0238: Resolve rental_day_start ───────────────────────────────────────
--   if p_payload ? 'rental_day_start' and (p_payload ->> 'rental_day_start') is not null then
--     v_rental_day_start := (p_payload ->> 'rental_day_start')::integer;
--   else
--     select s.value #>> '{}' into v_setting_val
--       from settings s
--      where s.key = 'operationalDayStart'
--        and (s.location_id = v_branch or s.location_id is null)
--      order by s.location_id nulls last
--      limit 1;
--
--     if v_setting_val is not null and v_setting_val ~ '^([01][0-9]|2[0-3]):(00|15|30|45)$' then
--       v_rental_day_start := split_part(v_setting_val, ':', 1)::integer * 60 + split_part(v_setting_val, ':', 2)::integer;
--     else
--       v_rental_day_start := 360; -- 06:00 default
--     end if;
--   end if;
--
--   if v_rental_day_start is null or v_rental_day_start < 0 or v_rental_day_start >= 1440 or (v_rental_day_start % 15) <> 0 then
--     raise exception 'create_booking: rental_day_start must be between 0 and 1439 in 15-minute increments. Nothing was created.'
--       using errcode = '22026';
--   end if;
--
--   -- ── 0144: Validate project_type ──────────────────────────────────────────
--   if v_project_type is not null and v_project_type not in (
--     'Feature Film',
--     'Documentary',
--     'Commercial / Ad',
--     'Music Video',
--     'Corporate Video',
--     'Wedding / Event',
--     'Short Film',
--     'Television / Series',
--     'Personal / Test Shoot',
--     'Rental House / Sub-rental',
--     'Other'
--   ) then
--     raise exception 'create_booking: project_type "%" is not an allowed value. Nothing was created.', v_project_type;
--   end if;
--   if v_project_type_other is not null and v_project_type <> 'Other' then
--     raise exception 'create_booking: project_type_other is only used with project_type Other. Nothing was created.';
--   end if;
--   if v_project_type = 'Other' and v_project_type_other is null then
--     raise exception 'create_booking: project_type Other requires project_type_other. Nothing was created.';
--   end if;
--
--   -- ── Law 8 replay check, BEFORE anything is written or any counter moves ──
--   select id, booking_no, stage::text, rental_day_start, parent_booking_id
--     into v_existing_id, v_existing_no, v_existing_stage, v_existing_rental_day_start, v_existing_parent_id
--     from bookings
--    where client_uuid = v_client_uuid;
--   if found then
--     return jsonb_build_object(
--       'booking_id',        v_existing_id,
--       'booking_no',        v_existing_no,
--       'stage',             v_existing_stage,
--       'project_name',      v_project_name,
--       'shoot_location',    v_shoot_location,
--       'rental_day_start',  v_existing_rental_day_start,
--       'parent_booking_id', v_existing_parent_id,
--       'replayed',          true
--     );
--   end if;
--
--   -- Mark transaction as inside create_booking so the lines guard admits our writes
--   perform set_config('app.in_create_booking', 'on', true);
--
--   -- Never let money-blind callers override VAT (including selecting 0%).
--   if p_payload ? 'vat_rate' and not coalesce(auth_can_view_money(), false) then
--     raise exception 'GATE:gate.vat.money_blind|Only authorized money-visible staff can select a booking VAT rate'
--       using errcode = '42501';
--   end if;
--
--   -- ── Discount gate for money-blind callers (Law 6) ─────────────────────────
--   if jsonb_array_length(coalesce(p_payload -> 'discounts', '[]'::jsonb)) > 0 and not auth_can_view_money() then
--     raise exception 'GATE:gate.discount.money_blind|Money-blind callers may not apply discounts (Law 6)'
--       using errcode = 'P0001';
--   end if;
--
--   v_booking_no := next_document_number('booking');
--
--   insert into bookings (
--     client_uuid, booking_no, branch_id, client_id, contact_id,
--     project, project_name, shoot_location, project_type, project_type_other, pickup_at, return_at, delivery_type,
--     pickup_location, return_location, quote_expires_at, deposit_required,
--     vat_rate, rental_day_start, parent_booking_id, created_by, updated_by
--   )
--   values (
--     v_client_uuid,
--     v_booking_no,
--     v_branch,
--     (p_payload ->> 'client_id')::uuid,
--     (p_payload ->> 'contact_id')::uuid,
--     coalesce(v_project_name, p_payload ->> 'project'),
--     v_project_name,
--     v_shoot_location,
--     v_project_type,
--     v_project_type_other,
--     (p_payload ->> 'pickup_at')::timestamptz,
--     (p_payload ->> 'return_at')::timestamptz,
--     (p_payload ->> 'delivery_type')::delivery_type,
--     p_payload ->> 'pickup_location',
--     p_payload ->> 'return_location',
--     (p_payload ->> 'quote_expires_at')::timestamptz,
--     coalesce((p_payload ->> 'deposit_required')::numeric, 0),
--     case when p_payload ? 'vat_rate' then (p_payload ->> 'vat_rate')::numeric else null end,
--     v_rental_day_start,
--     v_parent_booking_id,
--     v_actor,
--     v_actor
--   )
--   returning id into v_booking_id;
--
--   -- ── Lines, in dependency order ────────────────────────────────────────────
--   v_lines := coalesce(p_payload -> 'lines', '[]'::jsonb);
--
--   for v_line in select * from jsonb_array_elements(v_lines)
--   loop
--     if v_line ->> 'client_uuid' is null then
--       raise exception 'create_booking: every line needs its own client_uuid (one per ROW, not per action)';
--     end if;
--     if v_line ->> 'days' is null then
--       raise exception 'create_booking: line % has no days; Law 9 requires it stated, not defaulted', v_line ->> 'client_uuid';
--     end if;
--
--     if jsonb_array_length(coalesce(v_line -> 'units', '[]'::jsonb))
--          > coalesce((v_line ->> 'qty')::integer, 1) then
--       raise exception
--         'create_booking: line % carries more units (%) than its qty (%). Nothing was created.',
--         v_line ->> 'client_uuid',
--         jsonb_array_length(v_line -> 'units'),
--         coalesce((v_line ->> 'qty')::integer, 1);
--     end if;
--   end loop;
--
--   select count(*) - count(distinct u ->> 'asset_id')
--     into v_dupe_assets
--     from jsonb_array_elements(v_lines) l,
--          jsonb_array_elements(coalesce(l -> 'units', '[]'::jsonb)) u;
--   if coalesce(v_dupe_assets, 0) > 0 then
--     raise exception 'create_booking: the same asset cannot be assigned to multiple lines. Nothing was created.';
--   end if;
--
--   v_pending := v_lines;
--
--   while jsonb_array_length(v_pending) > 0 loop
--     v_next := '[]'::jsonb;
--     v_wrote := 0;
--
--     for v_line in select * from jsonb_array_elements(v_pending)
--     loop
--       v_parent_key := (v_line ->> 'parent_client_uuid')::uuid;
--
--       if v_parent_key is null then
--         v_parent_id := null;
--       else
--         select id into v_parent_id
--           from booking_lines
--          where client_uuid = v_parent_key
--            and booking_id = v_booking_id;
--
--         if v_parent_id is null then
--           v_next := v_next || jsonb_build_array(v_line);
--           continue;
--         end if;
--       end if;
--
--       -- T3-30: Check consumable tracking mode
--       v_is_consumable := false;
--       if (v_line ->> 'product_id') is not null then
--         select (p.tracking_mode = 'Consumable') into v_is_consumable
--           from products p where p.id = (v_line ->> 'product_id')::uuid;
--         v_is_consumable := coalesce(v_is_consumable, false);
--       end if;
--
--       -- ── S1-7: Line pricing calculation ─────────────────────────────────────
--       -- 0315 (bug-review #5): an included bundle part, or any line linked to a
--       -- parent line, is inside its parent's price. It is never priced on its
--       -- own, whatever rate / line_total / discount_amount the payload carries.
--       v_is_included_part := v_parent_id is not null or coalesce((v_line ->> 'is_included')::boolean, false);
--       if v_is_included_part then
--         v_base_rate := 0;
--       elsif (v_line ->> 'product_id') is not null or (v_line ->> 'bundle_id') is not null then
--         v_base_rate := get_model_daily_rate((v_line ->> 'product_id')::uuid, (v_line ->> 'bundle_id')::uuid);
--       else
--         v_base_rate := coalesce((v_line ->> 'rate')::numeric, 0);
--       end if;
--
--       v_payload_rate := (v_line ->> 'rate')::numeric;
--       v_rate_overridden := false;
--
--       if auth_can_view_money() then
--         if v_payload_rate is not null then
--           v_final_rate := v_payload_rate;
--           if v_base_rate is not null and v_final_rate <> v_base_rate then
--             v_rate_overridden := true;
--           end if;
--         else
--           v_final_rate := coalesce(v_base_rate, 0);
--         end if;
--       else
--         -- Money-blind caller: silently use server price
--         v_final_rate := coalesce(v_base_rate, 0);
--         v_rate_overridden := false;
--
--         if v_payload_rate is not null and v_payload_rate <> v_final_rate then
--           insert into audit_events (
--             id, client_uuid, event_class, category, module, action, severity, status,
--             table_name, record_id, actor_id, branch_id, reason, new_values
--           )
--           values (
--             gen_random_uuid(),
--             gen_random_uuid(),
--             'override',
--             'Rentals',
--             'Rentals',
--             'price.server_applied',
--             'Informational',
--             'Success',
--             'booking_lines',
--             v_booking_id,
--             v_actor,
--             v_branch,
--             'Server-side price applied for money-blind caller (Law 6)',
--             jsonb_build_object(
--               'booking_no',   v_booking_no,
--               'product_id',   v_line ->> 'product_id',
--               'payload_rate', v_payload_rate,
--               'applied_rate', v_final_rate
--             )
--           );
--         end if;
--       end if;
--
--       -- 0315 (bug-review #5): a money-visible caller's payload rate is not kept
--       -- for an included part either.
--       if v_is_included_part then
--         v_final_rate := 0;
--         v_rate_overridden := false;
--       end if;
--
--       -- ── S1-10: Total and breakdown ─────────────────────────────────────────
--       v_payload_total := (v_line ->> 'line_total')::numeric;
--       v_payload_breakdown := v_line -> 'price_breakdown';
--       v_line_qty := coalesce((v_line ->> 'qty')::integer, 1);
--       v_line_days := coalesce((v_line ->> 'days')::integer, 1);
--       v_line_discount := case when v_is_included_part then 0 else coalesce((v_line ->> 'discount_amount')::numeric, 0) end;
--
--       -- T3-30: Consumables do not multiply by days
--       if v_is_consumable then
--         v_computed_total := greatest(0, (v_line_qty * coalesce(v_final_rate, 0)) - v_line_discount);
--       else
--         v_computed_total := greatest(0, (v_line_qty * v_line_days * coalesce(v_final_rate, 0)) - v_line_discount);
--       end if;
--
--       if v_is_included_part then
--         v_final_total := 0;  -- 0315 (bug-review #5): never the payload's line_total
--       elsif auth_can_view_money() and v_payload_total is not null then
--         v_final_total := v_payload_total;
--       else
--         v_final_total := v_computed_total;
--       end if;
--
--       insert into booking_lines (
--         client_uuid, booking_id, line_type, parent_line_id, product_id, bundle_id,
--         description, qty, days, rate, discount_amount, is_included, service_basis,
--         supplier_id, supplier_cost, markup_amount, line_note, sort_order, created_by,
--         rate_overridden, line_total, price_breakdown
--       )
--       values (
--         (v_line ->> 'client_uuid')::uuid,
--         v_booking_id,
--         coalesce((v_line ->> 'line_type')::booking_line_type, 'Equipment'::booking_line_type),
--         v_parent_id,
--         (v_line ->> 'product_id')::uuid,
--         (v_line ->> 'bundle_id')::uuid,
--         v_line ->> 'description',
--         coalesce((v_line ->> 'qty')::integer, 1),
--         case when v_is_consumable then 1 else (v_line ->> 'days')::integer end,
--         v_final_rate,
--         case when auth_can_view_money() and not v_is_included_part then coalesce((v_line ->> 'discount_amount')::numeric, 0) else 0 end,
--         coalesce((v_line ->> 'is_included')::boolean, false),
--         (v_line ->> 'service_basis')::service_basis,
--         (v_line ->> 'supplier_id')::uuid,
--         case when auth_can_view_money() then (v_line ->> 'supplier_cost')::numeric else null end,
--         case when auth_can_view_money() then (v_line ->> 'markup_amount')::numeric else null end,
--         v_line ->> 'line_note',
--         coalesce((v_line ->> 'sort_order')::integer, v_line_count),
--         v_actor,
--         v_rate_overridden,
--         v_final_total,
--         v_payload_breakdown
--       )
--       returning id into v_line_id;
--
--       -- ── D5: creation-time unit assignment ──────────────────────────────────
--       for v_unit in select * from jsonb_array_elements(coalesce(v_line -> 'units', '[]'::jsonb))
--       loop
--         if v_line ->> 'product_id' is not null then
--           select product_id into v_asset_product
--             from product_units
--            where id = (v_unit ->> 'asset_id')::uuid;
--           if v_asset_product is null then
--             raise exception 'create_booking: unit % on line % names no known product_unit',
--               v_unit ->> 'asset_id', v_line ->> 'client_uuid';
--           end if;
--           if v_asset_product <> (v_line ->> 'product_id')::uuid then
--             raise exception
--               'create_booking: unit % belongs to a different product than line %. Nothing was created.',
--               v_unit ->> 'asset_id', v_line ->> 'client_uuid';
--           end if;
--         end if;
--
--         insert into booking_line_units (client_uuid, booking_line_id, asset_id, qty, created_by)
--         values (
--           (v_unit ->> 'client_uuid')::uuid,
--           v_line_id,
--           (v_unit ->> 'asset_id')::uuid,
--           1,
--           v_actor
--         );
--         v_unit_count := v_unit_count + 1;
--       end loop;
--
--       v_line_count := v_line_count + 1;
--       v_wrote := v_wrote + 1;
--     end loop;
--
--     if v_wrote = 0 and jsonb_array_length(v_pending) > 0 then
--       raise exception 'create_booking: cyclic or unresolvable parent_client_uuid in lines payload. Nothing was created.';
--     end if;
--
--     v_pending := v_next;
--   end loop;
--
--   -- ── Discounts ─────────────────────────────────────────────────────────────
--   for v_discount in select * from jsonb_array_elements(coalesce(p_payload -> 'discounts', '[]'::jsonb))
--   loop
--     v_audit_id := gen_random_uuid();
--
--     insert into audit_events (
--       id, client_uuid, event_class, category, module, action, severity, status,
--       table_name, record_id, actor_id, branch_id, reason, new_values
--     )
--     values (
--       v_audit_id,
--       coalesce((v_discount ->> 'audit_client_uuid')::uuid, gen_random_uuid()),
--       'discount',
--       'Rentals',
--       'Rentals',
--       'Create',
--       'Informational',
--       'Success',
--       'booking_discounts',
--       v_booking_id,
--       v_actor,
--       v_branch,
--       v_discount ->> 'reason',
--       jsonb_build_object(
--         'discount_source', v_discount ->> 'discount_source',
--         'percent',         v_discount ->> 'percent',
--         'booking_no',      v_booking_no
--       )
--     );
--
--     insert into booking_discounts (
--       client_uuid, booking_id, branch_id, discount_source, percent,
--       reason, approver_id, applied_by, coupon_id, audit_event_id
--     )
--     values (
--       (v_discount ->> 'client_uuid')::uuid,
--       v_booking_id,
--       v_branch,
--       (v_discount ->> 'discount_source')::discount_source,
--       (v_discount ->> 'percent')::numeric,
--       v_discount ->> 'reason',
--       (v_discount ->> 'approver_id')::uuid,
--       v_actor,
--       (v_discount ->> 'coupon_id')::uuid,
--       v_audit_id
--     );
--   end loop;
--
--   -- ── Crew (0132) ───────────────────────────────────────────────────────────
--   for v_crew in select * from jsonb_array_elements(coalesce(p_payload -> 'crew', '[]'::jsonb))
--   loop
--     if v_crew ->> 'client_uuid' is null then
--       raise exception 'create_booking: every crew row needs its own client_uuid (Law 8, one per ROW)';
--     end if;
--
--     insert into booking_crew_lines (
--       client_uuid, booking_id, crew_member_id, name, crew_role, phone,
--       day_rate, days, overtime, accommodation, meals, created_by
--     )
--     values (
--       (v_crew ->> 'client_uuid')::uuid,
--       v_booking_id,
--       (v_crew ->> 'crew_member_id')::uuid,
--       v_crew ->> 'name',
--       (v_crew ->> 'crew_role')::crew_role,
--       v_crew ->> 'phone',
--       coalesce((v_crew ->> 'day_rate')::numeric, 0),
--       (v_crew ->> 'days')::integer,
--       coalesce((v_crew ->> 'overtime')::numeric, 0),
--       coalesce((v_crew ->> 'accommodation')::numeric, 0),
--       coalesce((v_crew ->> 'meals')::numeric, 0),
--       v_actor
--     );
--     v_crew_count := v_crew_count + 1;
--   end loop;
--
--   -- ── Transport (0132) ──────────────────────────────────────────────────────
--   if jsonb_typeof(p_payload -> 'transport') = 'object' then
--     v_transport := p_payload -> 'transport';
--     if v_transport ->> 'client_uuid' is null then
--       raise exception 'create_booking: the transport row needs its own client_uuid (Law 8)';
--     end if;
--
--     insert into booking_transport (
--       client_uuid, booking_id, delivery_charge, fuel_charge,
--       vehicle, number_plate, driver_contact, special_instructions, created_by
--     )
--     values (
--       (v_transport ->> 'client_uuid')::uuid,
--       v_booking_id,
--       coalesce((v_transport ->> 'delivery_charge')::numeric, 0),
--       coalesce((v_transport ->> 'fuel_charge')::numeric, 0),
--       v_transport ->> 'vehicle',
--       v_transport ->> 'number_plate',
--       v_transport ->> 'driver_contact',
--       v_transport ->> 'special_instructions',
--       v_actor
--     );
--     v_transport_written := true;
--   end if;
--
--   return jsonb_build_object(
--     'booking_id',        v_booking_id,
--     'booking_no',        v_booking_no,
--     'stage',             'Quote',
--     'line_count',        v_line_count,
--     'unit_count',        v_unit_count,
--     'crew_lines',        v_crew_count,
--     'transport_written', v_transport_written,
--     'project_name',      v_project_name,
--     'shoot_location',    v_shoot_location,
--     'rental_day_start',  v_rental_day_start,
--     'parent_booking_id', v_parent_booking_id,
--     'replayed',          false
--   );
-- end;
-- $$;
--
-- revoke all on function public.create_booking(jsonb) from public, anon;
-- grant execute on function public.create_booking(jsonb) to authenticated;
-- REVERT END
commit;
