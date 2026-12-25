begin;

-- Revert for 0349_payment_integrity_and_identity.sql (AGB-08..AGB-14, AGB-16).
-- Restores, exactly as the earlier migrations left them: allocate_payment_intent (0259),
-- recompute_invoice_payment_state (0254), invoice_paid_net (0098), sync_payment_to_invoice and
-- sync_reversal_to_invoice (0087), auth_client_id (0330), record_online_payment_refund (0260) and
-- void_invoice (0150); drops the triggers, helper functions and the payment_intents unique index 0349
-- added. No data is changed: invoice paid/outstanding figures that 0349's backfill recomputed keep
-- their values until the next payment event recomputes them under the old rule.

drop trigger if exists trg_invoice_counts_unattached_advances on public.invoices;
drop function if exists public.invoice_counts_unattached_advances();
drop trigger if exists trg_draft_invoice_counts_prior_advances on public.bookings;
drop function if exists public.booking_confirm_counts_unattached_advances();
drop trigger if exists trg_payment_reversal_actor_is_session on public.payment_reversals;
drop function if exists public.payment_reversal_actor_is_session();
drop trigger if exists trg_audit_payment_reversals on public.payment_reversals;
drop function if exists public.log_payment_reversal_audit();
drop trigger if exists trg_payment_received_by_is_session on public.payments;
drop function if exists public.payment_received_by_is_session();
drop index if exists public.payment_intents_provider_ref_once;

CREATE OR REPLACE FUNCTION public.allocate_payment_intent(p_intent_id uuid, p_provider_ref text, p_provider_response jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_intent public.payment_intents;
  v_booking public.bookings;
  v_invoice_id uuid;
  v_payment_id uuid;
  v_payment_no text;
  v_received_by uuid;
  v_duplicate_ref record;
begin
  if p_intent_id is null then
    raise exception 'GATE:gate.payment.missing_intent_id|Payment intent ID is required.';
  end if;

  select * into v_intent
    from public.payment_intents
   where id = p_intent_id
     for update;

  if not found then
    raise exception 'GATE:gate.payment.intent_not_found|Payment intent not found.';
  end if;

  -- Replay guard 1: if already allocated, return idempotent success
  if v_intent.status = 'allocated' and v_intent.payment_id is not null then
    return jsonb_build_object(
      'success', true,
      'intent_id', v_intent.id,
      'payment_id', v_intent.payment_id,
      'status', 'allocated',
      'already_allocated', true
    );
  end if;

  -- Replay guard 2: if already paid (e.g. unconfirmed request), return idempotent state
  if v_intent.status = 'paid' and v_intent.booking_id is null then
    return jsonb_build_object(
      'success', true,
      'intent_id', v_intent.id,
      'payment_id', null,
      'status', 'paid',
      'already_paid', true
    );
  end if;

  -- Expiry check
  if now() > v_intent.expires_at then
    update public.payment_intents set status = 'expired', updated_at = now() where id = v_intent.id;
    raise exception 'GATE:gate.payment.intent_expired|Payment intent has expired.';
  end if;

  -- Inactive check: refuse expired or failed intents
  if v_intent.status not in ('pending', 'paid') then
    raise exception 'GATE:gate.payment.intent_inactive|Payment intent is %.', v_intent.status;
  end if;

  -- Guard against reused provider_ref across different intents
  if p_provider_ref is not null and trim(p_provider_ref) <> '' then
    select id into v_duplicate_ref
      from public.payment_intents
     where provider = v_intent.provider
       and provider_ref = trim(p_provider_ref)
       and id <> v_intent.id
     limit 1;

    if found then
      raise exception 'GATE:gate.payment.provider_ref_reused|Provider reference has already been used for another intent.';
    end if;
  end if;

  -- Mark intent paid
  update public.payment_intents set
    status = 'paid',
    paid_at = coalesce(paid_at, now()),
    provider_ref = trim(p_provider_ref),
    provider_response = p_provider_response,
    updated_at = now()
  where id = v_intent.id;

  -- If linked to a confirmed booking, allocate to immutable payments row immediately
  if v_intent.booking_id is not null then
    select * into v_booking
      from public.bookings
     where id = v_intent.booking_id;

    if found and v_booking.stage::text not in ('Cancelled', 'Closed') then
      -- Pick latest non-void invoice if any
      select id into v_invoice_id
        from public.invoices
       where booking_id = v_intent.booking_id
         and status <> 'Void'
       order by created_at desc
       limit 1;

      -- Resolve received_by user
      select id into v_received_by
        from public.users
       where primary_role in ('Owner', 'Admin', 'Manager')
       order by created_at asc
       limit 1;

      if v_received_by is null then
        select id into v_received_by from public.users order by created_at asc limit 1;
      end if;

      v_payment_id := gen_random_uuid();
      v_payment_no := public.next_document_number('payment');

      insert into public.payments (
        id,
        client_uuid,
        payment_no,
        booking_id,
        invoice_id,
        client_id,
        branch_id,
        amount,
        payment_type,
        status,
        payment_date,
        transaction_ref,
        notes,
        received_by
      ) values (
        v_payment_id,
        gen_random_uuid(),
        v_payment_no,
        v_intent.booking_id,
        v_invoice_id,
        v_booking.client_id,
        v_booking.branch_id,
        (v_intent.amount_paisa::numeric / 100.0),
        'Advance Payment',
        'Received',
        now(),
        trim(p_provider_ref),
        'Online payment via ' || initcap(v_intent.provider) || ' (ref: ' || coalesce(p_provider_ref, '') || ')',
        v_received_by
      );

      update public.payment_intents set
        status = 'allocated',
        allocated_at = now(),
        payment_id = v_payment_id,
        updated_at = now()
      where id = v_intent.id;

      return jsonb_build_object(
        'success', true,
        'intent_id', v_intent.id,
        'payment_id', v_payment_id,
        'payment_no', v_payment_no,
        'amount_paisa', v_intent.amount_paisa,
        'status', 'allocated'
      );
    end if;
  end if;

  return jsonb_build_object(
    'success', true,
    'intent_id', v_intent.id,
    'payment_id', null,
    'amount_paisa', v_intent.amount_paisa,
    'status', 'paid'
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.recompute_invoice_payment_state(p_invoice_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_total_amount  numeric(14,2);
  v_total_paid    numeric(14,2);
  v_reversed      numeric(14,2);
  v_outstanding   numeric(14,2);
  v_status        invoice_status;
  v_voided        timestamptz;
  v_invoice_no    text;
  v_issue_date    date;
  v_due_date      date;
  v_terms         text;
  v_term_days     integer := 0;
  v_client_id     uuid;
  v_branch_id     uuid;
  v_line_count    integer := 0;
begin
  select total_amount, status, voided_at, invoice_no, client_id, branch_id
    into v_total_amount, v_status, v_voided, v_invoice_no, v_client_id, v_branch_id
    from invoices
   where id = p_invoice_id;

  if not found then
    return;
  end if;

  if v_voided is not null then
    return;
  end if;

  select coalesce(sum(p.amount), 0)
    into v_total_paid
    from payments p
   where p.invoice_id = p_invoice_id
     and p.status = 'Received'
     and p.payment_type = 'Advance Payment';

  select coalesce(sum(r.amount), 0)
    into v_reversed
    from payment_reversals r
    join payments p on p.id = r.original_payment_id
   where p.invoice_id = p_invoice_id
     and p.status = 'Received'
     and p.payment_type = 'Advance Payment';

  v_total_paid  := greatest(0, v_total_paid - v_reversed);
  v_outstanding := greatest(0, v_total_amount - v_total_paid);

  -- W16 / T3-14: Numbering on full settlement
  -- When a Draft invoice is fully paid (v_outstanding = 0 and v_total_amount > 0),
  -- mint monotonic invoice_no in the same transaction and advance status to 'Paid'.
  if v_status = 'Draft'::invoice_status and v_outstanding = 0 and v_total_amount > 0 then
    select count(*) into v_line_count from invoice_lines where invoice_id = p_invoice_id;
    if v_line_count > 0 then
      v_invoice_no := next_document_number('invoice');
      v_issue_date := current_date;

      select payment_terms::text into v_terms from clients where id = v_client_id;
      v_term_days := case coalesce(v_terms, 'Immediate')
                       when '7 days'  then 7
                       when '15 days' then 15
                       when '30 days' then 30
                       else 0
                     end;
      v_due_date := v_issue_date + v_term_days;

      update invoices
         set invoice_no         = v_invoice_no,
             issue_date         = v_issue_date,
             due_date           = coalesce(v_due_date, due_date),
             status             = 'Paid'::invoice_status,
             paid_amount        = v_total_paid,
             outstanding_amount = 0,
             updated_at         = now()
       where id = p_invoice_id;

      -- Audit issuance on full settlement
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
        gen_random_uuid(),
        'money movement',
        'Finance',
        'Finance',
        'Update',
        'Informational',
        'Success',
        'invoices',
        p_invoice_id,
        auth.uid(),
        auth_user_role(),
        v_branch_id,
        jsonb_build_object('status', 'Draft', 'invoice_no', null),
        jsonb_build_object(
          'status', 'Paid',
          'invoice_no', v_invoice_no,
          'issue_date', v_issue_date,
          'paid_amount', v_total_paid
        ),
        'Invoice numbered on full settlement (W16, T3-14)'
      );
      return;
    end if;
  end if;

  update invoices
     set paid_amount        = v_total_paid,
         outstanding_amount = v_outstanding,
         status = case
           /* R-14: Unsettled Draft stays Draft */
           when v_status = 'Draft'::invoice_status then v_status
           /* Fully settled issued invoice */
           when v_outstanding = 0 and v_total_amount > 0 then 'Paid'::invoice_status
           when v_total_paid > 0 then 'Partially Paid'::invoice_status
           /* Reversal case: back to Sent, never back to Draft */
           when v_status in ('Paid'::invoice_status, 'Partially Paid'::invoice_status)
             then 'Sent'::invoice_status
           else v_status
         end,
         updated_at = now()
   where id = p_invoice_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.invoice_paid_net(p_invoice_id uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  /*
   * Only 'Advance Payment' is revenue against an invoice (MONEY-02):
   *   · 'Refund'          — money going the other way; counting it as paid is
   *                         the defect. payments_amount_positive forces
   *                         amount > 0, so an unfiltered sum RAISES paid.
   *   · 'Security Deposit' — a liability (Law 5), never touches Outstanding.
   *                         A live CHECK (payments_no_security_deposit) already
   *                         refuses the row; the filter is belt as well as
   *                         braces, and survives that CHECK being relaxed.
   * Less every reversal written against those same payments (Law 4: a payment
   * is immutable, a correction is a payment_reversals row). payment_reversals
   * has no invoice_id of its own, so the join through payments is the only
   * route.
   */
  select greatest(
    coalesce((
      select sum(p.amount) from payments p
       where p.invoice_id = p_invoice_id
         and p.status = 'Received'
         and p.payment_type = 'Advance Payment'
    ), 0)
    -
    coalesce((
      select sum(r.amount)
        from payment_reversals r
        join payments p on p.id = r.original_payment_id
       where p.invoice_id = p_invoice_id
         and p.status = 'Received'
         and p.payment_type = 'Advance Payment'
    ), 0),
    0);
$function$;

CREATE OR REPLACE FUNCTION public.sync_payment_to_invoice()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  perform recompute_invoice_payment_state(NEW.invoice_id);
  return NEW;
end;
$function$;

CREATE OR REPLACE FUNCTION public.sync_reversal_to_invoice()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_invoice_id uuid;
begin
  select p.invoice_id into v_invoice_id
    from payments p
   where p.id = NEW.original_payment_id;

  perform recompute_invoice_payment_state(v_invoice_id);
  return NEW;
end;
$function$;

CREATE OR REPLACE FUNCTION public.auth_client_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select resolved.client_id
    from (
      select p.client_id, 1 as priority
        from portal_users p
       where (p.auth_user_id = auth_user_id() or p.id = auth_user_id())
         and p.status = 'Active'
         and p.deactivated_at is null
      union all
      select p.client_id, 2
        from portal_users p
        join users u on u.id = auth_user_id() and lower(btrim(u.email)) = lower(btrim(p.email))
       where p.status = 'Active'
         and p.deactivated_at is null
      union all
      select c.id, 3
        from clients c
        join users u on u.id = auth_user_id() and lower(btrim(u.email)) = lower(btrim(c.email))
       where c.deactivated_at is null
         and not exists (
           select 1
             from portal_users s
            where (s.auth_user_id = auth_user_id()
                   or s.id = auth_user_id()
                   or lower(btrim(s.email)) = lower(btrim(c.email)))
              and (s.status <> 'Active' or s.deactivated_at is not null)
         )
    ) resolved
   where (select public.auth_user_role()) = 'Client'
   order by resolved.priority
   limit 1;
$function$;

CREATE OR REPLACE FUNCTION public.record_online_payment_refund(p_intent_id uuid, p_refund_type text DEFAULT 'wallet_refund'::text, p_refund_ref text DEFAULT NULL::text, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_role text;
  v_user_id uuid;
  v_intent record;
  v_payment record;
  v_reversal_id uuid;
  v_reversal_no text;
  v_reason text;
  v_client_id uuid;
  v_amount_numeric numeric(14,2);
begin
  -- Role check: money-viewing management/finance roles only
  v_role := auth_user_role();
  if not auth_can_view_money() or v_role not in ('Owner', 'Admin', 'Manager', 'Accounts') then
    raise exception 'GATE:MONEY_ROLE_REQUIRED (attempted by %)', coalesce(v_role, 'anon');
  end if;

  v_user_id := auth.uid();
  if v_user_id is null then
    -- Fallback to system actor if executing within lifecycle/tests
    select id into v_user_id from public.users where role in ('Owner', 'Admin') limit 1;
  end if;

  select * into v_intent
  from public.payment_intents
  where id = p_intent_id
  for update;

  if not found then
    raise exception 'Payment intent not found: %', p_intent_id;
  end if;

  -- Idempotency: if already refunded, return success
  if v_intent.status = 'refunded' then
    return jsonb_build_object(
      'success', true,
      'intent_id', v_intent.id,
      'status', 'refunded',
      'already_refunded', true,
      'amount_paisa', v_intent.amount_paisa
    );
  end if;

  if v_intent.status not in ('paid', 'allocated') then
    raise exception 'Cannot refund payment intent with status % (must be paid or allocated)', v_intent.status;
  end if;

  v_reason := coalesce(nullif(trim(p_reason), ''), 'Online payment refund: ' || coalesce(p_refund_ref, 'Staff processed'));
  if length(v_reason) < 10 then
    v_reason := v_reason || ' (processed by staff)';
  end if;

  v_amount_numeric := round(v_intent.amount_paisa::numeric / 100.0, 2);

  -- Determine client ID
  v_client_id := v_intent.client_id;
  if v_client_id is null and v_intent.booking_id is not null then
    select client_id into v_client_id from public.bookings where id = v_intent.booking_id;
  end if;
  if v_client_id is null and v_intent.booking_request_id is not null then
    select client_id into v_client_id from public.booking_requests where id = v_intent.booking_request_id;
  end if;

  -- Case A: Intent was allocated to a physical payments row -> MUST mint an immutable payment_reversals row (Law 4)
  if v_intent.payment_id is not null then
    select * into v_payment from public.payments where id = v_intent.payment_id;

    if found then
      -- Generate reversal document number
      begin
        v_reversal_no := public.next_document_number('reversal');
      exception when others then
        v_reversal_no := 'REV-' || to_char(now(), 'YYYYMMDD') || '-' || substring(gen_random_uuid()::text, 1, 6);
      end;

      insert into public.payment_reversals (
        client_uuid,
        reversal_no,
        original_payment_id,
        amount,
        reason,
        reversed_by,
        approved_by,
        reversed_at
      ) values (
        gen_random_uuid(),
        v_reversal_no,
        v_payment.id,
        v_amount_numeric,
        v_reason,
        v_user_id,
        v_user_id,
        now()
      )
      returning id into v_reversal_id;
    end if;
  end if;

  -- Case B: Client chose account credit (B39, O-2) -> Record client account credit
  if p_refund_type = 'account_credit' and v_client_id is not null then
    insert into public.client_account_credits (
      client_uuid,
      client_id,
      booking_id,
      amount,
      amount_paisa,
      reason,
      created_by
    ) values (
      gen_random_uuid(),
      v_client_id,
      v_intent.booking_id,
      v_amount_numeric,
      v_intent.amount_paisa,
      v_reason,
      v_user_id
    );

    update public.clients
    set account_credit = account_credit + v_amount_numeric,
        account_credit_paisa = account_credit_paisa + v_intent.amount_paisa,
        updated_at = now()
    where id = v_client_id;
  end if;

  -- Update payment intent status to refunded
  update public.payment_intents
  set status = 'refunded',
      refunded_at = now(),
      refund_ref = coalesce(p_refund_ref, 'MERCHANT-REFUND'),
      refund_reason = v_reason,
      refund_type = coalesce(p_refund_type, 'wallet_refund'),
      refunded_by = v_user_id,
      updated_at = now()
  where id = v_intent.id;

  return jsonb_build_object(
    'success', true,
    'intent_id', v_intent.id,
    'status', 'refunded',
    'refund_type', coalesce(p_refund_type, 'wallet_refund'),
    'amount_paisa', v_intent.amount_paisa,
    'reversal_id', v_reversal_id
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.void_invoice(p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_invoice_id        uuid;
  v_client_uuid       uuid;
  v_reason            text;
  v_created_by        uuid;
  v_caller_role       text;
  v_current_status    invoice_status;
  v_paid_amount       numeric(14,2);
  v_total_amount      numeric(14,2);
  v_credit_note_no    text;
  v_credit_note_id    uuid;
  v_voided_at         timestamptz;
begin
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'GATE:gate.invoice.void_reason|Payload must be a JSON object.' using errcode = 'P0001';
  end if;

  v_invoice_id := (p_payload ->> 'invoice_id')::uuid;
  if v_invoice_id is null then
    raise exception 'GATE:gate.invoice.void_reason|invoice_id is required.' using errcode = 'P0001';
  end if;

  v_reason := btrim(coalesce(p_payload ->> 'reason', ''));
  if length(v_reason) < 10 then
    raise exception 'GATE:gate.invoice.void_reason|Voiding an invoice requires a reason of at least 10 characters.' using errcode = 'P0001';
  end if;

  v_client_uuid := nullif(p_payload ->> 'client_uuid', '')::uuid;
  if v_client_uuid is null then
    v_client_uuid := gen_random_uuid();
  end if;

  -- 1. Identity & role check: Owner, Admin, Manager, Accounts
  v_caller_role := coalesce(
    nullif(current_setting('app.override_role', true), ''),
    auth_user_role()::text
  );

  if not (auth_is_finance_or_admin() or v_caller_role in ('Owner', 'Admin', 'Manager', 'Accounts')) then
    raise exception 'GATE:gate.invoice.void_role|Only Owner, Admin, Manager, or Accounts may void an invoice.' using errcode = 'P0001';
  end if;

  v_created_by := coalesce(
    auth_user_id(),
    nullif(p_payload ->> 'created_by', '')::uuid
  );
  if v_created_by is null then
    raise exception 'GATE:gate.invoice.void_auth|An authenticated user is required to void an invoice.' using errcode = 'P0001';
  end if;

  -- 2. Fetch invoice state
  select status, paid_amount, total_amount
  into v_current_status, v_paid_amount, v_total_amount
  from invoices
  where id = v_invoice_id;

  if not found then
    raise exception 'Invoice % not found.', v_invoice_id using errcode = 'P0002';
  end if;

  if v_current_status = 'Void' then
    raise exception 'GATE:gate.invoice.void_immutable|Invoice % is already voided and cannot be modified.', v_invoice_id using errcode = 'P0001';
  end if;

  -- 3. If paid_amount > 0, ensure credit note exists or mint one
  if coalesce(v_paid_amount, 0) > 0 then
    select id, credit_note_no
    into v_credit_note_id, v_credit_note_no
    from credit_notes
    where invoice_id = v_invoice_id
    order by created_at desc
    limit 1;

    if v_credit_note_id is null then
      v_credit_note_no := next_document_number('credit_note');
      if v_credit_note_no is null then
        raise exception 'Failed to mint credit note number for void of paid invoice.' using errcode = 'P0001';
      end if;

      insert into credit_notes (
        client_uuid,
        credit_note_no,
        invoice_id,
        amount,
        reason,
        created_by
      ) values (
        gen_random_uuid(),
        v_credit_note_no,
        v_invoice_id,
        v_paid_amount,
        'Auto credit note on invoice void: ' || v_reason,
        v_created_by
      )
      returning id into v_credit_note_id;
    end if;
  end if;

  -- 4. Mark invoice Void (trg_enforce_invoice_void_discipline fires here)
  v_voided_at := now();
  update invoices
  set status = 'Void',
      void_reason = v_reason,
      voided_by = v_created_by,
      voided_at = v_voided_at
  where id = v_invoice_id;

  -- 5. Audit log
  insert into audit_events (
    client_uuid,
    event_class,
    module,
    category,
    action,
    severity,
    table_name,
    record_id,
    actor_id,
    actor_role,
    old_values,
    new_values,
    reason
  ) values (
    v_client_uuid,
    'status change',
    'Finance',
    'Finance',
    'Update',
    'Informational',
    'invoices',
    v_invoice_id,
    v_created_by,
    v_caller_role::system_role,
    jsonb_build_object('status', v_current_status),
    jsonb_build_object('status', 'Void', 'credit_note_no', v_credit_note_no),
    v_reason
  );

  return jsonb_build_object(
    'invoice_id', v_invoice_id,
    'status', 'Void',
    'credit_note_no', v_credit_note_no,
    'voided_at', v_voided_at
  );
end;
$function$;

drop function if exists public.booking_advance_anchor_invoice(uuid);

commit;
