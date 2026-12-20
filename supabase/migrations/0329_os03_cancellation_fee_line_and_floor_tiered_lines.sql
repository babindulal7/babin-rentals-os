-- =============================================================================
-- 0329_os03_cancellation_fee_line_and_floor_tiered_lines.sql — 21 Dec 2026
-- OS-03 money rules, batch 2: Babin's answers to O-87 and O-88 ("Use both suggestions", 20 Dec 2026
-- 22:06 UTC; recorded in docs/release/duet/09_OWNER_DECISIONS.md and RULINGS-2026-12-21.md).
--
-- 1. O-87 (a), R-1221.1: a cancellation fee is billed. cancel_booking_with_fee(jsonb) cancels the
--    booking through cancel_booking (unchanged) and, in the same transaction, turns the booking's
--    Draft invoice into one "Cancellation fee" Services line at the booking's VAT rate. The Draft's
--    rental lines are regenerable working lines (resync_draft_invoice deletes and rewrites them the
--    same way), so they are replaced, not edited. Payments are untouched (Law 4); the existing payment
--    and refund steps settle any advance.
--    - No Draft and no live invoice: a Draft invoice is created for the fee.
--    - A live issued invoice (Sent, Partially Paid, Paid, Overdue): refused. Void it first, then cancel
--      with the fee; the void makes the credit note (R-1219.16).
--    - Fee 0 or absent: plain cancel_booking, no invoice change.
--    Why a new function and not a cancel_booking edit: 20261125150654_cancellation_branch_boundary.sql
--    defines cancel_booking and sorts after every 03xx file, so a from-scratch build would overwrite an
--    03xx redefinition. Calling cancel_booking keeps one cancel path.
--
-- 2. O-88 (b), R-1221.2: floor staff (Warehouse, Technician, Driver) may not put a product that has a
--    pricing structure or pricing ruleset on a booking line. The desk books it, because create_booking
--    prices a money-blind caller's line at the daily rate and has no copy of the structure engine
--    (0160/0168). Trigger on booking_lines, so every write path is covered. Porting the engine into the
--    database stays the pre-launch fix (O-88 (a)).
--
-- FORWARD-ONLY. Not applied to any project (N-5). Apply after 0328.
-- REVERT (one statement each, B-6):
--   drop function if exists public.cancel_booking_with_fee(jsonb);
--   drop trigger if exists trg_floor_tiered_product_line on public.booking_lines;
--   drop function if exists public.reject_floor_tiered_product_line();
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. O-87 (a): cancellation fee line
-- -----------------------------------------------------------------------------
-- RULING 2026-12-21 (R-1221.1, O-87 (a)): a cancellation fee becomes one VAT-bearing "Cancellation fee" line on the booking's Draft invoice.
create or replace function public.cancel_booking_with_fee(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking_id  uuid := nullif(coalesce(p_payload ->> 'booking_id', ''), '')::uuid;
  v_fee_text    text := nullif(btrim(coalesce(p_payload ->> 'cancellation_fee_paisa', '')), '');
  v_fee_paisa   bigint;
  v_fee         numeric(14,2);
  v_override    text := nullif(btrim(coalesce(p_payload ->> 'fee_override_reason', '')), '');
  v_result      jsonb;
  v_booking     bookings%rowtype;
  v_invoice_id  uuid;
  v_live_no     text;
  v_live_status text;
  v_actor       uuid;
  v_role        system_role;
  v_terms       text;
  v_due_date    date;
begin
  if v_booking_id is null then
    raise exception 'cancel_booking_with_fee: booking_id is required.';
  end if;

  if v_fee_text is not null then
    if v_fee_text !~ '^[0-9]{1,15}$' then
      raise exception 'GATE:gate.cancel.fee_invalid|The cancellation fee must be a whole number of paisa, zero or more.'
        using errcode = '22023';
    end if;
    v_fee_paisa := v_fee_text::bigint;
  end if;

  -- The cancel itself: role, branch, stage and reason checks all live in cancel_booking.
  v_result := public.cancel_booking(p_payload);

  if v_fee_paisa is null or v_fee_paisa = 0 then
    return v_result || jsonb_build_object('cancellation_fee_paisa', coalesce(v_fee_paisa, 0), 'fee_invoice_id', null);
  end if;

  v_fee := round(v_fee_paisa::numeric / 100, 2);
  v_actor := auth_user_id();
  v_role := auth_user_role();
  select * into v_booking from bookings where id = v_booking_id;

  -- A live issued invoice keeps its lines (Law 5 / R-1219.15): void it first.
  select i.invoice_no, i.status::text into v_live_no, v_live_status
    from invoices i
   where i.booking_id = v_booking_id
     and i.status not in ('Draft', 'Void')
   order by i.created_at desc
   limit 1;
  if v_live_status is not null then
    raise exception 'GATE:gate.cancel.fee_needs_draft|Invoice % is already issued (%). Void it first, then cancel with the fee.',
      coalesce(v_live_no, '(no number)'), v_live_status
      using errcode = 'P0001';
  end if;

  select i.id into v_invoice_id
    from invoices i
   where i.booking_id = v_booking_id
     and i.status = 'Draft'
     and i.invoice_no is null
   order by i.created_at desc
   limit 1
   for update;

  if v_invoice_id is null then
    -- Due date from the client's payment terms, as create_invoice and create_draft_invoice_on_confirm do
    -- (review F-11: due_date is NOT NULL).
    select payment_terms::text into v_terms from clients where id = v_booking.client_id;
    v_due_date := current_date + case coalesce(v_terms, 'Immediate')
                                   when '7 days'  then 7
                                   when '15 days' then 15
                                   when '30 days' then 30
                                   else 0
                                 end;
    insert into invoices (
      client_uuid, booking_id, client_id, branch_id,
      discount_percent, vat_rate, due_date, status, created_by, updated_by
    ) values (
      gen_random_uuid(), v_booking_id, v_booking.client_id, v_booking.branch_id,
      0, coalesce(v_booking.vat_rate, 0.1300), v_due_date, 'Draft'::invoice_status, v_actor, v_actor
    )
    returning id into v_invoice_id;
  end if;

  -- Replace the regenerable Draft lines (as resync_draft_invoice does), unlinking charges first.
  update charges set invoice_line_id = null
   where invoice_line_id in (select id from invoice_lines where invoice_id = v_invoice_id);
  delete from invoice_lines where invoice_id = v_invoice_id;

  insert into invoice_lines (
    client_uuid, invoice_id, line_kind, description,
    quantity, days, unit_rate, line_total, discount_percent, sort_order
  ) values (
    gen_random_uuid(), v_invoice_id, 'Services'::line_kind, 'Cancellation fee',
    1, 1, v_fee, v_fee, 0, 0
  );

  -- The fee carries no booking discount (a membership trigger may have re-pinned one on insert) and
  -- the booking's VAT rate (R-24.8: a taxable service).
  update invoices
     set discount_percent = 0,
         vat_rate         = coalesce(v_booking.vat_rate, 0.1300),
         updated_at       = now(),
         updated_by       = v_actor
   where id = v_invoice_id;

  insert into audit_events (
    client_uuid, event_class, category, module, action, severity, status,
    table_name, record_id, actor_id, actor_role, branch_id, old_values, new_values, reason
  ) values (
    gen_random_uuid(), 'money movement', 'Finance', 'Finance', 'Update', 'Informational', 'Success',
    'invoices', v_invoice_id, v_actor, v_role, v_booking.branch_id,
    null,
    jsonb_build_object('booking_id', v_booking_id, 'cancellation_fee_paisa', v_fee_paisa,
                       'fee_override_reason', v_override),
    'Cancellation fee billed on the Draft invoice (O-87 (a))'
  );

  return v_result || jsonb_build_object('cancellation_fee_paisa', v_fee_paisa, 'fee_invoice_id', v_invoice_id);
end;
$$;

comment on function public.cancel_booking_with_fee(jsonb) is
  '0329 (O-87 (a), R-1221.1): cancel_booking, then one VAT-bearing "Cancellation fee" Services line replaces the booking''s Draft invoice lines. Refuses when an issued invoice is live (void it first).';

revoke all on function public.cancel_booking_with_fee(jsonb) from public, anon;
grant execute on function public.cancel_booking_with_fee(jsonb) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. O-88 (b): floor staff do not book products with pricing structures or rules
-- -----------------------------------------------------------------------------
-- RULING 2026-12-21 (R-1221.2, O-88 (b)): Warehouse, Technician and Driver may not book a product priced by a structure or ruleset; the desk books it.
create or replace function public.reject_floor_tiered_product_line()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if NEW.product_id is null then
    return NEW;
  end if;
  if tg_op = 'UPDATE' and NEW.product_id is not distinct from OLD.product_id then
    return NEW;
  end if;
  if coalesce(auth_user_role()::text, '') not in ('Warehouse', 'Technician', 'Driver') then
    return NEW;
  end if;
  if exists (
    select 1 from products p
     where p.id = NEW.product_id
       and (p.pricing_structure_id is not null or p.pricing_ruleset_id is not null)
  ) then
    raise exception 'GATE:gate.booking.tiered_needs_desk|This item has tiered pricing, so the booking desk books it. Ask a Coordinator or Manager to add it.'
      using errcode = 'P0001';
  end if;
  return NEW;
end;
$$;

comment on function public.reject_floor_tiered_product_line() is
  '0329 (O-88 (b), R-1221.2): Warehouse, Technician and Driver may not add a booking line for a product with a pricing structure or ruleset; create_booking cannot price it for them.';

revoke all on function public.reject_floor_tiered_product_line() from public, anon, authenticated;

drop trigger if exists trg_floor_tiered_product_line on public.booking_lines;
create trigger trg_floor_tiered_product_line
  before insert or update of product_id on public.booking_lines
  for each row execute function public.reject_floor_tiered_product_line();

-- -----------------------------------------------------------------------------
-- Post-conditions
-- -----------------------------------------------------------------------------
do $post$
begin
  if to_regprocedure('public.cancel_booking_with_fee(jsonb)') is null then
    raise exception '0329 POST-CONDITION FAILED: cancel_booking_with_fee(jsonb) is missing';
  end if;
  if has_function_privilege('anon', 'public.cancel_booking_with_fee(jsonb)', 'execute') then
    raise exception '0329 POST-CONDITION FAILED: anon may execute cancel_booking_with_fee';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_floor_tiered_product_line'
                   and tgrelid = 'public.booking_lines'::regclass) then
    raise exception '0329 POST-CONDITION FAILED: trg_floor_tiered_product_line is missing';
  end if;
end
$post$;

commit;
