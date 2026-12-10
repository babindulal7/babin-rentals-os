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
