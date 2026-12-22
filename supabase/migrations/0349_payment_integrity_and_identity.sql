begin;

-- =============================================================================
-- 0349_payment_integrity_and_identity.sql - 22 Dec 2026
-- Independent audit 2026-12-21 (Agent B), findings AGB-08 to AGB-14 and AGB-16.
--
-- WRITTEN, NOT APPLIED. Tested locally under PGlite (check:pglite, check:lifecycle L177-L182).
-- N-5: Babin applies after the backup step. Revert: supabase/rollbacks/0349_revert.sql.
-- Online payments stay on hold (payment_creation_allowed, 0298); nothing here lifts it.
--
-- 1. AGB-08 (P1, latent). allocate_payment_intent (0259) tested stage::text not in ('Cancelled',
--    'Closed'); booking_stage has no 'Cancelled' and cancelled_at was not read, so an online payment
--    on a cancelled booking was booked as a Received Advance Payment. It now allocates only when
--    cancelled_at is null and the stage is not Closed; otherwise the intent stays 'paid', unallocated,
--    and the result says refund_required (the 0260 refund path handles a paid intent).
-- 2. AGB-09 (P1, latent). An advance recorded with invoice_id null (online allocation at Quote, which
--    0259 allows) was never counted by any invoice: the draft created at confirm showed it unpaid and
--    the next payment link asked for the full amount. Such advances now count on the booking's advance
--    anchor invoice (the earliest invoice that is not void), in recompute_invoice_payment_state and
--    invoice_paid_net. The anchor is recomputed when such a payment or its reversal is recorded, when
--    an invoice is created for the booking, after the draft invoice is created on confirm, and when
--    the anchor is voided (the next invoice becomes the anchor). Existing anchors are recomputed once.
-- 3. AGB-10 (P2). payment_reversals had no audit trigger, and reversed_by / approved_by were
--    caller-supplied. Every reversal now writes an audit_events row (money movement, Finance), and for
--    browser sessions reversed_by and approved_by are the acting user, as the app already sends them
--    (refundPayment.ts). Who may reverse is unchanged (OD-5 is open).
-- 4. AGB-11 (P2). payments.received_by is the acting user for browser sessions (Coordinator could
--    record a receipt in the Owner's name).
-- 5. AGB-12 (P2). A deactivated staff account resolved to role Client (auth_user_role, 0120) and so
--    passed 0330's role gate, then joined clients by email. R-1221.9: staff never resolve to a client.
--    auth_client_id() now resolves nothing for an identity whose users row is staff (any primary_role
--    other than Client, active or not), and its email branches need an active users row whose
--    primary_role is Client. auth_user_role() is unchanged (what an inactive row resolves to is OD-7).
-- 6. AGB-13 (P3). record_online_payment_refund (0260) fell back to `users where role in (...)`; users
--    has no role column, and the fallback named someone else as the actor. It now uses the session's
--    actor (auth_user_id) and refuses when there is none.
-- 7. AGB-14 (P3). void_invoice (0150): `auth_is_finance_or_admin() or v_caller_role in (...)` let the
--    role list (or app.override_role) bypass the aal2 requirement. The arm is dropped.
-- 8. AGB-16 (P3, latent). A provider transaction could be allocated to two intents under concurrency
--    (the reuse check is a plain SELECT). Partial unique index on payment_intents (provider,
--    provider_ref) where provider_ref is set and not blank (allocation stores trim(provider_ref), and
--    the 0259 reuse check ignores a blank one).
--
-- Not changed: AGB-17 (online receipt attribution needs a system-actor decision), who may record
-- payments or reversals, and the payment hold.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. AGB-08: no allocation to a cancelled or Closed booking.
-- ---------------------------------------------------------------------------
create or replace function public.allocate_payment_intent(
  p_intent_id uuid,
  p_provider_ref text,
  p_provider_response jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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

    -- FIX 2026-12-22 (AGB-08): booking_stage has no 'Cancelled'; a cancelled booking keeps its stage and
    -- carries cancelled_at (0327 fixed the same test in link and intent creation). No receipt is booked
    -- against a cancelled or Closed booking: the intent stays 'paid', unallocated, for a refund or credit.
    if found and v_booking.cancelled_at is null and v_booking.stage::text <> 'Closed' then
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

  -- FIX 2026-12-22 (AGB-08): say why a booking-linked intent was left unallocated.
  if v_intent.booking_id is not null then
    return jsonb_build_object(
      'success', true,
      'intent_id', v_intent.id,
      'payment_id', null,
      'amount_paisa', v_intent.amount_paisa,
      'status', 'paid',
      'unallocated_reason', 'booking_inactive',
      'refund_required', true
    );
  end if;

  return jsonb_build_object(
    'success', true,
    'intent_id', v_intent.id,
    'payment_id', null,
    'amount_paisa', v_intent.amount_paisa,
    'status', 'paid'
  );
end;
$$;

-- 0271: allocation is a trusted server action. CREATE OR REPLACE keeps the ACL; stated again.
revoke all on function public.allocate_payment_intent(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.allocate_payment_intent(uuid, text, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- 2. AGB-09: advances recorded before the invoice existed reduce its outstanding.
-- ---------------------------------------------------------------------------
create or replace function public.booking_advance_anchor_invoice(p_booking_id uuid)
returns uuid
language sql
stable
-- SECURITY INVOKER (22 Dec gate fix): any signed-in user can execute it, so it must not read past the
-- caller's invoice RLS. Its definer callers (recompute_invoice_payment_state, void_invoice, the
-- unattached-advance triggers) still see every invoice; invoker callers (invoice_paid_net, the payment
-- sync triggers) see what the caller may see. check:security flags an unguarded definer function.
security invoker
set search_path = public, pg_temp
as $$
  select i.id
    from public.invoices i
   where i.booking_id = p_booking_id
     and i.voided_at is null
     and i.status <> 'Void'
   order by i.created_at, i.id
   limit 1;
$$;

comment on function public.booking_advance_anchor_invoice(uuid) is
  'AGB-09 (0349): the invoice that carries a booking''s advances recorded with no invoice: the earliest '
  'invoice of the booking that is not void, or null.';

revoke all on function public.booking_advance_anchor_invoice(uuid) from public, anon;
grant execute on function public.booking_advance_anchor_invoice(uuid) to authenticated;

create or replace function public.recompute_invoice_payment_state(p_invoice_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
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
  v_booking_id    uuid;
  v_is_anchor     boolean := false;
begin
  select total_amount, status, voided_at, invoice_no, client_id, branch_id, booking_id
    into v_total_amount, v_status, v_voided, v_invoice_no, v_client_id, v_branch_id, v_booking_id
    from invoices
   where id = p_invoice_id;

  if not found then
    return;
  end if;

  if v_voided is not null then
    return;
  end if;

  -- FIX 2026-12-22 (AGB-09): an advance recorded against the booking before any invoice existed
  -- (payments.invoice_id null) counts on the booking's advance anchor invoice, the earliest one that is
  -- not void. Payments are immutable (Law 4), so the row is never re-pointed; it is counted here.
  v_is_anchor := v_booking_id is not null
             and public.booking_advance_anchor_invoice(v_booking_id) = p_invoice_id;

  select coalesce(sum(p.amount), 0)
    into v_total_paid
    from payments p
   where (p.invoice_id = p_invoice_id
          or (v_is_anchor and p.invoice_id is null and p.booking_id = v_booking_id))
     and p.status = 'Received'
     and p.payment_type = 'Advance Payment';

  select coalesce(sum(r.amount), 0)
    into v_reversed
    from payment_reversals r
    join payments p on p.id = r.original_payment_id
   where (p.invoice_id = p_invoice_id
          or (v_is_anchor and p.invoice_id is null and p.booking_id = v_booking_id))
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

revoke execute on function public.recompute_invoice_payment_state(uuid) from anon, public;
grant execute on function public.recompute_invoice_payment_state(uuid) to authenticated;

create or replace function public.invoice_paid_net(p_invoice_id uuid)
returns numeric
language sql
stable
set search_path = public, pg_temp
as $fn$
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
   *
   * FIX 2026-12-22 (AGB-09, 0349): plus advances recorded against the booking with no invoice,
   * counted on the booking's advance anchor invoice (as recompute_invoice_payment_state does).
   */
  select greatest(
    coalesce((
      select sum(p.amount) from payments p
       where (p.invoice_id = p_invoice_id
              or (p.invoice_id is null
                  and p.booking_id = (select i.booking_id from invoices i where i.id = p_invoice_id)
                  and public.booking_advance_anchor_invoice(p.booking_id) = p_invoice_id))
         and p.status = 'Received'
         and p.payment_type = 'Advance Payment'
    ), 0)
    -
    coalesce((
      select sum(r.amount)
        from payment_reversals r
        join payments p on p.id = r.original_payment_id
       where (p.invoice_id = p_invoice_id
              or (p.invoice_id is null
                  and p.booking_id = (select i.booking_id from invoices i where i.id = p_invoice_id)
                  and public.booking_advance_anchor_invoice(p.booking_id) = p_invoice_id))
         and p.status = 'Received'
         and p.payment_type = 'Advance Payment'
    ), 0),
    0);
$fn$;

revoke execute on function public.invoice_paid_net(uuid) from anon, public;
grant execute on function public.invoice_paid_net(uuid) to authenticated;

-- The two sync triggers (0087) also reach the anchor when the payment names no invoice.
create or replace function public.sync_payment_to_invoice()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
begin
  if NEW.invoice_id is not null then
    perform recompute_invoice_payment_state(NEW.invoice_id);
  elsif NEW.booking_id is not null then
    -- FIX 2026-12-22 (AGB-09): an advance with no invoice counts on the booking's anchor invoice.
    perform recompute_invoice_payment_state(public.booking_advance_anchor_invoice(NEW.booking_id));
  end if;
  return NEW;
end;
$function$;

create or replace function public.sync_reversal_to_invoice()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_invoice_id uuid;
  v_booking_id uuid;
begin
  select p.invoice_id, p.booking_id into v_invoice_id, v_booking_id
    from payments p
   where p.id = NEW.original_payment_id;

  -- FIX 2026-12-22 (AGB-09): a reversal of an advance with no invoice recomputes the anchor invoice.
  if v_invoice_id is null and v_booking_id is not null then
    v_invoice_id := public.booking_advance_anchor_invoice(v_booking_id);
  end if;

  perform recompute_invoice_payment_state(v_invoice_id);
  return NEW;
end;
$function$;

-- An invoice created for (or becoming the anchor of) a booking that already holds such advances.
create or replace function public.invoice_counts_unattached_advances()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_anchor uuid;
begin
  if NEW.booking_id is null then
    return null;
  end if;
  if TG_OP = 'UPDATE' and not (NEW.voided_at is not null and OLD.voided_at is null) then
    return null;
  end if;
  if not exists (select 1 from public.payments p
                  where p.booking_id = NEW.booking_id and p.invoice_id is null
                    and p.status = 'Received' and p.payment_type = 'Advance Payment') then
    return null;
  end if;
  -- FIX 2026-12-22 (AGB-09): on insert the new invoice may be the anchor; on void the next one is.
  v_anchor := public.booking_advance_anchor_invoice(NEW.booking_id);
  if v_anchor is not null then
    perform public.recompute_invoice_payment_state(v_anchor);
  end if;
  return null;
end;
$$;

revoke all on function public.invoice_counts_unattached_advances() from public, anon, authenticated;

drop trigger if exists trg_invoice_counts_unattached_advances on public.invoices;
create trigger trg_invoice_counts_unattached_advances
  after insert or update of voided_at on public.invoices
  for each row execute function public.invoice_counts_unattached_advances();

-- The draft invoice made at confirm gets its lines after its insert (0200): recompute once more after
-- trg_create_draft_invoice_on_confirm (AFTER triggers fire in name order) so a fully covered draft is
-- numbered and settled the way recompute_invoice_payment_state settles it (W16).
create or replace function public.booking_confirm_counts_unattached_advances()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_anchor uuid;
begin
  if exists (select 1 from public.payments p
              where p.booking_id = NEW.id and p.invoice_id is null
                and p.status = 'Received' and p.payment_type = 'Advance Payment') then
    v_anchor := public.booking_advance_anchor_invoice(NEW.id);
    if v_anchor is not null then
      perform public.recompute_invoice_payment_state(v_anchor);
    end if;
  end if;
  return null;
end;
$$;

revoke all on function public.booking_confirm_counts_unattached_advances() from public, anon, authenticated;

drop trigger if exists trg_draft_invoice_counts_prior_advances on public.bookings;
create trigger trg_draft_invoice_counts_prior_advances
  after update of stage on public.bookings
  for each row
  when (OLD.stage = 'Quote' and NEW.stage = 'Booked')
  execute function public.booking_confirm_counts_unattached_advances();

-- One-off: anchors of bookings that already hold advances with no invoice. Prints how many.
do $$
declare
  v_anchor uuid;
  v_count integer := 0;
begin
  for v_anchor in
    select distinct public.booking_advance_anchor_invoice(p.booking_id)
      from public.payments p
     where p.invoice_id is null and p.status = 'Received' and p.payment_type = 'Advance Payment'
  loop
    if v_anchor is not null then
      perform public.recompute_invoice_payment_state(v_anchor);
      v_count := v_count + 1;
    end if;
  end loop;
  raise notice '0349: recomputed % anchor invoice(s) holding advances recorded with no invoice', v_count;
end $$;

-- ---------------------------------------------------------------------------
-- 3. AGB-10: reversals are audited and carry the real actor.
-- ---------------------------------------------------------------------------
create or replace function public.payment_reversal_actor_is_session()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := public.auth_user_id();
begin
  -- Browser sessions only (definer RPCs such as record_online_payment_refund set their own actor).
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;
  if v_actor is null then
    raise exception 'authentication required to record a payment reversal' using errcode = '42501';
  end if;
  -- FIX 2026-12-22 (AGB-10): the reversal names whoever recorded it, never a value the caller sends.
  NEW.reversed_by := v_actor;
  NEW.approved_by := v_actor;
  return NEW;
end;
$$;

revoke all on function public.payment_reversal_actor_is_session() from public, anon, authenticated;

drop trigger if exists trg_payment_reversal_actor_is_session on public.payment_reversals;
create trigger trg_payment_reversal_actor_is_session
  before insert on public.payment_reversals
  for each row execute function public.payment_reversal_actor_is_session();

create or replace function public.log_payment_reversal_audit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid;
  v_branch uuid;
  v_booking uuid;
begin
  v_actor := coalesce(public.auth_user_id(), NEW.reversed_by);
  select p.branch_id, p.booking_id into v_branch, v_booking from public.payments p where p.id = NEW.original_payment_id;
  -- FIX 2026-12-22 (AGB-10): every reversal is a money movement in the audit trail.
  insert into public.audit_events (
    client_uuid, event_class, module, category, action, severity, status,
    table_name, record_id, actor_id, actor_role, branch_id, old_values, new_values, reason
  ) values (
    gen_random_uuid(), 'money movement', 'Finance', 'Finance', 'Create', 'Informational', 'Success',
    'payment_reversals', NEW.id, v_actor,
    (select u.primary_role from public.users u where u.id = v_actor),
    v_branch, null,
    to_jsonb(NEW) || jsonb_build_object('booking_id', v_booking),
    NEW.reason
  );
  return null;
end;
$$;

revoke all on function public.log_payment_reversal_audit() from public, anon, authenticated;

drop trigger if exists trg_audit_payment_reversals on public.payment_reversals;
create trigger trg_audit_payment_reversals
  after insert on public.payment_reversals
  for each row execute function public.log_payment_reversal_audit();

-- ---------------------------------------------------------------------------
-- 4. AGB-11: a manual receipt names the real receiver.
-- ---------------------------------------------------------------------------
create or replace function public.payment_received_by_is_session()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := public.auth_user_id();
begin
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;
  if v_actor is null then
    raise exception 'authentication required to record a payment' using errcode = '42501';
  end if;
  -- FIX 2026-12-22 (AGB-11): received_by is the session, never a value the caller sends.
  NEW.received_by := v_actor;
  return NEW;
end;
$$;

revoke all on function public.payment_received_by_is_session() from public, anon, authenticated;

drop trigger if exists trg_payment_received_by_is_session on public.payments;
create trigger trg_payment_received_by_is_session
  before insert on public.payments
  for each row execute function public.payment_received_by_is_session();

-- ---------------------------------------------------------------------------
-- 5. AGB-12: staff, active or not, never resolve to a client (R-1221.9).
-- ---------------------------------------------------------------------------
create or replace function public.auth_client_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select resolved.client_id
    from (
      select p.client_id, 1 as priority
        from portal_users p
       where (p.auth_user_id = auth_user_id() or p.id = auth_user_id())
         and p.status = 'Active'
         and p.deactivated_at is null
      union all
      -- FIX 2026-12-22 (AGB-12): the email branches need an active users row of the Client role.
      select p.client_id, 2
        from portal_users p
        join users u on u.id = auth_user_id() and lower(btrim(u.email)) = lower(btrim(p.email))
       where p.status = 'Active'
         and p.deactivated_at is null
         and u.primary_role = 'Client'
         and u.is_active = true
         and u.deactivated_at is null
      union all
      select c.id, 3
        from clients c
        join users u on u.id = auth_user_id() and lower(btrim(u.email)) = lower(btrim(c.email))
       where c.deactivated_at is null
         and u.primary_role = 'Client'
         and u.is_active = true
         and u.deactivated_at is null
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
     -- FIX 2026-12-22 (AGB-12): a staff users row (any role but Client), active or deactivated, resolves to no client.
     and not exists (
       select 1 from users su
        where su.id = auth_user_id()
          and su.primary_role is distinct from 'Client'
     )
   order by resolved.priority
   limit 1;
$$;

comment on function public.auth_client_id() is
  'Resolves the clients.id uuid for the current auth identity. Only the Client role resolves to a client '
  '(0330, R-1221.9): staff never do, whatever their email, and a staff account that is deactivated is still '
  'staff (0349, AGB-12). The email branches need an active Client users row. An identity with a portal row '
  'that is not Active resolves to no client through any branch. Returns null for unauthenticated users and '
  'unbound identities.';

-- ---------------------------------------------------------------------------
-- 6. AGB-13: a refund names the session's actor.
-- ---------------------------------------------------------------------------
create or replace function public.record_online_payment_refund(
  p_intent_id uuid,
  p_refund_type text default 'wallet_refund',
  p_refund_ref text default null,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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

  -- FIX 2026-12-22 (AGB-13): users has no `role` column (it is primary_role), and borrowing an Owner or
  -- Admin as the actor would record the refund under someone who did not make it. The actor is the
  -- session (the same identity auth_user_role() resolved above), or there is no refund.
  v_user_id := public.auth_user_id();
  if v_user_id is null then
    raise exception 'GATE:gate.payment.refund_actor|An authenticated user is required to record a refund (0349).'
      using errcode = '42501';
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
$$;

revoke all on function public.record_online_payment_refund(uuid, text, text, text) from public, anon;
grant execute on function public.record_online_payment_refund(uuid, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. AGB-14: voiding an invoice needs the money gate, aal2 included.
-- ---------------------------------------------------------------------------
create or replace function public.void_invoice(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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

  -- FIX 2026-12-22 (AGB-14): the role list arm (which also read app.override_role) bypassed the aal2
  -- requirement inside auth_is_finance_or_admin() -> auth_can_view_money(). Voiding needs the same gate
  -- as reading money; auth_is_finance_or_admin() already admits Owner, Admin, Manager and Accounts.
  if not auth_is_finance_or_admin() then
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
$$;

revoke execute on function public.void_invoice(jsonb) from anon, public;
grant execute on function public.void_invoice(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. AGB-16: one provider transaction, one intent.
-- ---------------------------------------------------------------------------
do $$
declare
  v_dupes integer;
begin
  select count(*) into v_dupes
    from (select provider, provider_ref
            from public.payment_intents
           where provider_ref is not null and btrim(provider_ref) <> ''
           group by provider, provider_ref
          having count(*) > 1) d;
  if v_dupes > 0 then
    raise exception '0349: % provider reference(s) are already used by more than one payment intent; reconcile them before applying (AGB-16)', v_dupes;
  end if;
end $$;

-- FIX 2026-12-22 (AGB-16): the database, not a SELECT, refuses a second intent for one provider transaction.
create unique index if not exists payment_intents_provider_ref_once
  on public.payment_intents (provider, provider_ref)
  where provider_ref is not null and btrim(provider_ref) <> '';

-- ---------------------------------------------------------------------------
-- Post-conditions.
-- ---------------------------------------------------------------------------
do $$
declare
  v_src text;
begin
  select prosrc into v_src from pg_proc where oid = 'public.allocate_payment_intent(uuid, text, jsonb)'::regprocedure;
  if v_src !~ 'cancelled_at is null' or v_src ~ 'not in \(''Cancelled''' then
    raise exception '0349: allocate_payment_intent still tests a Cancelled stage';
  end if;
  if has_function_privilege('authenticated', 'public.allocate_payment_intent(uuid, text, jsonb)', 'EXECUTE') then
    raise exception '0349: authenticated can execute allocate_payment_intent';
  end if;
  select prosrc into v_src from pg_proc where oid = 'public.record_online_payment_refund(uuid, text, text, text)'::regprocedure;
  if v_src ~ 'where role in' then
    raise exception '0349: record_online_payment_refund still reads users.role';
  end if;
  select prosrc into v_src from pg_proc where oid = 'public.void_invoice(jsonb)'::regprocedure;
  if v_src ~ 'auth_is_finance_or_admin\(\) or' then
    raise exception '0349: void_invoice still has the role-list arm';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_audit_payment_reversals' and tgenabled = 'O') then
    raise exception '0349: trg_audit_payment_reversals is missing or disabled';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_payment_reversal_actor_is_session' and tgenabled = 'O') then
    raise exception '0349: trg_payment_reversal_actor_is_session is missing or disabled';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_payment_received_by_is_session' and tgenabled = 'O') then
    raise exception '0349: trg_payment_received_by_is_session is missing or disabled';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_invoice_counts_unattached_advances' and tgenabled = 'O')
     or not exists (select 1 from pg_trigger where tgname = 'trg_draft_invoice_counts_prior_advances' and tgenabled = 'O') then
    raise exception '0349: an AGB-09 trigger is missing or disabled';
  end if;
  -- AFTER triggers on bookings fire in name order: the prior-advance recompute must follow the draft creation.
  if 'trg_draft_invoice_counts_prior_advances' <= 'trg_create_draft_invoice_on_confirm' then
    raise exception '0349: trigger order assumption broken';
  end if;
  if (select prosecdef from pg_proc where oid = 'public.payment_reversal_actor_is_session()'::regprocedure)
     or (select prosecdef from pg_proc where oid = 'public.payment_received_by_is_session()'::regprocedure) then
    raise exception '0349: a session-actor guard is SECURITY DEFINER and would pass every write';
  end if;
  if not exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'payment_intents_provider_ref_once') then
    raise exception '0349: payment_intents_provider_ref_once is missing';
  end if;
  if has_function_privilege('anon', 'public.booking_advance_anchor_invoice(uuid)', 'EXECUTE') then
    raise exception '0349: anon can execute booking_advance_anchor_invoice';
  end if;
end $$;

commit;
