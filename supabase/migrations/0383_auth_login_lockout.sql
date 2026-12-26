-- 0383_auth_login_lockout.sql - 25 Dec 2026
-- UAT-02 Phase C (WP-P0-6 / DEC-UAT2-8): Server-enforced 5-fail / 30-min login lockout.
--
-- Security controls:
--   - Stores only SHA-256 hash of normalized email (`email_hash`), never plaintext email or password.
--   - Deny-all RLS on `auth_login_attempts`; accessible only via SECURITY DEFINER RPCs.
--   - Uniform response for existing and non-existing accounts (zero account enumeration).
--   - No secrets or passwords logged.
--
-- Revert: supabase/rollbacks/0383_revert.sql.
-- NOT APPLIED to staging or live Supabase (N-5).

begin;

create table if not exists public.auth_login_attempts (
  email_hash      text primary key,
  failed_count    integer not null default 0 check (failed_count >= 0),
  locked_until    timestamptz,
  last_attempt_at timestamptz not null default now()
);

alter table public.auth_login_attempts enable row level security;
revoke all on public.auth_login_attempts from public, anon, authenticated;

create or replace function public.normalize_email_hash(p_email text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select encode(sha256(convert_to(lower(btrim(coalesce(p_email, ''))), 'UTF8')), 'hex');
$$;

revoke all on function public.normalize_email_hash(text) from public, anon, authenticated;

create or replace function public.check_login_lockout(p_email text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hash text;
  v_row  public.auth_login_attempts%rowtype;
  v_rem  integer := 0;
begin
  if p_email is null or btrim(p_email) = '' then
    return jsonb_build_object('locked', false, 'retry_after_seconds', 0);
  end if;

  v_hash := public.normalize_email_hash(p_email);
  select * into v_row from public.auth_login_attempts where email_hash = v_hash;

  if found and v_row.locked_until is not null and v_row.locked_until > now() then
    v_rem := greatest(1, ceil(extract(epoch from (v_row.locked_until - now())))::integer);
    return jsonb_build_object('locked', true, 'retry_after_seconds', v_rem);
  end if;

  return jsonb_build_object('locked', false, 'retry_after_seconds', 0);
end;
$$;

revoke all on function public.check_login_lockout(text) from public, anon, authenticated;
grant execute on function public.check_login_lockout(text) to service_role;

create or replace function public.record_login_attempt(p_email text, p_success boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hash       text;
  v_row        public.auth_login_attempts%rowtype;
  v_next_count integer;
  v_locked     timestamptz;
  v_rem        integer := 0;
begin
  if p_email is null or btrim(p_email) = '' then
    return jsonb_build_object('locked', false, 'retry_after_seconds', 0);
  end if;

  v_hash := public.normalize_email_hash(p_email);
  select * into v_row from public.auth_login_attempts where email_hash = v_hash for update;

  if found and v_row.locked_until is not null and v_row.locked_until > now() then
    v_rem := greatest(1, ceil(extract(epoch from (v_row.locked_until - now())))::integer);
    return jsonb_build_object('locked', true, 'retry_after_seconds', v_rem);
  end if;

  if coalesce(p_success, false) then
    if found then
      update public.auth_login_attempts
         set failed_count = 0, locked_until = null, last_attempt_at = now()
       where email_hash = v_hash;
    end if;
    return jsonb_build_object('locked', false, 'retry_after_seconds', 0);
  end if;

  v_next_count := case
    when not found then 1
    when v_row.locked_until is not null and v_row.locked_until <= now() then 1
    else v_row.failed_count + 1
  end;

  if v_next_count >= 5 then
    v_locked := now() + interval '30 minutes';
    v_rem := 1800;
  else
    v_locked := null;
    v_rem := 0;
  end if;

  insert into public.auth_login_attempts (email_hash, failed_count, locked_until, last_attempt_at)
  values (v_hash, v_next_count, v_locked, now())
  on conflict (email_hash) do update
    set failed_count = excluded.failed_count,
        locked_until = excluded.locked_until,
        last_attempt_at = excluded.last_attempt_at;

  return jsonb_build_object('locked', v_locked is not null, 'retry_after_seconds', v_rem);
end;
$$;

revoke all on function public.record_login_attempt(text, boolean) from public, anon, authenticated;
grant execute on function public.record_login_attempt(text, boolean) to service_role;

commit;
