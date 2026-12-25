-- RULING 2026-12-22: RC19-3 Warehouse reads no client ID type or digits; RC19-6 only the Owner records an online refund.

begin;

create or replace view public.online_profiles_v as
select
  op.auth_uid,
  op.name,
  op.phone,
  op.company,
  case
    when auth_can_view_money() or op.auth_uid = auth.uid() then op.pan
    else null::text
  end as pan,
  case
    when auth_user_role() is distinct from 'Warehouse' or op.auth_uid = auth.uid() then op.id_doc_type
    else null
  end as id_doc_type,
  case
    when auth_user_role() in ('Owner', 'Admin', 'Manager') or op.auth_uid = auth.uid() then op.id_doc_number
    when op.id_doc_number is not null and auth_user_role() is distinct from 'Warehouse' then '••••-••••-'::text || right(op.id_doc_number, 4)
    else null::text
  end as id_doc_number,
  case
    when auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator') or op.auth_uid = auth.uid() then op.id_doc_path
    else null::text
  end as id_doc_path,
  op.id_doc_uploaded_at,
  op.created_at,
  op.updated_at
from public.online_profiles op
where op.auth_uid = auth.uid()
   or public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse');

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
  -- RULING 2026-12-22: RC19-6, only the Owner records an online refund
  v_role := auth_user_role();
  if v_role is distinct from 'Owner' then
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

do $$
begin
  if position('is distinct from ''Owner''' in pg_get_functiondef('public.record_online_payment_refund(uuid,text,text,text)'::regprocedure)) = 0 then
    raise exception '0353: the refund guard is not Owner only';
  end if;
end $$;

commit;
