-- 0221_two_step_sign_in.sql — T1-17, written locally only (N-5).
--
-- The setting is deliberately false until Babin arms it after every money user
-- has enrolled. Once armed, auth_can_view_money() fails closed for money roles
-- whose Supabase Auth session is not AAL2. Floor roles remain money-blind.

begin;

create table if not exists public.mfa_enrollments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users(id),
  factor_id text not null,
  enrolled_at timestamptz not null default now(),
  reset_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint mfa_enrollments_factor_id_shape check (factor_id ~ '^[A-Za-z0-9_-]{1,128}$')
);

create index if not exists mfa_enrollments_user_idx on public.mfa_enrollments(user_id);
alter table public.mfa_enrollments enable row level security;

revoke all on public.mfa_enrollments from public, anon, authenticated;
grant select on public.mfa_enrollments to authenticated;

create policy mfa_enrollments_select on public.mfa_enrollments
  for select to authenticated
  using (
    user_id = auth_user_id()
    or auth_user_role() in ('Owner', 'Admin')
  );

create or replace function public.auth_two_step_sign_in_required()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((
    select s.value = 'true'::jsonb
    from public.settings s
    where s.key = 'twoStepSignInRequired'
      and s.scope = 'org'
      and s.location_id is null
    limit 1
  ), false);
$$;

revoke all on function public.auth_two_step_sign_in_required() from public, anon;
grant execute on function public.auth_two_step_sign_in_required() to authenticated;

-- B40: AAL2 alone is not permanent trust. The JWT must prove that TOTP was
-- presented on this session within the last 30 days. String-only AMR entries
-- cannot prove a time and therefore fail closed.
create or replace function public.auth_has_fresh_mfa()
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  with claims as (
    select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb as value
  )
  select coalesce((select
    value ->> 'aal' = 'aal2'
    and exists (
      select 1
      from jsonb_array_elements(coalesce(value -> 'amr', '[]'::jsonb)) entry
      where jsonb_typeof(entry) = 'object'
        and entry ->> 'method' in ('totp', 'mfa/totp')
        and coalesce(entry ->> 'timestamp', '') ~ '^[0-9]+$'
        and to_timestamp((entry ->> 'timestamp')::double precision) between now() - interval '30 days' and now()
    )
  from claims), false);
$$;
revoke all on function public.auth_has_fresh_mfa() from public, anon;
grant execute on function public.auth_has_fresh_mfa() to authenticated, service_role;

-- RULING 2026-11-04: when armed, money visibility requires fresh Supabase AAL2.
create or replace function public.auth_can_view_money()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth_user_role() not in ('Warehouse', 'Technician', 'Driver', 'Client')
    and (
      not public.auth_two_step_sign_in_required()
      or public.auth_has_fresh_mfa()
    );
$$;

comment on function public.auth_can_view_money() is
  'Law 6 plus T1-17: money roles require AAL2 when two-step sign-in is armed; floor roles remain blind.';

-- Existing permissive policies are ORed together. Keep their role grants and
-- enforce assurance as an additional requirement for payment reads and writes.
create policy payments_mfa_required on public.payments
  as restrictive for all to authenticated
  using (public.auth_can_view_money())
  with check (public.auth_can_view_money());

-- Keep existing portal ownership policies and floor permissions. This extra
-- requirement applies only to staff roles whose financial access needs MFA.
create function public.staff_finance_assurance_ok()
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select case when public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts')
    then public.auth_can_view_money() else true end;
$$;
revoke all on function public.staff_finance_assurance_ok() from public, anon;
grant execute on function public.staff_finance_assurance_ok() to authenticated, service_role;

create function public.require_staff_finance_assurance()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if not public.staff_finance_assurance_ok() then
    raise exception 'GATE:gate.mfa.finance|Verify your authenticator before changing financial records.';
  end if;
  return null;
end;
$$;
revoke all on function public.require_staff_finance_assurance() from public, anon, authenticated;

do $$
declare
  finance_table text;
begin
  foreach finance_table in array array[
    'invoices', 'invoice_lines', 'credit_notes', 'payments', 'payment_reversals',
    'security_deposits', 'deposit_movements', 'expenses', 'expense_reversals'
  ] loop
    if finance_table <> 'payments' then
      execute format('create policy staff_finance_mfa on public.%I as restrictive for all to authenticated using (public.staff_finance_assurance_ok()) with check (public.staff_finance_assurance_ok())', finance_table);
    end if;
    -- Definer RPCs bypass RLS. A statement trigger also covers those writes
    -- while the actor still resolves from the request identity.
    execute format('create trigger zz_staff_finance_mfa before insert or update or delete on public.%I for each statement execute function public.require_staff_finance_assurance()', finance_table);
  end loop;
end;
$$;

create function public.protect_mfa_setting()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.key = 'twoStepSignInRequired' and (
    jsonb_typeof(new.value) is distinct from 'boolean'
    or not public.auth_has_fresh_mfa()
  ) then
    raise exception 'GATE:gate.mfa.setting|Verify your authenticator before changing the two-step sign-in policy.';
  end if;
  return new;
end;
$$;
revoke all on function public.protect_mfa_setting() from public, anon, authenticated;
create trigger protect_mfa_setting before insert or update on public.settings
  for each row execute function public.protect_mfa_setting();

create or replace function public.record_mfa_enrollment(
  p_client_uuid uuid,
  p_factor_id text
) returns public.mfa_enrollments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.mfa_enrollments;
begin
  if p_client_uuid is null then
    raise exception 'GATE:gate.mfa.idempotency|An MFA enrollment requires a client UUID.' using errcode = 'P0001';
  end if;
  if auth_user_role() not in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts') then
    raise exception 'GATE:gate.mfa.role|Only money roles may enroll two-step sign-in.' using errcode = 'P0001';
  end if;
  if p_factor_id is null or p_factor_id !~ '^[A-Za-z0-9_-]{1,128}$' then
    raise exception 'GATE:gate.mfa.factor|The MFA factor id is invalid.' using errcode = 'P0001';
  end if;

  insert into public.mfa_enrollments (user_id, factor_id)
  values (auth_user_id(), p_factor_id)
  on conflict (user_id) do update
    set factor_id = excluded.factor_id,
        enrolled_at = now(),
        reset_at = null,
        updated_at = now()
  returning * into v_row;

  insert into public.audit_events (
    client_uuid, event_class, category, module, action, severity, status,
    table_name, record_id, actor_id, actor_role, new_values, reason
  ) values (
    p_client_uuid, 'session', 'Authentication', 'Authentication', 'Update',
    'Informational', 'Success', 'mfa_enrollments', v_row.id, auth_user_id(),
    auth_user_role(), jsonb_build_object('factor_id', p_factor_id), 'MFA enrolled'
  );
  return v_row;
end;
$$;

create or replace function public.reset_mfa_enrollment(
  p_client_uuid uuid,
  p_user_id uuid
) returns public.mfa_enrollments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.mfa_enrollments;
  v_target_role public.system_role;
begin
  if p_client_uuid is null or p_user_id is null then
    raise exception 'GATE:gate.mfa.reset_input|A reset needs a client UUID and target user.' using errcode = 'P0001';
  end if;
  select primary_role into v_target_role from public.users where id = p_user_id;
  if v_target_role is null then
    raise exception 'GATE:gate.mfa.reset_target|The target staff account was not found.' using errcode = 'P0001';
  end if;
  if auth_user_role() <> 'Owner'
     and not (auth_user_role() = 'Admin' and v_target_role in ('Manager', 'Coordinator', 'Accounts', 'Warehouse', 'Technician', 'Driver')) then
    raise exception 'GATE:gate.mfa.reset_role|This account cannot reset that factor.' using errcode = 'P0001';
  end if;
  update public.mfa_enrollments
     set reset_at = now(), updated_at = now()
   where user_id = p_user_id
   returning * into v_row;
  if not found then
    raise exception 'GATE:gate.mfa.reset_state|The target account has no enrolled factor.' using errcode = 'P0001';
  end if;
  insert into public.audit_events (
    client_uuid, event_class, category, module, action, severity, status,
    table_name, record_id, actor_id, actor_role, new_values, reason
  ) values (
    p_client_uuid, 'session', 'Authentication', 'Authentication', 'Update',
    'High', 'Success', 'mfa_enrollments', v_row.id, auth_user_id(),
    auth_user_role(), jsonb_build_object('target_user_id', p_user_id), 'MFA reset requested'
  );
  return v_row;
end;
$$;

revoke all on function public.record_mfa_enrollment(uuid, text), public.reset_mfa_enrollment(uuid, uuid) from public, anon;
grant execute on function public.record_mfa_enrollment(uuid, text) to authenticated;
-- The old metadata-only reset must never be callable by a signed-in browser.
revoke execute on function public.reset_mfa_enrollment(uuid, uuid) from authenticated;
grant select, update (reset_at, updated_at) on public.mfa_enrollments to service_role;
grant select (id, primary_role, is_active) on public.users to service_role;
grant select (client_uuid, actor_id, table_name, record_id, new_values)
  on public.audit_events to service_role;
create policy mfa_reset_audit_service_only on public.audit_events
  as restrictive for insert to authenticated
  with check (table_name <> 'mfa_factor_reset');

commit;
