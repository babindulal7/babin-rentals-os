-- Consolidated notification security; reviewed local candidate only.

begin;

-- Source: docs/security/push-rpc-least-privilege-draft.sql
-- REVIEW DRAFT ONLY. Not in supabase/migrations; do not apply to hosted projects.
-- Generate the canonical migration with Supabase CLI in the approved Windows lane.
-- The dispatch RPC returns all matching recipients, endpoints and encryption keys.
revoke all on function public.get_push_notifications_for_event(text, jsonb) from public, anon, authenticated;
grant execute on function public.get_push_notifications_for_event(text, jsonb) to service_role;

-- Source: docs/security/push-subscription-ownership-draft.sql
-- REVIEW DRAFT ONLY: isolated tests; never apply to hosted projects.
revoke all on public.push_subscriptions from public, anon, authenticated;

create or replace function public.register_push_subscription(
  p_client_uuid   uuid,
  p_endpoint      text,
  p_p256dh        text,
  p_auth          text,
  p_device_label  text default null,
  p_user_agent    text default null
) returns public.push_subscriptions language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user_id uuid;
  v_row public.push_subscriptions;
begin
  v_user_id := public.auth_user_id();
  if v_user_id is null or not exists (
    select 1 from public.users u where u.id = v_user_id and u.is_active = true and u.deactivated_at is null
      and u.primary_role::text in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts', 'Warehouse', 'Technician', 'Driver')
  ) then
    raise exception 'A signed-in user session is required to register a push subscription'
      using errcode = '42501';
  end if;

  if p_endpoint is null or btrim(p_endpoint) = '' then
    raise exception 'Push endpoint cannot be blank'
      using errcode = '23502';
  end if;

  if p_p256dh is null or btrim(p_p256dh) = '' or p_auth is null or btrim(p_auth) = '' then
    raise exception 'Push subscription keys (p256dh and auth) cannot be blank'
      using errcode = '23502';
  end if;

  insert into public.push_subscriptions (
    client_uuid,
    user_id,
    endpoint,
    p256dh,
    auth,
    device_label,
    user_agent,
    is_active,
    last_seen_at,
    updated_at
  ) values (
    coalesce(p_client_uuid, gen_random_uuid()),
    v_user_id,
    btrim(p_endpoint),
    btrim(p_p256dh),
    btrim(p_auth),
    nullif(btrim(p_device_label), ''),
    nullif(btrim(p_user_agent), ''),
    true,
    clock_timestamp(),
    clock_timestamp()
  )
  on conflict (endpoint) do update
  set
    p256dh = excluded.p256dh,
    auth = excluded.auth,
    device_label = coalesce(excluded.device_label, push_subscriptions.device_label),
    user_agent = coalesce(excluded.user_agent, push_subscriptions.user_agent),
    is_active = true,
    last_seen_at = clock_timestamp(),
    updated_at = clock_timestamp()
  where push_subscriptions.user_id = v_user_id
  returning * into v_row;

  if not found then
    raise exception 'Push subscription cannot be registered for this account' using errcode = '42501';
  end if;

  return v_row;
end;
$$;

revoke all on function public.register_push_subscription(uuid, text, text, text, text, text) from public, anon;
grant execute on function public.register_push_subscription(uuid, text, text, text, text, text) to authenticated;

-- Reuse effective staff identity for device metadata and device removal.
create or replace view public.push_subscriptions_v as
select
  s.id,
  s.client_uuid,
  s.user_id,
  u.full_name as user_name,
  u.primary_role as user_role,
  s.endpoint,
  s.device_label,
  s.user_agent,
  s.is_active,
  s.last_seen_at,
  s.created_at,
  s.updated_at
from public.push_subscriptions s
join public.users u on u.id = s.user_id
where (s.user_id = public.auth_user_id() and public.auth_is_staff())
   or public.auth_user_role() in ('Owner', 'Admin');

create or replace function public.unregister_push_subscription(p_endpoint text)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user_id uuid := public.auth_user_id();
  v_updated integer;
begin
  if v_user_id is null or not public.auth_is_staff() then
    raise exception 'A signed-in staff session is required to unregister a push subscription'
      using errcode = '42501';
  end if;

  update public.push_subscriptions
     set is_active = false, updated_at = clock_timestamp()
   where endpoint = btrim(p_endpoint)
     and (user_id = v_user_id or public.auth_user_role() in ('Owner', 'Admin'));

  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

-- Source: docs/security/notification-dispatch-claims-draft.sql
-- REVIEW DRAFT: isolated database only. Generate canonical migration before rollout.
-- This is an at-most-one automatic attempt ledger, NOT an exactly-once delivery receipt.
create table public.notification_dispatch_claims (
  channel text not null check (channel in ('morning_digest','push')),
  event_key text not null check (length(event_key) between 1 and 160 and event_key = btrim(event_key)),
  recipient_id uuid not null,
  claimed_at timestamptz not null default clock_timestamp(),
  primary key (channel,event_key,recipient_id)
);
alter table public.notification_dispatch_claims enable row level security;
revoke all on public.notification_dispatch_claims from public, anon, authenticated, service_role;
grant insert, select on public.notification_dispatch_claims to service_role;

create function public.claim_notification_dispatch(p_channel text,p_event_key text,p_recipient_id uuid)
returns boolean language sql security invoker set search_path = public, pg_temp
as $$
  with inserted as (
    insert into public.notification_dispatch_claims(channel,event_key,recipient_id)
    values (p_channel,p_event_key,p_recipient_id)
    on conflict (channel,event_key,recipient_id) do nothing
    returning 1
  )
  select exists(select 1 from inserted);
$$;
revoke all on function public.claim_notification_dispatch(text,text,uuid) from public, anon, authenticated, service_role;
grant execute on function public.claim_notification_dispatch(text,text,uuid) to service_role;

-- Source: docs/security/expired-push-device-draft.sql
-- REVIEW DRAFT ONLY: exercise in isolated databases, not hosted Supabase.
-- A trusted transport can deactivate only the exact subscription version it attempted.
grant select(id, updated_at, is_active), update(is_active, updated_at)
  on public.push_subscriptions to service_role;

create function public.deactivate_expired_push_subscription(
  p_subscription_id uuid, p_observed_updated_at timestamptz, p_provider_status integer
) returns boolean language sql security invoker set search_path = ''
as $$
  with changed as (
    update public.push_subscriptions
       set is_active = false, updated_at = clock_timestamp()
     where id = p_subscription_id
       and updated_at = p_observed_updated_at
       and is_active = true
       and p_provider_status in (404, 410)
    returning id
  )
  select exists(select 1 from changed);
$$;
revoke all on function public.deactivate_expired_push_subscription(uuid,timestamptz,integer)
  from public, anon, authenticated, service_role;
grant execute on function public.deactivate_expired_push_subscription(uuid,timestamptz,integer)
  to service_role;

-- Source: docs/security/morning-digest-access-draft.sql
-- REVIEW DRAFT ONLY: do not apply to hosted projects.
create or replace function public.get_morning_digest(
  p_user_id uuid,
  p_target_date date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user record;
  v_can_view_money boolean;
  v_npt_now timestamp;
  v_target_date date;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_pickups jsonb := '[]'::jsonb;
  v_returns jsonb := '[]'::jsonb;
  v_overdue jsonb := '[]'::jsonb;
  v_open_damage jsonb := '[]'::jsonb;
  v_shift_handovers jsonb := '[]'::jsonb;
  v_payments_due jsonb := '[]'::jsonb;
  v_low_stock jsonb := '[]'::jsonb;
  v_total_items int := 0;
begin
  if p_user_id is null then
    raise exception 'p_user_id is required';
  end if;

  -- Company-wide snapshot: no direct client access, including self.
  -- Service callers may generate it only for an eligible global-scope recipient.
  if current_setting('role', true) is distinct from 'service_role' then
    raise exception 'Digest access denied' using errcode = '42501';
  end if;

  select
    u.id,
    u.full_name,
    u.email,
    u.primary_role::text
  into v_user
  from public.users u
  where u.id = p_user_id and u.is_active = true and u.deactivated_at is null
    and u.primary_role::text in ('Owner','Admin');

  if not found then
    raise exception 'Digest access denied' using errcode = '42501';
  end if;

  -- Law 6: Money blindness
  v_can_view_money := lower(coalesce(v_user.primary_role, '')) not in (
    'warehouse', 'technician', 'driver', 'client'
  );

  v_npt_now := (now() at time zone 'Asia/Kathmandu');
  v_target_date := coalesce(p_target_date, v_npt_now::date);

  v_day_start := (v_target_date::text || ' 06:00:00+05:45')::timestamptz;
  v_day_end   := ((v_target_date + 1)::text || ' 05:59:59.999+05:45')::timestamptz;

  -- 1. Pickups scheduled today
  select coalesce(jsonb_agg(item order by (item->>'pickup_at')::timestamptz asc), '[]'::jsonb)
  into v_pickups
  from (
    select jsonb_build_object(
      'id', b.id,
      'booking_no', b.booking_no,
      'client_name', coalesce(c.name, 'Unknown Client'),
      'pickup_at', b.pickup_at,
      'pickup_time', to_char(b.pickup_at at time zone 'Asia/Kathmandu', 'HH24:MI'),
      'delivery_type', b.delivery_type,
      'stage', b.stage::text
    ) as item
    from public.bookings b
    left join public.clients c on c.id = b.client_id
    where b.pickup_at >= v_day_start
      and b.pickup_at <= v_day_end
      and b.cancelled_at is null
  ) q;

  -- 2. Returns scheduled today
  select coalesce(jsonb_agg(item order by (item->>'return_at')::timestamptz asc), '[]'::jsonb)
  into v_returns
  from (
    select jsonb_build_object(
      'id', b.id,
      'booking_no', b.booking_no,
      'client_name', coalesce(c.name, 'Unknown Client'),
      'return_at', b.return_at,
      'return_time', to_char(b.return_at at time zone 'Asia/Kathmandu', 'HH24:MI'),
      'delivery_type', b.delivery_type,
      'stage', b.stage::text
    ) as item
    from public.bookings b
    left join public.clients c on c.id = b.client_id
    where b.return_at >= v_day_start
      and b.return_at <= v_day_end
      and b.cancelled_at is null
  ) q;

  -- 3. Overdue returns
  select coalesce(jsonb_agg(item order by (item->>'return_at')::timestamptz asc), '[]'::jsonb)
  into v_overdue
  from (
    select jsonb_build_object(
      'id', b.id,
      'booking_no', b.booking_no,
      'client_name', coalesce(c.name, 'Unknown Client'),
      'return_at', b.return_at,
      'stage', b.stage::text
    ) as item
    from public.bookings b
    left join public.clients c on c.id = b.client_id
    where b.return_at < v_day_start
      and b.stage in ('On Rent')
      and b.cancelled_at is null
      and b.actual_return_at is null
  ) q;

  -- 4. Open damage findings
  select coalesce(jsonb_agg(item order by (item->>'created_at')::timestamptz desc), '[]'::jsonb)
  into v_open_damage
  from (
    select jsonb_build_object(
      'id', df.id,
      'damage_type', df.damage_type,
      'severity', df.severity,
      'description', df.description,
      'approval_state', df.approval_state::text,
      'created_at', df.created_at,
      'estimated_cost_paisa', case when v_can_view_money then round(coalesce(df.estimated_cost, 0) * 100)::bigint else null end
    ) as item
    from public.damage_findings df
    where df.approval_state = 'Pending Approval'
      and df.voided_at is null
  ) q;

  -- 5. Pending shift handovers
  select coalesce(jsonb_agg(item order by (item->>'created_at')::timestamptz desc), '[]'::jsonb)
  into v_shift_handovers
  from (
    select jsonb_build_object(
      'id', sh.id,
      'shift_code', sh.shift_code,
      'shift_date', sh.shift_date,
      'from_user_name', sh.from_user_name,
      'notes', sh.notes,
      'status', sh.status,
      'created_at', sh.created_at
    ) as item
    from public.shift_handovers sh
    where sh.status = 'pending'
      and sh.archived_at is null
  ) q;

  -- 6. Payments due today (money roles only, Law 6)
  if v_can_view_money then
    select coalesce(jsonb_agg(item order by (item->>'due_date')::date asc), '[]'::jsonb)
    into v_payments_due
    from (
      select jsonb_build_object(
        'id', inv.id,
        'invoice_no', inv.invoice_no,
        'booking_id', inv.booking_id,
        'client_name', coalesce(c.name, 'Unknown Client'),
        'due_date', inv.due_date,
        'outstanding_paisa', round(coalesce(inv.outstanding_amount, 0) * 100)::bigint,
        'status', inv.status::text
      ) as item
      from public.invoices inv
      left join public.clients c on c.id = inv.client_id
      where inv.due_date = v_target_date
        and inv.status in ('Draft', 'Sent', 'Partially Paid')
        and inv.outstanding_amount > 0
        and inv.voided_at is null
    ) q;
  else
    v_payments_due := '[]'::jsonb;
  end if;

  -- 7. Low stock items (at or below reorder_level)
  select coalesce(jsonb_agg(item order by (item->>'total_quantity')::int asc), '[]'::jsonb)
  into v_low_stock
  from (
    select jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'total_quantity', p.total_quantity,
      'reorder_level', p.reorder_level,
      'tracking_mode', p.tracking_mode::text
    ) as item
    from public.products p
    where p.is_active = true
      and p.reorder_level is not null
      and p.reorder_level > 0
      and p.total_quantity <= p.reorder_level
  ) q;

  v_total_items := jsonb_array_length(v_pickups) +
                   jsonb_array_length(v_returns) +
                   jsonb_array_length(v_overdue) +
                   jsonb_array_length(v_open_damage) +
                   jsonb_array_length(v_shift_handovers) +
                   jsonb_array_length(v_payments_due) +
                   jsonb_array_length(v_low_stock);

  return jsonb_build_object(
    'recipient', jsonb_build_object(
      'user_id', v_user.id,
      'full_name', v_user.full_name,
      'email', v_user.email,
      'role', v_user.primary_role
    ),
    'target_date', v_target_date,
    'operational_day_start', v_day_start,
    'operational_day_end', v_day_end,
    'can_view_money', v_can_view_money,
    'has_scheduled_items', (v_total_items > 0),
    'empty_message', case when v_total_items = 0 then 'Nothing scheduled today' else null end,
    'total_items_count', v_total_items,
    'pickups', v_pickups,
    'returns', v_returns,
    'overdue', v_overdue,
    'open_damage', v_open_damage,
    'shift_handovers', v_shift_handovers,
    'payments_due', v_payments_due,
    'low_stock', v_low_stock
  );
end;
$$;

revoke all on function public.get_morning_digest(uuid, date) from public, anon, authenticated, service_role;
grant execute on function public.get_morning_digest(uuid, date) to service_role;

commit;
