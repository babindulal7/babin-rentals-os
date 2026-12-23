-- 0376_o109_booqable_stale_feed_and_reconciliation_guards.sql
-- RC-23 (O-109): Booqable parallel-run stale-feed booking confirmation guard (R-05.5)
-- and server-side multi-field financial reconciliation verification.
--
-- Approved Owner Decision O-109 (RC-23):
--   Production cutover is blocked until:
--     - All 15 Booqable change types are covered.
--     - Stale-feed booking confirmation is prevented (R-05.5).
--     - Reconciliation compares quantities, prices, discounts, taxes, deposits,
--       payments, and outstanding balances.
--     - Unexplained discrepancies are resolved.
--   Booqable remains authoritative during the internal trial.
--
-- Revert: supabase/rollbacks/0376_revert.sql

begin;

-- ── 1. Booqable feed freshness inspector ─────────────────────────────────────
create or replace function public.booqable_feed_status(
  p_max_age_minutes int default 360
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_row        public.sync_state%rowtype;
  v_age_min    numeric;
  v_is_stale   boolean := false;
  v_status     text := 'INACTIVE';
begin
  if auth_user_id() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_max_age_minutes is null or p_max_age_minutes <= 0 then
    p_max_age_minutes := 360;
  end if;

  select * into v_row
    from public.sync_state
   where entity = 'booqable_holds';

  if not found then
    return jsonb_build_object(
      'parallel_run_active', false,
      'is_stale', false,
      'status', 'INACTIVE',
      'last_sync_at', null,
      'age_minutes', null,
      'max_age_minutes', p_max_age_minutes,
      'last_error', null
    );
  end if;

  if v_row.last_full_sync_at is not null then
    v_age_min := round((extract(epoch from (now() - v_row.last_full_sync_at)) / 60.0)::numeric, 2);
  end if;

  if v_row.last_error is not null and btrim(v_row.last_error) <> '' then
    v_is_stale := true;
    v_status := 'ERROR';
  elsif v_row.last_full_sync_at is null or v_age_min > p_max_age_minutes then
    v_is_stale := true;
    v_status := 'STALE';
  else
    v_is_stale := false;
    v_status := 'FRESH';
  end if;

  return jsonb_build_object(
    'parallel_run_active', true,
    'is_stale', v_is_stale,
    'status', v_status,
    'last_sync_at', v_row.last_full_sync_at,
    'age_minutes', v_age_min,
    'max_age_minutes', p_max_age_minutes,
    'last_error', v_row.last_error
  );
end;
$$;

revoke all on function public.booqable_feed_status(int) from public, anon;
grant execute on function public.booqable_feed_status(int) to authenticated, service_role;

-- ── 2. Patch confirm_booking_atomic to enforce R-05.5 stale-feed guard ───────
-- When a 'booqable_holds' row exists in public.sync_state (parallel run active),
-- block booking confirmation if the feed has an error, has never synced, or is
-- older than 6 hours (360 minutes).
do $$
declare
  v_def text;
  v_old text := $o$v_occurred_at := least(coalesce(p_occurred_at, now()), now());  -- AUD-009: the server clock decides when a hold expires$o$;
  v_new text := $n$v_occurred_at := least(coalesce(p_occurred_at, now()), now());  -- AUD-009: the server clock decides when a hold expires

  -- O-109 (R-05.5): Block confirmation when Booqable parallel-run hold feed is stale or errored
  if exists (
    select 1
      from public.sync_state ss
     where ss.entity = 'booqable_holds'
       and (
         (ss.last_error is not null and btrim(ss.last_error) <> '')
         or ss.last_full_sync_at is null
         or now() - ss.last_full_sync_at > interval '6 hours'
       )
  ) then
    raise exception 'GATE:gate.booqable.stale_feed|Booking confirmation blocked: Booqable hold feed is stale or errored (R-05.5). Refresh Booqable sync before confirming.'
      using errcode = 'P0001';
  end if;$n$;
begin
  v_def := pg_get_functiondef('public.confirm_booking_atomic(uuid,uuid,uuid,timestamptz,text)'::regprocedure);
  if position('GATE:gate.booqable.stale_feed' in v_def) = 0 then
    if position(v_old in v_def) = 0 then
      raise exception '0373 patch anchor missing in confirm_booking_atomic';
    end if;
    execute replace(v_def, v_old, v_new);
  end if;
end $$;

-- ── 3. Server-side Booqable financial reconciliation RPC ───────────────────────
create or replace function public.reconcile_booqable_booking_financials(
  p_booking_id        uuid,
  p_booqable_snapshot jsonb
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor             uuid := auth_user_id();
  v_role              text;
  v_os_qty            numeric(14,2) := 0;
  v_os_subtotal       numeric(14,2) := 0;
  v_os_discount       numeric(14,2) := 0;
  v_os_vat            numeric(14,2) := 0;
  v_os_deposit        numeric(14,2) := 0;
  v_os_paid           numeric(14,2) := 0;
  v_os_outstanding    numeric(14,2) := 0;
  v_bal               jsonb;
  v_bq_qty            numeric(14,2);
  v_bq_subtotal       numeric(14,2);
  v_bq_discount       numeric(14,2);
  v_bq_vat            numeric(14,2);
  v_bq_deposit        numeric(14,2);
  v_bq_paid           numeric(14,2);
  v_bq_outstanding    numeric(14,2);
  v_diffs             jsonb := '[]'::jsonb;
  v_tol               numeric := 0.01;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select primary_role::text into v_role from public.users where id = v_actor and is_active = true;
  if v_role is null or v_role not in ('Owner', 'Admin', 'Manager', 'Accounts') then
    raise exception 'Only Owner, Admin, Manager, or Accounts may run Booqable financial reconciliation'
      using errcode = '42501';
  end if;

  if p_booqable_snapshot is null or jsonb_typeof(p_booqable_snapshot) <> 'object' then
    raise exception 'Booqable snapshot JSON object is required' using errcode = '22023';
  end if;

  if not exists (select 1 from public.bookings where id = p_booking_id) then
    raise exception 'Booking % not found', p_booking_id using errcode = 'P0002';
  end if;

  -- Compute OS quantities, line prices, and line discounts
  select
    coalesce(sum(bl.qty), 0),
    coalesce(sum(bl.line_total), 0),
    coalesce(sum(bl.discount_amount), 0)
    into v_os_qty, v_os_subtotal, v_os_discount
    from public.booking_lines bl
   where bl.booking_id = p_booking_id;

  -- Compute OS VAT across non-void invoices
  select coalesce(sum(i.vat_amount), 0)
    into v_os_vat
    from public.invoices i
   where i.booking_id = p_booking_id
     and i.status <> 'Void';

  -- Compute OS net held security deposits
  select coalesce(sum(d.received_amount - d.refunded_amount - d.applied_amount), 0)
    into v_os_deposit
    from public.security_deposits d
   where d.booking_id = p_booking_id;

  -- Compute OS payments & outstanding balance via O-110 server calculator
  v_bal := public.recalculate_booking_outstanding_balance(p_booking_id);
  v_os_paid := coalesce((v_bal ->> 'net_rental_payments')::numeric, 0);
  v_os_outstanding := coalesce((v_bal ->> 'outstanding_balance')::numeric, 0);

  -- Parse required Booqable snapshot fields (missing field => discrepancy, never assumed 0)
  v_bq_qty         := nullif(p_booqable_snapshot ->> 'total_qty', '')::numeric;
  v_bq_subtotal    := nullif(p_booqable_snapshot ->> 'subtotal', '')::numeric;
  v_bq_discount    := nullif(p_booqable_snapshot ->> 'discount_amount', '')::numeric;
  v_bq_vat         := nullif(p_booqable_snapshot ->> 'vat_amount', '')::numeric;
  v_bq_deposit     := nullif(p_booqable_snapshot ->> 'deposit_held', '')::numeric;
  v_bq_paid        := nullif(p_booqable_snapshot ->> 'payments_received', '')::numeric;
  v_bq_outstanding := nullif(p_booqable_snapshot ->> 'outstanding_balance', '')::numeric;

  if v_bq_qty is null or abs(v_os_qty - v_bq_qty) > v_tol then
    v_diffs := v_diffs || jsonb_build_object('field', 'total_qty', 'os', v_os_qty, 'booqable', v_bq_qty, 'delta', v_os_qty - v_bq_qty);
  end if;
  if v_bq_subtotal is null or abs(v_os_subtotal - v_bq_subtotal) > v_tol then
    v_diffs := v_diffs || jsonb_build_object('field', 'subtotal', 'os', v_os_subtotal, 'booqable', v_bq_subtotal, 'delta', v_os_subtotal - v_bq_subtotal);
  end if;
  if v_bq_discount is null or abs(v_os_discount - v_bq_discount) > v_tol then
    v_diffs := v_diffs || jsonb_build_object('field', 'discount_amount', 'os', v_os_discount, 'booqable', v_bq_discount, 'delta', v_os_discount - v_bq_discount);
  end if;
  if v_bq_vat is null or abs(v_os_vat - v_bq_vat) > v_tol then
    v_diffs := v_diffs || jsonb_build_object('field', 'vat_amount', 'os', v_os_vat, 'booqable', v_bq_vat, 'delta', v_os_vat - v_bq_vat);
  end if;
  if v_bq_deposit is null or abs(v_os_deposit - v_bq_deposit) > v_tol then
    v_diffs := v_diffs || jsonb_build_object('field', 'deposit_held', 'os', v_os_deposit, 'booqable', v_bq_deposit, 'delta', v_os_deposit - v_bq_deposit);
  end if;
  if v_bq_paid is null or abs(v_os_paid - v_bq_paid) > v_tol then
    v_diffs := v_diffs || jsonb_build_object('field', 'payments_received', 'os', v_os_paid, 'booqable', v_bq_paid, 'delta', v_os_paid - v_bq_paid);
  end if;
  if v_bq_outstanding is null or abs(v_os_outstanding - v_bq_outstanding) > v_tol then
    v_diffs := v_diffs || jsonb_build_object('field', 'outstanding_balance', 'os', v_os_outstanding, 'booqable', v_bq_outstanding, 'delta', v_os_outstanding - v_bq_outstanding);
  end if;

  return jsonb_build_object(
    'booking_id', p_booking_id,
    'status', case when jsonb_array_length(v_diffs) = 0 then 'VERIFIED' else 'DISCREPANCY' end,
    'cutover_ready', jsonb_array_length(v_diffs) = 0,
    'discrepancy_count', jsonb_array_length(v_diffs),
    'discrepancies', v_diffs,
    'os_totals', jsonb_build_object(
      'total_qty', v_os_qty,
      'subtotal', v_os_subtotal,
      'discount_amount', v_os_discount,
      'vat_amount', v_os_vat,
      'deposit_held', v_os_deposit,
      'payments_received', v_os_paid,
      'outstanding_balance', v_os_outstanding
    ),
    'booqable_totals', jsonb_build_object(
      'total_qty', v_bq_qty,
      'subtotal', v_bq_subtotal,
      'discount_amount', v_bq_discount,
      'vat_amount', v_bq_vat,
      'deposit_held', v_bq_deposit,
      'payments_received', v_bq_paid,
      'outstanding_balance', v_bq_outstanding
    )
  );
end;
$$;

revoke all on function public.reconcile_booqable_booking_financials(uuid, jsonb) from public, anon;
grant execute on function public.reconcile_booqable_booking_financials(uuid, jsonb) to authenticated, service_role;

commit;
