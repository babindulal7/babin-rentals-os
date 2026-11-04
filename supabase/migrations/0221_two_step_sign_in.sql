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
security invoker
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

-- RULING 2026-11-04: when armed, money visibility requires Supabase AAL2.
create or replace function public.auth_can_view_money()
returns boolean
language sql
stable
as $$
  select auth_user_role() not in ('Warehouse', 'Technician', 'Driver', 'Client')
    and (
      not public.auth_two_step_sign_in_required()
      -- `request.jwt.claims` is populated by Supabase PostgREST and is also
      -- the portable seam used by the local PGlite gates; calling auth.jwt()
      -- directly would make the local lifecycle harness depend on Supabase's
      -- private auth schema.
      or coalesce((current_setting('request.jwt.claims', true)::jsonb ->> 'aal'), '') = 'aal2'
    );
$$;

comment on function public.auth_can_view_money() is
  'Law 6 plus T1-17: money roles require AAL2 when two-step sign-in is armed; floor roles remain blind.';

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
grant execute on function public.record_mfa_enrollment(uuid, text), public.reset_mfa_enrollment(uuid, uuid) to authenticated;

commit;
