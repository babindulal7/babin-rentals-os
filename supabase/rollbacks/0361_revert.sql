-- Reverts 0361 (AUD-009): simultaneous payments can lose a balance again, a retried Extend adds its days twice, a rental put
-- back to Quote cannot be confirmed again, and client balances count voided bills. No data is changed; the three number
-- counters stay, because numbers already given out must not be reused.

begin;

drop trigger a00_lock_money_target on public.payments;
drop trigger a00_lock_money_target on public.payment_reversals;
drop trigger a01_lock_money_target on public.deposit_movements;
drop function public.lock_money_target();
drop trigger a01_stage_transition_time on public.booking_stage_transitions;
drop function public.clamp_stage_transition_time();
drop trigger trg_resync_draft_after_subrental on public.booking_lines;
drop function public.resync_draft_after_subrental();
drop policy external_refs_insert on public.external_refs;

create or replace view public.client_directory_v as
 SELECT c.id,
    c.client_code,
    c.name,
    c.phone,
    c.email,
    c.address_line,
    c.city,
    c.district,
    c.country,
    c.status,
    c.client_since,
    c.type_parent,
    c.org_subtype,
    c.pan_vat,
    c.deactivated_at,
    c.created_at,
    c.approved_credit_limit,
    c.payment_terms,
        CASE
            WHEN auth_can_view_money() THEN COALESCE(inv.outstanding_total, 0::numeric)
            ELSE NULL::numeric
        END AS outstanding_amount,
        CASE
            WHEN auth_can_view_money() THEN COALESCE(dep.held_total, 0::numeric)
            ELSE NULL::numeric
        END AS deposit_held_amount,
        CASE
            WHEN auth_can_view_money() THEN COALESCE(pay.paid_total, 0::numeric)
            ELSE NULL::numeric
        END AS total_paid_amount,
    COALESCE(bk.active_count, 0::bigint) AS active_bookings_count,
    COALESCE(bk.total_count, 0::bigint) AS total_bookings_count,
    bk.last_pickup_at,
    ct.full_name AS contact_name,
    ct.designation AS contact_designation,
    ct.phone AS contact_phone,
    mem.level AS membership_level,
    COALESCE(doc.total_count, 0::bigint) AS kyc_docs_count,
    COALESCE(doc.verified_count, 0::bigint) AS kyc_verified_count,
    (EXISTS ( SELECT 1
           FROM client_flags f
          WHERE f.client_id = c.id AND f.flag_type = 'Blocked'::client_flag_type AND f.removed_at IS NULL)) AS is_blocked,
    c.is_staff,
    c.staff_user_id,
    c.reminders_paused,
    c.reminders_paused_reason,
    c.reminders_paused_by,
    c.reminders_paused_at
   FROM clients_v c
     LEFT JOIN LATERAL ( SELECT sum(i.outstanding_amount) AS outstanding_total
           FROM invoices i
          WHERE i.client_id = c.id) inv ON true
     LEFT JOIN LATERAL ( SELECT sum(GREATEST(s.received_amount - s.refunded_amount - s.applied_amount, 0::numeric)) AS held_total
           FROM security_deposits s
          WHERE s.client_id = c.id) dep ON true
     LEFT JOIN LATERAL ( SELECT sum(p.amount) AS paid_total
           FROM payments p
          WHERE p.client_id = c.id AND p.status = 'Received'::payment_status) pay ON true
     LEFT JOIN LATERAL ( SELECT count(*) FILTER (WHERE b.stage <> 'Closed'::booking_stage AND b.cancelled_at IS NULL) AS active_count,
            count(*) AS total_count,
            max(b.pickup_at) AS last_pickup_at
           FROM bookings b
          WHERE b.client_id = c.id) bk ON true
     LEFT JOIN LATERAL ( SELECT k.full_name,
            k.designation,
            k.phone
           FROM client_contacts k
          WHERE k.client_id = c.id AND k.deactivated_at IS NULL
          ORDER BY k.is_primary DESC, k.created_at
         LIMIT 1) ct ON true
     LEFT JOIN LATERAL ( SELECT p.level
           FROM client_memberships m
             JOIN membership_plans p ON p.id = m.plan_id
          WHERE m.client_id = c.id AND m.superseded_at IS NULL
          ORDER BY m.join_date DESC
         LIMIT 1) mem ON true
     LEFT JOIN LATERAL ( SELECT count(*) AS total_count,
            count(*) FILTER (WHERE d.status = 'Verified'::client_document_status) AS verified_count
           FROM client_documents d
          WHERE d.client_id = c.id AND d.archived_at IS NULL) doc ON true
  WHERE auth_is_staff();

CREATE OR REPLACE FUNCTION public.confirm_booking_atomic(p_booking_id uuid, p_actor_id uuid, p_client_uuid uuid, p_occurred_at timestamp with time zone DEFAULT now(), p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_booking         record;
  v_role            text;
  v_line_count      int;
  v_occurred_at     timestamptz;
  v_res_units       int;
  v_res_qty         int;
  v_actor           uuid;
  v_period          tstzrange;
  v_line_rec        record;
  v_free_cap        int;
  v_short_qty       int;
  v_assigned_count  int;
  v_line_period     tstzrange;
begin
  v_role := auth_user_role();
  if v_role not in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse') then
    raise exception 'Permission denied: role % cannot confirm bookings.', v_role
      using errcode = '42501';
  end if;

  v_actor := auth_user_id();
  if v_actor is null or p_actor_id is distinct from v_actor then
    raise exception 'Permission denied: confirmation actor must match the signed-in staff session.'
      using errcode = '42501';
  end if;
  if p_client_uuid is null then
    raise exception 'A confirmation idempotency key is required.';
  end if;

  v_occurred_at := coalesce(p_occurred_at, now());

  -- 1. Lock the booking row for update
  select id, booking_no, branch_id, client_id, stage, cancelled_at, closed_at, project_type, pickup_at, return_at
    into v_booking
    from bookings
   where id = p_booking_id
     for update;

  if not found then
    raise exception 'Booking % not found. Nothing was confirmed.', p_booking_id;
  end if;

  if v_role in ('Coordinator', 'Warehouse')
     and (auth_user_branch_id() is null
          or v_booking.branch_id is distinct from auth_user_branch_id()) then
    raise exception 'Permission denied: booking belongs to another branch.'
      using errcode = '42501';
  end if;

  if v_booking.cancelled_at is not null then
    raise exception '% was cancelled. A cancelled booking cannot be confirmed.', v_booking.booking_no;
  end if;

  if v_booking.closed_at is not null then
    raise exception '% is Closed. A closed booking cannot be confirmed.', v_booking.booking_no;
  end if;

  if v_booking.stage <> 'Quote' then
    if v_booking.stage = 'Booked' then
      return jsonb_build_object(
        'success', true,
        'booking_id', v_booking.id,
        'booking_no', v_booking.booking_no,
        'stage', 'Booked',
        'already_confirmed', true
      );
    end if;
    raise exception 'Confirm moves a booking from Quote to Booked; % is at %. Nothing was confirmed.',
      v_booking.booking_no, v_booking.stage;
  end if;

  if coalesce(trim(v_booking.project_type), '') = '' then
    raise exception 'Select a project type before confirming this rental. % has none recorded.',
      v_booking.booking_no;
  end if;

  -- 2. Verify live lines
  select count(*) into v_line_count
    from booking_lines
   where booking_id = p_booking_id
     and voided_at is null;

  if v_line_count = 0 then
    raise exception '% has no live lines, so there is nothing to commit.', v_booking.booking_no;
  end if;

  v_period := tstzrange(v_booking.pickup_at, v_booking.return_at, '[)');

  -- 3. Deterministically lock affected products
  perform p.id
     from products p
    where p.id in (
      select distinct bl.product_id
        from booking_lines bl
       where bl.booking_id = p_booking_id
         and bl.voided_at is null
         and bl.product_id is not null
    )
    order by p.id
      for update;

  -- 4. Deterministically lock affected units
  perform pu.id
     from product_units pu
    where pu.id in (
      select distinct blu.asset_id
        from booking_line_units blu
        join booking_lines bl on bl.id = blu.booking_line_id
       where bl.booking_id = p_booking_id
         and bl.voided_at is null
         and blu.released_at is null
    )
    order by pu.id
      for update;

  -- 5. Atomically reclaim expired holds for affected products and units
  update inventory_reservations
     set hold_state = 'expired_hold',
         released_at = v_occurred_at,
         released_reason = 'Hold expired automatically prior to confirmation'
   where hold_state = 'active_hold'
     and expires_at <= v_occurred_at
     and released_at is null
     and (
       asset_id in (
         select distinct blu.asset_id
           from booking_line_units blu
           join booking_lines bl on bl.id = blu.booking_line_id
          where bl.booking_id = p_booking_id
            and bl.voided_at is null
            and blu.released_at is null
       )
       or product_id in (
         select distinct bl.product_id
           from booking_lines bl
          where bl.booking_id = p_booking_id
            and bl.voided_at is null
            and bl.product_id is not null
       )
     );

  -- 6. Convert any existing active holds owned by this booking to confirmed
  update inventory_reservations
     set hold_state = 'confirmed',
         expires_at = null
   where booking_id = p_booking_id
     and hold_state = 'active_hold'
     and released_at is null;

  -- 6b. Evaluate available capacity vs demand for overbooking-enabled products
  for v_line_rec in
    select bl.id as line_id,
           bl.product_id,
           bl.qty,
           bl.description,
           coalesce(p.allow_overbooking, false) as allow_overbooking,
           p.tracking_mode,
           p.prep_time_minutes,
           p.cleaning_time_minutes
      from booking_lines bl
      join products p on p.id = bl.product_id
     where bl.booking_id = p_booking_id
       and bl.voided_at is null
       and bl.product_id is not null
     order by bl.id
  loop
    -- 0318 (bug-review #9 follow-up): measure free stock over the same
    -- turnaround-widened window the reservation trigger will write (0252
    -- reservations_follow_stage_transition), not the raw pickup/return.
    v_line_period := public.get_effective_rental_window(
      v_booking.pickup_at, v_booking.return_at,
      v_line_rec.prep_time_minutes, v_line_rec.cleaning_time_minutes);
    v_free_cap := public.get_available_product_capacity(v_line_rec.product_id, v_line_period, p_booking_id);

    if v_line_rec.allow_overbooking then
      if v_line_rec.qty > v_free_cap then
        v_short_qty := v_line_rec.qty - v_free_cap;
        update booking_lines
           set short_quantity = v_short_qty
         where id = v_line_rec.line_id;

        -- If serialised: prune any pre-assigned units exceeding free capacity or colliding
        if v_line_rec.tracking_mode = 'Serialised' then
          select count(*) into v_assigned_count
            from booking_line_units blu
           where blu.booking_line_id = v_line_rec.line_id
             and blu.released_at is null;

          if v_assigned_count > v_free_cap then
            -- 0317 (bug-review #9 follow-up): Law 3 — nothing is deleted. End the
            -- surplus assignments with the 0076 release pair instead; the row
            -- stays as history and 0176's trigger releases any hold it carried.
            update booking_line_units
               set released_at = v_occurred_at,
                   released_by = v_actor
             where id in (
               select id from booking_line_units
                where booking_line_id = v_line_rec.line_id
                  and released_at is null
                order by created_at desc, id desc
                limit (v_assigned_count - v_free_cap)
             );
          end if;
        end if;

        -- Record shortage in booking_at_risk
        insert into public.booking_at_risk (
          client_uuid,
          booking_id,
          booking_no,
          cause,
          product_id,
          product_name,
          resolution_notes,
          raised_by
        ) values (
          gen_random_uuid(),
          p_booking_id,
          v_booking.booking_no,
          'overbooking_shortage',
          v_line_rec.product_id,
          v_line_rec.description,
          format('%s short — sub-rent or swap', v_short_qty),
          v_actor
        );
      else
        update booking_lines
           set short_quantity = 0
         where id = v_line_rec.line_id;
      end if;
    else
      -- allow_overbooking is FALSE: fail closed if capacity is exceeded
      if v_line_rec.qty > v_free_cap then
        raise exception 'Reservation rejected: product "%" would have % units held at once, but stock on hand is %.',
          v_line_rec.description, v_line_rec.qty, v_free_cap;
      end if;

      update booking_lines
         set short_quantity = 0
       where id = v_line_rec.line_id;
    end if;
  end loop;

  -- 7. Insert the stage transition (which invokes triggers to move stage and write reservations)
  insert into booking_stage_transitions
    (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
  values
    (p_client_uuid, p_booking_id, v_booking.branch_id, 'Quote', 'Booked', p_actor_id, v_role, v_occurred_at, p_reason);

  -- Read back counts of reservations committed
  select count(asset_id), coalesce(sum(qty), 0)
    into v_res_units, v_res_qty
    from inventory_reservations
   where booking_id = p_booking_id
     and released_at is null;

  return jsonb_build_object(
    'success', true,
    'booking_id', v_booking.id,
    'booking_no', v_booking.booking_no,
    'client_id', v_booking.client_id,
    'branch_id', v_booking.branch_id,
    'stage', 'Booked',
    'lines', v_line_count,
    'units_reserved', v_res_units,
    'quantity_reserved', v_res_qty
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.issue_invoice(p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_invoice_id   uuid    := (p_payload ->> 'invoice_id')::uuid;
  v_actor        uuid    := nullif(coalesce(p_payload ->> 'issued_by', p_payload ->> 'actor_id', ''), '')::uuid;
  v_issue_date   date    := nullif(coalesce(p_payload ->> 'issue_date', ''), '')::date;
  v_role         system_role;
  v_invoice      invoices%rowtype;
  v_line_count   integer := 0;
  v_invoice_no   text;
  v_terms        text;
  v_term_days    integer := 0;
  v_due_date     date;
  v_new_status   invoice_status;
begin
  -- 1. Role & authorization checks (R-05)
  v_role := auth_user_role();
  if v_role is null or v_role not in ('Owner', 'Admin', 'Manager', 'Accounts') then
    raise exception
      'issue_invoice: this session (%) may not issue an invoice. R-05 gives that to Owner, Admin, Manager and Accounts.',
      coalesce(v_role::text, 'unidentified')
      using errcode = '42501';
  end if;

  if not auth_can_view_money() then
    raise exception
      'issue_invoice: this session cannot read money (Law 6), so it cannot issue an invoice.'
      using errcode = '42501';
  end if;

  if v_invoice_id is null then
    raise exception 'issue_invoice: invoice_id is required.';
  end if;

  -- 2. Verify invoice existence and eligibility — FOR UPDATE locks the row
  select * into v_invoice from invoices where id = v_invoice_id for update;
  if not found then
    raise exception 'issue_invoice: invoice % does not exist.', v_invoice_id;
  end if;

  if v_invoice.voided_at is not null or v_invoice.status = 'Void' then
    raise exception 'issue_invoice: invoice % is voided and cannot be issued.', v_invoice_id;
  end if;

  -- Idempotency (Law 8): If already issued, return existing state
  if v_invoice.invoice_no is not null then
    select count(*) into v_line_count from invoice_lines where invoice_id = v_invoice_id;
    return jsonb_build_object(
      'invoice_id',         v_invoice.id,
      'invoice_no',         v_invoice.invoice_no,
      'status',             v_invoice.status,
      'issue_date',         v_invoice.issue_date,
      'due_date',           v_invoice.due_date,
      'booking_id',         v_invoice.booking_id,
      'client_id',          v_invoice.client_id,
      'line_count',         v_line_count,
      'subtotal',           v_invoice.subtotal,
      'discount_amount',    v_invoice.discount_amount,
      'taxable_amount',     v_invoice.taxable_amount,
      'vat_amount',         v_invoice.vat_amount,
      'total_amount',       v_invoice.total_amount,
      'paid_amount',        v_invoice.paid_amount,
      'outstanding_amount', v_invoice.outstanding_amount
    );
  end if;

  if v_invoice.status <> 'Draft' then
    raise exception
      'issue_invoice: invoice % has status %. Only a Draft can be issued.',
      v_invoice_id, v_invoice.status;
  end if;

  select count(*) into v_line_count from invoice_lines where invoice_id = v_invoice_id;
  if v_line_count = 0 then
    raise exception 'issue_invoice: invoice % has no lines. An empty invoice cannot be issued.', v_invoice_id;
  end if;

  -- 3. Mint invoice number (R-15) — still inside the same transaction/lock
  v_invoice_no := next_document_number('invoice');
  if v_invoice_no is null then
    raise exception 'issue_invoice: next_document_number failed to mint an invoice number.';
  end if;

  -- 4. Date calculation
  v_issue_date := coalesce(v_issue_date, current_date);

  select payment_terms::text into v_terms from clients where id = v_invoice.client_id;
  v_term_days := case coalesce(v_terms, 'Immediate')
                   when '7 days'  then 7
                   when '15 days' then 15
                   when '30 days' then 30
                   else 0
                 end;
  v_due_date := v_issue_date + v_term_days;

  -- 5. Determine status
  if v_invoice.outstanding_amount = 0 and v_invoice.total_amount > 0 then
    v_new_status := 'Paid'::invoice_status;
  elsif v_invoice.paid_amount > 0 then
    v_new_status := 'Partially Paid'::invoice_status;
  else
    v_new_status := 'Sent'::invoice_status;
  end if;

  -- 6. Update the invoice row
  update invoices
     set invoice_no = v_invoice_no,
         issue_date = v_issue_date,
         due_date   = coalesce(v_due_date, due_date),
         status     = v_new_status,
         updated_at = now(),
         updated_by = coalesce(v_actor, v_invoice.updated_by)
   where id = v_invoice_id;

  -- 7. Read back updated invoice
  select * into v_invoice from invoices where id = v_invoice_id;

  return jsonb_build_object(
    'invoice_id',         v_invoice.id,
    'invoice_no',         v_invoice.invoice_no,
    'status',             v_invoice.status,
    'issue_date',         v_invoice.issue_date,
    'due_date',           v_invoice.due_date,
    'booking_id',         v_invoice.booking_id,
    'client_id',          v_invoice.client_id,
    'line_count',         v_line_count,
    'subtotal',           v_invoice.subtotal,
    'discount_amount',    v_invoice.discount_amount,
    'taxable_amount',     v_invoice.taxable_amount,
    'vat_amount',         v_invoice.vat_amount,
    'total_amount',       v_invoice.total_amount,
    'paid_amount',        v_invoice.paid_amount,
    'outstanding_amount', v_invoice.outstanding_amount
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_draft_invoice_on_confirm()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_booking_id    uuid;
  v_invoice_id    uuid;
  v_client_uuid   uuid;
  v_line_count    integer := 0;
  v_written       integer;
  v_booking       bookings%rowtype;
  v_discount_pct  numeric := 0;
  v_vat_rate      numeric(5,4);
  v_due_date      date;
  v_terms         text;
  v_term_days     integer := 0;
  v_namespace     uuid := '6ba7b810-9dad-11d1-80b4-00c04fd430c8'::uuid; -- DNS namespace for uuid5
begin
  -- Only fire on Quote -> Booked transition
  if OLD.stage = 'Quote' and NEW.stage = 'Booked' then
    v_booking_id := NEW.id;

    -- Read booking for client_uuid and other fields
    select * into v_booking from bookings where id = v_booking_id;
    if not found then
      raise exception 'create_draft_invoice_on_confirm: booking % not found.', v_booking_id;
    end if;

    -- Get discount_percent from booking_discounts (sum of percent)
    select coalesce(sum(percent), 0) into v_discount_pct
      from public.booking_discounts where booking_id = v_booking_id;

    -- Get vat_rate from bookings (pinned at booking creation)
    select vat_rate into v_vat_rate from public.bookings where id = v_booking_id;

    -- Calculate due_date from client's payment_terms (same as create_invoice)
    select payment_terms::text into v_terms from clients where id = v_booking.client_id;
    v_term_days := case coalesce(v_terms, 'Immediate')
                     when '7 days'  then 7
                     when '15 days' then 15
                     when '30 days' then 30
                     else 0
                   end;
    v_due_date := current_date + v_term_days;

    -- Deterministic Law 8 key: md5-based UUID (uuid5 equivalent without uuid-ossp)
    -- uuid_generate_v5(namespace, name) = uuid_from_md5(md5(namespace || name))
    v_client_uuid := (md5(v_namespace::text || v_booking_id::text))::uuid;

    -- Create the invoice row (status = Draft, no number)
    -- Use ON CONFLICT on client_uuid to handle retries (Law 8 idempotency)
    insert into invoices (
      client_uuid, booking_id, client_id, branch_id,
      discount_percent, vat_rate, due_date,
      status, created_by, updated_by
    ) values (
      v_client_uuid,
      v_booking_id,
      v_booking.client_id,
      v_booking.branch_id,
      v_discount_pct,
      coalesce(v_vat_rate, 0.1300),
      v_due_date,
      'Draft'::invoice_status,
      NEW.updated_by,
      NEW.updated_by
    ) on conflict (client_uuid) do nothing
    returning id into v_invoice_id;

    -- If conflict (retry), fetch the existing invoice
    if v_invoice_id is null then
      select id into v_invoice_id from invoices where client_uuid = v_client_uuid;
    end if;

    -- Re-sync the lines (this will populate invoice_lines with the correct arithmetic)
    perform public.resync_draft_invoice(v_booking_id);

    -- Audit
    insert into audit_events (
      client_uuid,
      event_class,
      module,
      category,
      action,
      severity,
      status,
      table_name,
      record_id,
      actor_id,
      actor_role,
      branch_id,
      old_values,
      new_values,
      reason
    ) values (
      v_client_uuid,
      'money movement',
      'Finance',
      'Finance',
      'Create',
      'Informational',
      'Success',
      'invoices',
      v_invoice_id,
      NEW.updated_by,
      (select primary_role from users where id = NEW.updated_by),
      v_booking.branch_id,
      '{}',
      jsonb_build_object(
        'invoice_id', v_invoice_id,
        'booking_id', v_booking_id,
        'status', 'Draft'
      ),
      'Draft invoice created on Confirm (W15)'
    );
  end if;

  return NEW;
end;
$function$;

CREATE OR REPLACE FUNCTION public.extend_booking(p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_booking_id    uuid := (p_payload ->> 'booking_id')::uuid;
  v_days          integer := coalesce((p_payload ->> 'days')::integer, (p_payload ->> 'extension_days')::integer, 0);
  v_reason        text := btrim(coalesce(p_payload ->> 'reason', ''));
  v_actor         uuid;
  v_claimed_actor uuid := nullif(p_payload ->> 'actor_id', '')::uuid;
  v_claimed_by    uuid := nullif(p_payload ->> 'extended_by', '')::uuid;
  v_role          system_role;
  v_booking       bookings%rowtype;
  v_now           timestamptz := now();
  v_old_return    timestamptz;
  v_new_return    timestamptz;
  v_client_uuid   uuid := nullif(coalesce(p_payload ->> 'client_uuid', ''), '')::uuid;
  v_resync        jsonb;
  v_clash         record;
  v_decision_id   uuid;
  v_decision      text;
  v_used_pairs    uuid[] := '{}';
begin
  if v_booking_id is null then
    raise exception 'extend_booking: booking_id is required.';
  end if;

  if v_days < 1 then
    raise exception 'extend_booking: extension days must be at least 1 (got %).', v_days;
  end if;

  if char_length(v_reason) < 10 then
    raise exception
      'extend_booking: extension reason must be at least 10 characters (got % characters). State why the booking is being extended.',
      char_length(v_reason);
  end if;

  -- 1. Read booking
  select * into v_booking from bookings where id = v_booking_id;
  if not found then
    raise exception 'extend_booking: booking % does not exist.', v_booking_id;
  end if;

  if v_booking.cancelled_at is not null then
    raise exception 'extend_booking: booking % is cancelled and cannot be extended.', v_booking.booking_no;
  end if;

  if v_booking.closed_at is not null or v_booking.stage = 'Closed' then
    raise exception 'extend_booking: booking % is Closed and cannot be extended.', v_booking.booking_no;
  end if;

  if v_booking.stage = 'Returned' then
    raise exception 'extend_booking: booking % has already Returned and cannot be extended.', v_booking.booking_no;
  end if;

  if v_booking.stage not in ('Quote', 'Booked', 'Packed', 'On Rent') then
    raise exception 'extend_booking: booking % is at stage % and cannot be extended.', v_booking.booking_no, v_booking.stage;
  end if;

  -- 2. Role validation (C+: Coordinator, Manager, Admin, Owner)
  v_role := auth_user_role();
  if v_role is null or v_role not in ('Owner', 'Admin', 'Manager', 'Coordinator') then
    raise exception
      'extend_booking: this session (%) may not extend a booking. Coordinator, Manager, Admin and Owner only.',
      coalesce(v_role::text, 'unidentified')
      using errcode = '42501';
  end if;

  -- 3. Resolve actor
  v_actor := auth_user_id();
  if v_actor is null then
    raise exception 'extend_booking: an authenticated staff user is required.'
      using errcode = '42501';
  end if;
  if (v_claimed_actor is not null and v_claimed_actor is distinct from v_actor)
     or (v_claimed_by is not null and v_claimed_by is distinct from v_actor) then
    raise exception 'extend_booking: supplied actor does not match the authenticated session.'
      using errcode = '42501';
  end if;

  if v_role = 'Coordinator'
     and (auth_user_branch_id() is null
          or v_booking.branch_id is distinct from auth_user_branch_id()) then
    raise exception 'extend_booking: booking belongs to another branch.'
      using errcode = '42501';
  end if;

  -- 4. Calculate new return timestamp
  v_old_return := v_booking.return_at;
  v_new_return := v_old_return + (v_days || ' days')::interval;

  -- 5. T3-29: Check for reservation clashes on physical units
  for v_clash in
    select r.id as res_id, r.booking_id as next_booking_id, b.booking_no as next_booking_no,
           r.asset_id, r.product_id, p.name as product_name, a.asset_tag
    from inventory_reservations r
    join bookings b on b.id = r.booking_id
    left join products p on p.id = r.product_id
    left join product_units a on a.id = r.asset_id
    where r.booking_id <> v_booking_id
      and r.released_at is null
      and r.asset_id is not null
      and r.asset_id in (
        select asset_id from inventory_reservations
        where booking_id = v_booking_id and released_at is null and asset_id is not null
      )
      and r.period && tstzrange(v_old_return, v_new_return, '[)')
  loop
    -- Look for approved manager decision
    -- RULING 2026-12-22 (R-1222.12): one Manager decision for each clashing booking covers all of
    -- that booking's clashing units. The decision must name the clashing booking; a decision for
    -- another booking (or one naming none) no longer clears this clash. Decisions stay unapplied
    -- until the loop ends, so the second unit of the same booking finds the same decision.
    v_decision_id := null;
    v_decision := null;
    select id, decision into v_decision_id, v_decision
    from public.extension_clash_decisions
    where booking_id = v_booking_id
      and conflicting_booking_id = v_clash.next_booking_id
      and days = v_days
      and decision in ('move_next_booking', 'mark_at_risk')
      and not applied
    order by decided_at desc
    limit 1;

    if v_decision_id is null then
      raise exception 'GATE:gate.extend.clash|Extension creates an equipment clash with booking % (no_double_booking) and requires an Owner, Admin, or Manager decision.', v_clash.next_booking_no
        using errcode = 'P0001';
    end if;

    if v_decision = 'mark_at_risk' then
      -- Mark the conflicting upcoming booking at risk
      insert into public.booking_at_risk (
        client_uuid, booking_id, booking_no, cause,
        clashing_booking_id, clashing_booking_no,
        product_id, product_name, asset_id, asset_tag,
        raised_by
      ) values (
        gen_random_uuid(), v_clash.next_booking_id, v_clash.next_booking_no, 'extension_clash',
        v_booking.id, v_booking.booking_no,
        v_clash.product_id, v_clash.product_name, v_clash.asset_id, v_clash.asset_tag,
        v_actor
      );

      -- Release conflicting unit hold on next booking so extension can proceed without GiST exclusion failure
      update inventory_reservations
         set released_at = v_now,
             released_reason = 'Released due to extension clash; marked At Risk'
       where id = v_clash.res_id;
    elsif v_decision = 'move_next_booking' then
      update inventory_reservations
         set released_at = v_now,
             released_reason = 'Released due to extension clash; moved to similar or sub-rent'
       where id = v_clash.res_id;
    end if;

    if not (v_clash.next_booking_id = any(v_used_pairs)) then
      v_used_pairs := v_used_pairs || v_clash.next_booking_id;
    end if;
  end loop;

  -- Consume every open decision for each clashing booking used above (duplicates included), so no
  -- leftover row can clear a later extension without a fresh Manager decision.
  if array_length(v_used_pairs, 1) is not null then
    update public.extension_clash_decisions
       set applied = true
     where booking_id = v_booking_id
       and conflicting_booking_id = any(v_used_pairs)
       and days = v_days
       and not applied;
  end if;

  -- 6. Update bookings.return_at
  update bookings
     set return_at = v_new_return,
         updated_at = v_now
   where id = v_booking_id;

  -- 7. Update booking_lines days
  update booking_lines
     set days = days + v_days,
         updated_at = v_now
   where booking_id = v_booking_id
     and voided_at is null
     and days is not null;

  -- 8. Update inventory_reservations
  update inventory_reservations
     set period = tstzrange(lower(period), v_new_return, '[)')
   where booking_id = v_booking_id
     and released_at is null;

  -- 9. Invoice resync if draft exists
  if exists (select 1 from invoices where booking_id = v_booking_id and status = 'Draft') then
    v_resync := public.resync_draft_invoice(v_booking_id);
  end if;

  -- 10. Audit log
  insert into audit_events (
    client_uuid,
    event_class,
    module,
    category,
    action,
    severity,
    status,
    table_name,
    record_id,
    actor_id,
    actor_role,
    branch_id,
    old_values,
    new_values,
    reason
  ) values (
    coalesce(v_client_uuid, gen_random_uuid()),
    'status change',
    'Rentals',
    'Rentals',
    'Update',
    'Informational',
    'Success',
    'bookings',
    v_booking_id,
    v_actor,
    v_role,
    v_booking.branch_id,
    jsonb_build_object(
      'return_at', v_old_return
    ),
    jsonb_build_object(
      'return_at', v_new_return,
      'days_added', v_days,
      'reason', v_reason,
      'clash_decision', v_decision
    ),
    v_reason
  );

  return jsonb_build_object(
    'success', true,
    'booking_id', v_booking_id,
    'booking_no', v_booking.booking_no,
    'old_return_at', v_old_return,
    'new_return_at', v_new_return,
    'days_added', v_days,
    'clash_decision', v_decision,
    'invoice_resync', v_resync
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_booking(p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.record_extension_clash_decision(p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_booking_id    uuid := (p_payload ->> 'booking_id')::uuid;
  v_other_id      uuid := nullif(p_payload ->> 'conflicting_booking_id', '')::uuid;
  v_days          integer := (p_payload ->> 'days')::integer;
  v_decision      text := p_payload ->> 'decision';
  v_reason        text := btrim(coalesce(p_payload ->> 'reason', ''));
  v_client_uuid   uuid := nullif(p_payload ->> 'client_uuid', '')::uuid;
  v_role          system_role;
  v_actor         uuid;
  v_decision_id   uuid;
begin
  if v_booking_id is null then
    raise exception 'record_extension_clash_decision: booking_id is required.';
  end if;
  if v_days is null or v_days < 1 then
    raise exception 'record_extension_clash_decision: days must be at least 1.';
  end if;
  if v_decision not in ('move_next_booking', 'mark_at_risk', 'refuse') then
    raise exception 'record_extension_clash_decision: invalid decision "%".', v_decision;
  end if;
  if char_length(v_reason) < 10 then
    raise exception 'record_extension_clash_decision: reason must be at least 10 characters.';
  end if;

  v_role := auth_user_role();
  if v_role not in ('Owner', 'Admin', 'Manager') then
    raise exception 'record_extension_clash_decision: Owner, Admin, or Manager only (B41).'
      using errcode = '42501';
  end if;

  v_actor := auth_user_id();

  -- RULING 2026-12-22 (R-1222.12): one decision per clashing booking. The screen records one row
  -- per clashing booking with the same client_uuid, so a replay is matched on the pair (Law 8).
  if v_client_uuid is not null then
    select id into v_decision_id
      from public.extension_clash_decisions
     where client_uuid = v_client_uuid
       and booking_id = v_booking_id
       and conflicting_booking_id is not distinct from v_other_id
     limit 1;
    if v_decision_id is not null then
      return jsonb_build_object(
        'success', true,
        'decision_id', v_decision_id,
        'decision', v_decision,
        'days', v_days,
        'booking_id', v_booking_id,
        'replayed', true
      );
    end if;
  end if;

  insert into public.extension_clash_decisions (
    client_uuid, booking_id, conflicting_booking_id, days, decision, reason, decided_by
  ) values (
    coalesce(v_client_uuid, gen_random_uuid()), v_booking_id, v_other_id, v_days, v_decision, v_reason, v_actor
  ) returning id into v_decision_id;

  return jsonb_build_object(
    'success', true,
    'decision_id', v_decision_id,
    'decision', v_decision,
    'days', v_days,
    'booking_id', v_booking_id
  );
end;
$function$;

commit;
