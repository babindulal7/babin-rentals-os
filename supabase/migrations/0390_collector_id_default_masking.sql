-- 0390_collector_id_default_masking.sql - 26 Dec 2026
-- Owner policy WH-04 (approved 2026-12-26):
--   - Default-mask collector identification numbers in client_collectors_v for ALL staff roles.
--   - Provide explicitly authorized, audited reveal_collector_id(uuid, text) RPC writing an
--     immutable audit_events row on every unmasked read.
-- Revert: supabase/rollbacks/0390_revert.sql.
-- NOT APPLIED to staging or live Supabase (N-5).

begin;

create or replace view public.client_collectors_v as
select
  cc.id,
  cc.client_uuid,
  cc.client_id,
  cc.name,
  cc.phone,
  cc.role_title,
  cc.id_type,
  case
    when cc.id_number is null then null
    when public.auth_user_role() = 'Client' and cc.client_id = public.auth_client_id()
      then cc.id_number
    when public.auth_user_role() in ('Warehouse', 'Technician', 'Driver')
      then null
    else '••••-••••-' || right(cc.id_number, 4)
  end as id_number,
  case
    when public.auth_user_role() in ('Owner', 'Admin', 'Manager')
      or (public.auth_user_role() = 'Client' and cc.client_id = public.auth_client_id())
      then cc.evidence_file_id
    else null
  end as evidence_file_id,
  cc.is_active,
  cc.created_at,
  cc.created_by,
  cc.updated_at,
  cc.updated_by
from public.client_collectors cc
where (
  (public.auth_is_staff() and public.auth_user_role() <> 'Driver')
  or (public.auth_user_role() = 'Driver' and exists (
    select 1 from public.bookings b
    where b.client_id = cc.client_id
      and public.auth_driver_has_open_booking(b.id)
  ))
  or (public.auth_user_role() = 'Client' and cc.client_id = public.auth_client_id())
);

grant select on public.client_collectors_v to authenticated;
revoke select on public.client_collectors_v from public, anon;

create or replace function public.reveal_collector_id(
  p_collector_id uuid,
  p_reason       text
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor  uuid := public.auth_user_id();
  v_role   system_role := public.auth_user_role();
  v_reason text := btrim(coalesce(p_reason, ''));
  v_row    public.client_collectors%rowtype;
begin
  if v_actor is null or v_role is null
     or v_role not in ('Owner'::system_role, 'Admin'::system_role, 'Manager'::system_role) then
    raise exception 'GATE:gate.collector.reveal_denied|Only Owner, Admin, or Manager may reveal an unmasked collector ID number.'
      using errcode = '42501';
  end if;

  if char_length(v_reason) < 10 then
    raise exception 'GATE:gate.collector.reveal_reason|A reason of at least 10 characters is required to reveal a collector ID number.'
      using errcode = '22023';
  end if;

  select * into v_row from public.client_collectors where id = p_collector_id;
  if not found then
    raise exception 'GATE:gate.collector.not_found|Collector not found.' using errcode = 'P0002';
  end if;

  if v_role = 'Manager'::system_role and not exists (
    select 1 from public.bookings b
     where b.client_id = v_row.client_id
       and b.branch_id = public.auth_user_branch_id()
  ) then
    raise exception 'GATE:gate.collector.branch_denied|Managers can only reveal collector IDs for clients in their assigned branch.'
      using errcode = '42501';
  end if;

  insert into public.audit_events (
    client_uuid, event_class, module, category, action, severity, status,
    table_name, record_id, actor_id, actor_role, branch_id, reason, new_values
  ) values (
    gen_random_uuid(), 'override', 'Clients', 'Administration', 'Export', 'Medium', 'Success',
    'client_collectors', v_row.id, v_actor, v_role, public.auth_user_branch_id(), v_reason,
    jsonb_build_object('event', 'collector_id_revealed', 'revealed_field', 'id_number', 'collector_id', v_row.id)
  );

  return v_row.id_number;
end;
$$;

revoke all on function public.reveal_collector_id(uuid, text) from public, anon;
grant execute on function public.reveal_collector_id(uuid, text) to authenticated;

commit;
