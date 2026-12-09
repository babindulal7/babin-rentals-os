-- REVIEW ONLY. Apply to disposable test DB only; not a canonical migration.
-- T7-09: limits from ONLINE_BOOKING_SPEC section 11.
-- Inputs are server-generated HMAC-SHA256 hex keys with domain separation.
-- Never pass raw IP/email/phone/token/IDs or client-provided digests.
begin;
create table public.online_rate_limits (
  scope text not null check (scope in ('otp_email','otp_ip','submit_account','pay_request')),
  subject_hash text not null check (subject_hash ~ '^[0-9a-f]{64}$'),
  accepted_at timestamptz[] not null default '{}',
  touched_at timestamptz not null default clock_timestamp(),
  primary key (scope, subject_hash),
  check (cardinality(accepted_at) <= 20)
);
alter table public.online_rate_limits enable row level security;
revoke all on table public.online_rate_limits from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.online_rate_limits to service_role;
create index online_rate_limits_touched_idx on public.online_rate_limits(touched_at);

create function public.consume_online_rate_limit(p_scope text, p_subject_hash text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_limit integer;
  v_window interval;
  v_now timestamptz;
  v_recent timestamptz[];
begin
  if p_subject_hash is null or p_subject_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid rate-limit key' using errcode = '22023';
  end if;
  case p_scope
    when 'otp_email' then v_limit := 5; v_window := interval '1 hour';
    when 'otp_ip' then v_limit := 20; v_window := interval '1 hour';
    when 'submit_account' then v_limit := 10; v_window := interval '24 hours';
    when 'pay_request' then v_limit := 5; v_window := interval '1 hour';
    else raise exception 'Invalid rate-limit scope' using errcode = '22023';
  end case;
  insert into public.online_rate_limits(scope, subject_hash)
    values (p_scope, p_subject_hash)
    on conflict (scope, subject_hash) do nothing;
  -- Serialize contenders on the same key, then read DB clock, not caller time.
  select accepted_at into strict v_recent
    from public.online_rate_limits
    where scope = p_scope and subject_hash = p_subject_hash
    for update;
  v_now := clock_timestamp();
  select coalesce(array_agg(t order by t), '{}'::timestamptz[])
    into v_recent from unnest(v_recent) as u(t)
    where t > v_now - v_window;
  if cardinality(v_recent) >= v_limit then
    return false;
  end if;
  update public.online_rate_limits
    set accepted_at = array_append(v_recent, v_now), touched_at = v_now
    where scope = p_scope and subject_hash = p_subject_hash;
  return true;
end;
$$;
revoke all on function public.consume_online_rate_limit(text,text) from public, anon, authenticated, service_role;
grant execute on function public.consume_online_rate_limit(text,text) to service_role;
commit;

-- Integration gates: server derives keys from verified identity/trusted IP,
-- checks both OTP scopes, and treats DB failures/false as denial. Calls are
-- separate committed transactions BEFORE outbound work. Never use a caller
-- supplied timestamp or policy. The <=3 open requests limit is a separate
-- transactional booking check, not covered here. Guest key policy needs review.
-- Schedule reviewed retention of rows inactive > 48 hours; test concurrent
-- deletion/consumption and real multi-connection contention before release.
-- Payment remains disabled. This file does not grant or enable payment paths.
