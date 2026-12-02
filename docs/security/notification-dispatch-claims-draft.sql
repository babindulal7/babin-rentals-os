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
