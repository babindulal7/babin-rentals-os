-- =============================================================================
-- 0295_definer_views_staff_scope.sql — 13 Dec 2026
-- Follow-up to 0292. Settles A-1..A-5 of
-- docs/verification/DEFINER_VIEWS_REVIEW_2026-12-13.md: which staff each of
-- the open definer views shows rows to. Rule used: the base table's own RLS
-- rule (B-1, stricter wins), widened only where a screen or check:lifecycle
-- needs it. Masks (Law 6 money, ID numbers) are unchanged.
--
-- A-1 booking_requests_v   staff rows: Owner, Admin, Manager, Coordinator,
--                          Accounts (table rule) + Warehouse (Rentals queue
--                          screen and check:lifecycle "Warehouse can view
--                          request in queue"). Technician and Driver lose the
--                          queue. The sender still sees their own requests.
-- A-2 consumable_restock_movements_v
--                          unchanged: all staff, cost masked. check:lifecycle
--                          asserts Warehouse reads it with NULL cost; the
--                          asset detail screen shows it to the floor.
-- A-3 online_profiles_v    rows: the person themselves, or Owner, Admin,
--                          Manager, Coordinator, Warehouse. Warehouse stays
--                          because the T7-03 spec and lifecycle check L95
--                          give it a masked read (PAN null, ID number
--                          masked, no ID path). Technician, Driver and
--                          Accounts lose the list. No staff screen reads
--                          this view (only the client's own portal page).
-- A-4 vehicle_fuel_logs_v  rows: Owner, Admin, Manager, Coordinator,
--                          Warehouse. This is live's definition; main/staging
--                          also showed Technician and Accounts. Driver stays
--                          out (outer filter, as before). No screen reads it.
-- A-5 staff_directory_v    rows: all active staff (needed by the handover
--                          sheet and reset workspace dropdowns). Contact,
--                          PIN and sign-in columns Owner/Admin only. The
--                          direct auth.users join (live; Supabase linter
--                          auth_users_exposed) is replaced by the helper
--                          get_staff_auth_account_status(uuid), Owner/Admin
--                          only, as proposed in
--                          docs/security/patches/01_REPLACE_STAFF_DIRECTORY_AUTH_USERS_JOIN.sql.
--                          Staging had that helper but an Owner/Admin-only
--                          row filter, which empties the floor dropdowns;
--                          this restores all-staff rows there.
--
-- Effect on live: Technician/Driver no longer see online requests;
-- Technician/Driver/Accounts no longer see portal profiles;
-- no one's screen reads the last two views. Applying needs Babin's yes (N-5).
-- =============================================================================

-- A-1
create or replace view public.booking_requests_v as
select
  r.id,
  r.request_number,
  r.client_name,
  r.client_email,
  r.client_phone,
  r.project_name,
  r.shoot_location,
  r.start_date,
  r.end_date,
  r.fulfillment_type,
  r.delivery_zone_id,
  r.delivery_address,
  r.status,
  r.decline_reason,
  r.booking_id,
  r.requester_auth_uid,
  r.client_id,
  r.portal_user_id,
  case when auth_can_view_money() or r.requester_auth_uid = auth.uid() then r.total_paisa else null end as total_paisa,
  case when auth_can_view_money() or r.requester_auth_uid = auth.uid() then r.vat_paisa else null end as vat_paisa,
  case when auth_can_view_money() or r.requester_auth_uid = auth.uid() then r.advance_due_paisa else null end as advance_due_paisa,
  r.created_at,
  r.updated_at
from public.booking_requests r
where public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts', 'Warehouse')
   or r.requester_auth_uid = (select auth.uid());

-- A-3
create or replace view public.online_profiles_v as
select
  op.auth_uid,
  op.name,
  op.phone,
  op.company,
  case
    when auth_can_view_money() or op.auth_uid = auth.uid() then op.pan
    else null::text
  end as pan,
  op.id_doc_type,
  case
    when auth_user_role() in ('Owner', 'Admin', 'Manager') or op.auth_uid = auth.uid() then op.id_doc_number
    when op.id_doc_number is not null then '••••-••••-'::text || right(op.id_doc_number, 4)
    else null::text
  end as id_doc_number,
  case
    when auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator') or op.auth_uid = auth.uid() then op.id_doc_path
    else null::text
  end as id_doc_path,
  op.id_doc_uploaded_at,
  op.created_at,
  op.updated_at
from public.online_profiles op
where op.auth_uid = auth.uid()
   or public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse');

-- A-4
create or replace view public.vehicle_fuel_logs_v as
select id, client_uuid, vehicle_id, fuel_date, odometer, fuel_liters, cost_amount,
       receipt_url, branch_id, recorded_by, created_at
from (
  select f.id,
         f.client_uuid,
         f.vehicle_id,
         f.fuel_date,
         f.odometer,
         f.fuel_liters,
         case when auth_can_view_money() then f.cost_amount else null::numeric end as cost_amount,
         f.receipt_url,
         f.branch_id,
         f.recorded_by,
         f.created_at
  from public.vehicle_fuel_logs f
  where public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Driver')
) scoped
where public.auth_user_role() <> 'Driver';

-- A-5: helper first, then the view.
create or replace function public.get_staff_auth_account_status(p_user_id uuid)
returns table (
  has_auth_account boolean,
  last_sign_in_at timestamptz,
  email_confirmed_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, auth, extensions, pg_temp
as $$
begin
  if not (public.auth_user_role() in ('Owner', 'Admin')) then
    return query select false, null::timestamptz, null::timestamptz;
    return;
  end if;
  return query
  select (au.id is not null), au.last_sign_in_at, au.email_confirmed_at
  from auth.users au
  where au.id = p_user_id;
end;
$$;

revoke all on function public.get_staff_auth_account_status(uuid) from public, anon;
grant execute on function public.get_staff_auth_account_status(uuid) to authenticated, service_role;

create or replace view public.staff_directory_v as
select
  u.id,
  u.full_name,
  u.employee_code,
  case when auth_user_role() in ('Owner', 'Admin') then u.email else null end as email,
  u.primary_role,
  u.department,
  case when auth_user_role() in ('Owner', 'Admin') then u.mobile else null end as mobile,
  u.branch_id,
  b.branch_code,
  b.name as branch_name,
  u.is_active,
  case when auth_user_role() in ('Owner', 'Admin') then (p.id is not null) else false end as has_pin,
  case when auth_user_role() in ('Owner', 'Admin') and p.locked_until > now() then p.locked_until else null end as pin_locked_until,
  case when auth_user_role() in ('Owner', 'Admin') then coalesce(p.rotated_at, p.set_at) else null end as pin_set_at,
  case when auth_user_role() in ('Owner', 'Admin') then (st.has_auth_account is true) else false end as has_auth_account,
  case when auth_user_role() in ('Owner', 'Admin') then st.last_sign_in_at else null end as last_sign_in_at,
  case when auth_user_role() in ('Owner', 'Admin') then st.email_confirmed_at else null end as email_confirmed_at
from public.users u
left join public.branches b on b.id = u.branch_id
left join public.staff_auth_pins p on p.user_id = u.id and p.revoked_at is null
left join lateral public.get_staff_auth_account_status(u.id) st
  on auth_user_role() in ('Owner', 'Admin')
where u.deactivated_at is null
  and u.is_active = true
  and public.auth_is_staff();

-- Grants: read-only for signed-in users, nothing for anon (as 0292).
do $$
declare v text;
begin
  foreach v in array array['booking_requests_v', 'online_profiles_v', 'vehicle_fuel_logs_v', 'staff_directory_v'] loop
    execute format('revoke all on public.%I from public, anon', v);
    execute format('revoke insert, update, delete, truncate, references, trigger on public.%I from authenticated', v);
    execute format('grant select on public.%I to authenticated', v);
  end loop;
end $$;

-- Post-conditions.
do $$
begin
  if pg_get_viewdef('public.booking_requests_v'::regclass) !~ 'Warehouse'
     or pg_get_viewdef('public.booking_requests_v'::regclass) ~ 'auth_is_staff' then
    raise exception '0295: booking_requests_v row filter not as expected';
  end if;
  if pg_get_viewdef('public.online_profiles_v'::regclass) ~ 'auth_is_staff' then
    raise exception '0295: online_profiles_v still shows every staff role';
  end if;
  if pg_get_viewdef('public.staff_directory_v'::regclass) ~ 'auth\.users' then
    raise exception '0295: staff_directory_v still joins auth.users';
  end if;
  if pg_get_viewdef('public.staff_directory_v'::regclass) !~ 'auth_is_staff' then
    raise exception '0295: staff_directory_v must list all staff';
  end if;
  if has_table_privilege('anon', 'public.staff_directory_v', 'SELECT')
     or has_function_privilege('anon', 'public.get_staff_auth_account_status(uuid)', 'EXECUTE') then
    raise exception '0295: anon can reach the staff directory';
  end if;
end $$;
