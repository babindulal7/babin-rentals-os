-- 0390_revert.sql - 26 Dec 2026
-- Rollback for 0390_collector_id_default_masking.sql.
begin;

drop function if exists public.reveal_collector_id(uuid, text);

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
    when public.auth_user_role() in ('Owner', 'Admin', 'Manager')
      or (public.auth_user_role() = 'Client' and cc.client_id = public.auth_client_id())
    then cc.id_number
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

commit;
