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
