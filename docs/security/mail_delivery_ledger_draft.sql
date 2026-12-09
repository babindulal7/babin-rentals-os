-- REVIEW CANDIDATE ONLY. NOT a migration; allocate a fresh number via the
-- migration ledger after release-candidate integration and independent review.
-- Existing email_log rows remain immutable. No mailbox bodies in this ledger.
begin;
create table public.mail_delivery_events (
  event_id text primary key check (length(event_id) between 1 and 256),
  email_log_id uuid not null references public.email_log(id),
  provider_email_id uuid not null,
  status text not null check (status in ('scheduled','provider_accepted','delayed','delivered','bounced','complained','failed','suppressed')),
  occurred_at timestamptz not null,
  received_at timestamptz not null default now()
);
create index mail_delivery_events_log_idx on public.mail_delivery_events(email_log_id, occurred_at);
create table public.mail_delivery_quarantine (
  event_id text primary key check (length(event_id) between 1 and 256),
  provider_email_id uuid not null,
  occurred_at timestamptz not null,
  received_at timestamptz not null default now()
);
alter table public.mail_delivery_events enable row level security;
alter table public.mail_delivery_quarantine enable row level security;
revoke all on public.mail_delivery_events, public.mail_delivery_quarantine from public, anon, authenticated, service_role;
grant select, insert on public.mail_delivery_events, public.mail_delivery_quarantine to service_role;

-- Match the trusted provider receipt used by release candidate #552.
-- Account-wide unrelated events are quarantined without recipient/body/subject.
-- A subsequent verified provider replay may bind the event once a receipt exists.
create function public.record_mail_delivery_event(
  p_event_id text, p_provider_email_id uuid, p_recipient text,
  p_status text, p_occurred_at timestamptz
) returns text language plpgsql security invoker set search_path = '' as $$
declare
  v_matches uuid[];
  v_inserted integer;
begin
  if p_event_id is null or length(p_event_id) not between 1 and 256
     or p_provider_email_id is null or p_recipient is null
     or length(p_recipient) not between 3 and 320 or p_occurred_at is null
     or p_status is null or p_status not in ('scheduled','provider_accepted','delayed','delivered','bounced','complained','failed','suppressed')
  then raise exception 'Invalid delivery event' using errcode='22023'; end if;
  if exists (select 1 from public.mail_delivery_events where event_id=p_event_id) then
    return 'duplicate';
  end if;
  select array_agg(id) into v_matches from (
    select id from public.email_log
    where metadata->>'provider'='resend'
      and metadata->>'provider_email_id'=p_provider_email_id::text
      and lower(recipient_email)=lower(p_recipient)
      and status='sent'
    limit 2
  ) matched;
  if coalesce(cardinality(v_matches),0) <> 1 then
    insert into public.mail_delivery_quarantine(event_id,provider_email_id,occurred_at)
      values(p_event_id,p_provider_email_id,p_occurred_at)
      on conflict(event_id) do nothing;
    return 'quarantined';
  end if;
  insert into public.mail_delivery_events(event_id,email_log_id,provider_email_id,status,occurred_at)
    values(p_event_id,v_matches[1],p_provider_email_id,p_status,p_occurred_at)
    on conflict(event_id) do nothing;
  get diagnostics v_inserted = row_count;
  return case when v_inserted=1 then 'stored' else 'duplicate' end;
end;
$$;
revoke all on function public.record_mail_delivery_event(text,uuid,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.record_mail_delivery_event(text,uuid,text,text,timestamptz) to service_role;

-- No client-facing views or grants. Suppression must be checked at dispatch
-- using this append-only evidence + existing consent/unsubscribe policy.
create function public.mail_delivery_is_suppressed(p_recipient text)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(
    select 1 from public.mail_delivery_events e
    join public.email_log l on l.id=e.email_log_id
    where lower(l.recipient_email)=lower(p_recipient)
    and e.status in ('bounced','complained','suppressed')
  )
$$;
revoke all on function public.mail_delivery_is_suppressed(text) from public, anon, authenticated;
grant execute on function public.mail_delivery_is_suppressed(text) to service_role;
commit;
-- Local gate: prove service_role can select email_log and execute RPC; all
-- browser roles cannot read/insert/execute; duplicate/replay/wrong recipient/
-- missing receipt/ambiguous receipt tests; no live application authorized.
