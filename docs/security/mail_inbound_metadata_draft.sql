-- REVIEW ONLY. Allocate migration number after release integration.
-- Private inbound metadata, not email_log; body and attachments deliberately excluded.
-- Enable only after mailbox permissions, aliases, retention and provider key review.
begin;
create table public.mail_inbound_events (
  provider_email_id uuid primary key,
  event_id text not null unique check(length(event_id) between 1 and 256),
  alias text not null check(length(alias) between 3 and 320),
  sender_label text not null check(length(sender_label) between 1 and 998),
  subject text not null check(length(subject)<=998),
  occurred_at timestamptz not null,
  received_at timestamptz not null default now()
);
create index mail_inbound_alias_date_idx on public.mail_inbound_events(alias,occurred_at desc);
alter table public.mail_inbound_events enable row level security;
revoke all on public.mail_inbound_events from public,anon,authenticated,service_role;
grant select,insert on public.mail_inbound_events to service_role;
create function public.record_mail_inbound_event(
  p_event_id text,p_provider_email_id uuid,p_alias text,p_sender_label text,p_subject text,p_occurred_at timestamptz
) returns text language plpgsql security invoker set search_path='' as $$
declare v_count integer;
begin
  -- Alias allowlist is enforced in the signed-event Edge handler. Never call
  -- this private RPC from a browser or accept unauthenticated provider events.
  insert into public.mail_inbound_events(provider_email_id,event_id,alias,sender_label,subject,occurred_at)
    values(p_provider_email_id,p_event_id,p_alias,p_sender_label,p_subject,p_occurred_at)
    on conflict do nothing;
  get diagnostics v_count=row_count;
  return case when v_count=1 then 'stored' else 'duplicate' end;
end;
$$;
revoke all on function public.record_mail_inbound_event(text,uuid,text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.record_mail_inbound_event(text,uuid,text,text,text,timestamptz) to service_role;
commit;
-- No inbox read endpoint or permission widening until role/retention review.
