-- 0385_cancellation_fee_billing_o87.sql - 25 Dec 2026
-- UAT-02 Phase D2 (O-87 / R-1225.11): Atomic Cancellation Fee Billing & Advance Reconciliation.
--
-- Rules enforced:
--   - Reuses existing Draft invoice (R-03 1-invoice-per-rental rule) or creates a
--     Draft invoice if fee > 0 and none exists (never burns INV- sequence while Draft).
--   - Replaces/voids rental lines and inserts 1 "Cancellation fee" service line
--     with approved booking VAT rate (13% or 0%).
--   - Reconciles net advance payments (payments - payment_reversals):
--       * payable = greatest(0, total - net_paid)
--       * refundable_excess = greatest(0, net_paid - total) (routed via DEC-UAT2-3)
--     Preserves immutable payment history (Law 4).
--   - NEVER silently modifies an Issued / Partially Paid / Paid invoice.
--   - Idempotent on p_client_uuid; locks booking & invoice FOR UPDATE.
--
-- Revert: supabase/rollbacks/0385_revert.sql.
-- NOT APPLIED to staging or live Supabase (N-5).

begin;

create or replace function public.cancel_booking_with_fee(
  p_booking_id     uuid,
  p_fee_paisa      bigint default 0,
  p_reason         text default null,
  p_client_uuid    uuid default null,
  p_vat_applicable boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role             public.system_role := public.auth_user_role();
  v_actor            uuid := public.auth_user_id();
  v_reason           text := btrim(coalesce(p_reason, ''));
  v_booking          public.bookings%rowtype;
  v_invoice          public.invoices%rowtype;
  v_has_invoice      boolean := false;
  v_fee_paisa        bigint := coalesce(p_fee_paisa, 0);
  v_fee_rupees       numeric(14,2);
  v_vat_rate         numeric := case when coalesce(p_vat_applicable, true) then 0.13 else 0.00 end;
  v_vat_rupees       numeric(14,2) := 0;
  v_total_rupees     numeric(14,2) := 0;
  v_gross_paid       numeric(14,2) := 0;
  v_reversed         numeric(14,2) := 0;
  v_net_paid         numeric(14,2) := 0;
  v_payable          numeric(14,2) := 0;
  v_refundable       numeric(14,2) := 0;
  v_invoice_id       uuid;
  v_invoice_no       text;
  v_can_money        boolean := coalesce(public.auth_can_view_money(), false);
  v_now              timestamptz := now();
begin
  if v_actor is null or v_role is null
     or v_role not in ('Owner'::system_role, 'Admin'::system_role, 'Manager'::system_role, 'Coordinator'::system_role) then
    raise exception 'GATE:gate.cancel.role_denied|Only Owner, Admin, Manager, or Coordinator can cancel with fee billing.'
      using errcode = '42501';
  end if;

  if v_fee_paisa < 0 then
    raise exception 'GATE:gate.cancel.fee_negative|Cancellation fee cannot be negative.'
      using errcode = '22023';
  end if;

  if char_length(v_reason) < 10 then
    raise exception 'GATE:gate.cancel.reason_short|Cancellation reason must be at least 10 characters.'
      using errcode = '22023';
  end if;

  select * into v_booking
    from public.bookings
   where id = p_booking_id
     and (v_role <> 'Coordinator'::system_role or branch_id = public.auth_user_branch_id())
   for update;

  if not found then
    raise exception 'GATE:gate.cancel.not_found|Booking unavailable or access denied.'
      using errcode = '42501';
  end if;

  -- Idempotency: if already cancelled with same client_uuid, verify matching payload
  if v_booking.cancelled_at is not null then
    if p_client_uuid is not null then
      if exists (
        select 1 from public.audit_events ae
         where ae.client_uuid = p_client_uuid
           and ae.table_name = 'bookings'
           and ae.record_id = p_booking_id
           and ae.action = 'Update'::audit_action
           and (ae.new_values ->> 'fee_paisa')::bigint = v_fee_paisa
           and ae.reason = v_reason
      ) then
        select * into v_invoice from public.invoices
         where booking_id = p_booking_id and status <> 'Void'::invoice_status
         order by created_at limit 1;
        return jsonb_build_object(
          'status', 'replayed',
          'booking_id', v_booking.id,
          'booking_no', v_booking.booking_no,
          'cancelled_at', v_booking.cancelled_at,
          'invoice_id', v_invoice.id
        );
      elsif exists (
        select 1 from public.audit_events ae
         where ae.client_uuid = p_client_uuid
           and ae.table_name = 'bookings'
           and ae.record_id = p_booking_id
      ) then
        raise exception 'GATE:gate.cancel.idempotency_conflict|Client UUID already belongs to a different cancellation payload.'
          using errcode = '23505';
      end if;
    end if;
    raise exception 'GATE:gate.cancel.already_cancelled|Booking % is already cancelled.', v_booking.booking_no
      using errcode = '23514';
  end if;

  if v_booking.closed_at is not null or v_booking.stage = 'Closed' then
    raise exception 'GATE:gate.cancel.closed|Closed booking % cannot be cancelled.', v_booking.booking_no
      using errcode = '23514';
  end if;

  if v_booking.stage in ('On Rent', 'Returned') then
    raise exception 'GATE:gate.cancel.in_field|Booking % is at % and cannot be cancelled.', v_booking.booking_no, v_booking.stage
      using errcode = '23514';
  end if;

  select * into v_invoice
    from public.invoices
   where booking_id = p_booking_id
     and status <> 'Void'::invoice_status
   order by created_at limit 1
   for update;
  v_has_invoice := found;

  if v_has_invoice and v_invoice.status <> 'Draft'::invoice_status then
    raise exception 'GATE:gate.cancel.issued_invoice_locked|An issued invoice (%) cannot be modified by cancellation; use the credit-note workflow (O-87 / Law 4).', v_invoice.invoice_no
      using errcode = '42501';
  end if;

  select coalesce(sum(p.amount), 0) into v_gross_paid
    from public.payments p
   where p.booking_id = p_booking_id and p.status = 'Received';

  select coalesce(sum(r.amount), 0) into v_reversed
    from public.payment_reversals r
    join public.payments p on p.id = r.original_payment_id
   where p.booking_id = p_booking_id;

  v_net_paid := greatest(0, v_gross_paid - v_reversed);

  v_fee_rupees := round((v_fee_paisa::numeric / 100.0), 2);
  v_vat_rupees := round(v_fee_rupees * v_vat_rate, 2);
  v_total_rupees := v_fee_rupees + v_vat_rupees;
  v_payable := greatest(0, v_total_rupees - v_net_paid);
  v_refundable := greatest(0, v_net_paid - v_total_rupees);

  if v_fee_paisa = 0 then
    if v_has_invoice then
      delete from public.invoice_lines where invoice_id = v_invoice.id;
      update public.invoices
         set subtotal = 0,
             discount_amount = 0,
             taxable_amount = 0,
             vat_amount = 0,
             total_amount = 0,
             paid_amount = 0,
             outstanding_amount = 0,
             status = 'Void'::invoice_status,
             voided_at = v_now,
             voided_by = v_actor,
             void_reason = 'Booking cancelled with zero cancellation fee: ' || v_reason,
             updated_at = v_now
       where id = v_invoice.id;
      v_invoice_id := v_invoice.id;
    end if;
  else
    if v_has_invoice then
      v_invoice_id := v_invoice.id;
      v_invoice_no := v_invoice.invoice_no;
      delete from public.invoice_lines where invoice_id = v_invoice_id;
      update public.invoices
         set subtotal = v_fee_rupees,
             discount_amount = 0,
             taxable_amount = v_fee_rupees,
             vat_amount = v_vat_rupees,
             total_amount = v_total_rupees,
             paid_amount = least(v_net_paid, v_total_rupees),
             outstanding_amount = v_payable,
             updated_at = v_now
       where id = v_invoice_id;
    else
      insert into public.invoices (
        client_uuid, invoice_no, booking_id, client_id, branch_id, status,
        due_date, subtotal, discount_amount, taxable_amount, vat_amount, total_amount,
        paid_amount, outstanding_amount, created_by
      ) values (
        coalesce(p_client_uuid, gen_random_uuid()), null, p_booking_id, v_booking.client_id, v_booking.branch_id, 'Draft'::invoice_status,
        current_date, v_fee_rupees, 0, v_fee_rupees, v_vat_rupees, v_total_rupees,
        least(v_net_paid, v_total_rupees), v_payable, v_actor
      ) returning id into v_invoice_id;
    end if;

    insert into public.invoice_lines (
      client_uuid, invoice_id, line_kind, description, quantity, days,
      unit_rate, discount_percent, line_total, sort_order
    ) values (
      gen_random_uuid(), v_invoice_id, 'Services'::line_kind, 'Cancellation fee', 1, 1,
      v_fee_rupees, 0, v_fee_rupees, 1
    );
  end if;

  -- Cancel booking & release reservations
  update public.inventory_reservations
     set released_at = v_now
   where booking_id = p_booking_id and released_at is null;

  update public.bookings
     set cancelled_at = v_now,
         cancelled_by = v_actor,
         cancellation_reason = v_reason,
         updated_at = v_now
   where id = p_booking_id;

  insert into public.audit_events (
    client_uuid, event_class, module, category, action, severity, status,
    table_name, record_id, actor_id, actor_role, branch_id, reason, new_values
  ) values (
    coalesce(p_client_uuid, gen_random_uuid()), 'money movement', 'Rentals', 'Finance', 'Update', 'High', 'Success',
    'bookings', p_booking_id, v_actor, v_role, v_booking.branch_id, v_reason,
    jsonb_build_object(
      'booking_no', v_booking.booking_no,
      'invoice_id', v_invoice_id,
      'fee_paisa', v_fee_paisa,
      'vat_rupees', v_vat_rupees,
      'total_rupees', v_total_rupees,
      'net_paid_rupees', v_net_paid,
      'payable_rupees', v_payable,
      'refundable_excess_rupees', v_refundable
    )
  );

  if not v_can_money then
    return jsonb_build_object(
      'status', 'cancelled',
      'booking_id', v_booking.id,
      'booking_no', v_booking.booking_no,
      'cancelled_at', v_now
    );
  end if;

  return jsonb_build_object(
    'status', 'cancelled',
    'booking_id', v_booking.id,
    'booking_no', v_booking.booking_no,
    'cancelled_at', v_now,
    'invoice_id', v_invoice_id,
    'fee_rupees', v_fee_rupees,
    'vat_rupees', v_vat_rupees,
    'total_rupees', v_total_rupees,
    'net_paid_rupees', v_net_paid,
    'payable_rupees', v_payable,
    'refundable_excess_rupees', v_refundable,
    'refund_requires_two_party_approval', (v_refundable > 0)
  );
end;
$$;

revoke all on function public.cancel_booking_with_fee(uuid, bigint, text, uuid, boolean) from public, anon;
grant execute on function public.cancel_booking_with_fee(uuid, bigint, text, uuid, boolean) to authenticated;

commit;
