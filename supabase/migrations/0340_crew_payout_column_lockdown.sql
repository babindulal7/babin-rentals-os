-- 0340 — crew payout lockdown (RC-18, 22 Dec 2026). Enforces existing rules; adds no new policy.
-- Ported from 5e4abcf94 (its 0351); RC-20 adds the same lockdown for crew_assignments.
--
-- Approved rules: PERMISSIONS.md §5 Law 6, and K-a (line 752): Coordinator sees billed rates only, never
-- crew payout rates or TDS. Owner, Admin, Manager and Accounts see payouts and TDS.
--
-- Found on RC (787d196b1 / 1306fcad8), reproduced by rc18-money-probe.mjs:
--   1. 0199 granted SELECT on crew_bookings payout columns to authenticated. The row policy
--      (crew_bookings_all, 0036) admits every staff role, so Coordinator, Warehouse, Technician and
--      Driver could read net_payout, tds_amount and payout_notes from the base table.
--   2. crew_bookings_v masked payout columns with auth_can_view_money(), which also admits Coordinator,
--      so Coordinator saw net_payout, tds_amount, tds_rate_percent, payout_notes and day_rate.
--
-- Fix: (1) revoke those base-table column grants; (2) recreate crew_bookings_v with a stricter mask
-- (Owner, Admin, Manager, Accounts only, still behind auth_can_view_money()). Column order is unchanged.
-- day_rate is treated as a crew payout rate (0036 revoked it from the base table for this reason). This is
-- the stricter reading under B-1 and is flagged for owner confirmation.
-- paid_at and paid_by are left as they were.
--
-- Revert: supabase/rollbacks/0340_revert.sql.
-- RULING 2026-12-22: crew pay is read by Owner, Admin, Manager and Accounts only (K-a, B-1).

revoke select (payout_client_uuid, tds_rate_percent, tds_amount, net_payout, payout_notes, paid_at, paid_by)
  on public.crew_bookings from authenticated;

create or replace function public.crew_payout_visible()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $crew_payout$
  select public.auth_can_view_money()
     and public.auth_user_role()::text in ('Owner', 'Admin', 'Manager', 'Accounts')
$crew_payout$;

create or replace view public.crew_bookings_v as
select
  id,
  client_uuid,
  crew_booking_no,
  production_id,
  booking_id,
  crew_member_id,
  "position",
  case when public.crew_payout_visible() then day_rate else null::numeric end as day_rate,
  days,
  start_date,
  end_date,
  location,
  state,
  payout_state,
  conflict_override_by,
  conflict_override_reason,
  conflict_override_at,
  travel_warning_acknowledged_by,
  travel_warning_acknowledged_at,
  cancelled_at,
  cancel_reason,
  created_by,
  created_at,
  updated_at,
  case when public.crew_payout_visible() then tds_rate_percent else null::numeric end as tds_rate_percent,
  case when public.crew_payout_visible() then tds_amount else null::numeric end as tds_amount,
  case when public.crew_payout_visible() then net_payout else null::numeric end as net_payout,
  case when public.crew_payout_visible() then payout_notes else null::text end as payout_notes,
  paid_at,
  paid_by
from public.crew_bookings
where auth_is_staff();

grant select on public.crew_bookings_v to authenticated;

-- The helper is reachable only by authenticated sessions; anon and PUBLIC get no EXECUTE.
revoke execute on function public.crew_payout_visible() from public, anon;
grant execute on function public.crew_payout_visible() to authenticated;

do $guard$
begin
  if has_column_privilege('authenticated', 'public.crew_bookings', 'net_payout', 'SELECT')
     or has_column_privilege('authenticated', 'public.crew_bookings', 'tds_amount', 'SELECT')
     or has_column_privilege('authenticated', 'public.crew_bookings', 'payout_notes', 'SELECT') then
    raise exception '0340: authenticated still holds SELECT on a crew payout column of crew_bookings';
  end if;
end $guard$;

-- crew_assignments carries the same payout columns with the same grant and mask (0199).
revoke select (tds_rate_percent, tds_amount, net_payout, payout_notes, paid_at, paid_by)
  on public.crew_assignments from authenticated;

create or replace view public.crew_assignments_v as
select
  id,
  client_uuid,
  booking_id,
  crew_id,
  role_on_shoot,
  call_time,
  wrap_time,
  case when auth_can_view_money() then daily_rate else null::numeric end as daily_rate,
  days,
  case when auth_can_view_money() then line_total else null::numeric end as line_total,
  notes,
  created_at,
  created_by,
  updated_at,
  updated_by,
  payout_status,
  case when public.crew_payout_visible() then tds_rate_percent else null::numeric end as tds_rate_percent,
  case when public.crew_payout_visible() then tds_amount else null::numeric end as tds_amount,
  case when public.crew_payout_visible() then net_payout else null::numeric end as net_payout,
  case when public.crew_payout_visible() then payout_notes else null::text end as payout_notes,
  paid_at,
  paid_by,
  overtime_days,
  overtime_approved_by
from public.crew_assignments
where auth_is_staff();

grant select on public.crew_assignments_v to authenticated;
