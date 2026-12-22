-- Revert for 0340_crew_payout_column_lockdown.sql. Reopens the crew pay read; only for recovery.
begin;
grant select (payout_client_uuid, tds_rate_percent, tds_amount, net_payout, payout_notes, paid_at, paid_by) on public.crew_bookings to authenticated;
grant select (tds_rate_percent, tds_amount, net_payout, payout_notes, paid_at, paid_by) on public.crew_assignments to authenticated;
create or replace view public.crew_bookings_v as
select
  id,
  client_uuid,
  crew_booking_no,
  production_id,
  booking_id,
  crew_member_id,
  "position",
  case when auth_can_view_money() then day_rate else null::numeric end as day_rate,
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
  case when auth_can_view_money() then tds_rate_percent else null::numeric end as tds_rate_percent,
  case when auth_can_view_money() then tds_amount else null::numeric end as tds_amount,
  case when auth_can_view_money() then net_payout else null::numeric end as net_payout,
  case when auth_can_view_money() then payout_notes else null::text end as payout_notes,
  paid_at,
  paid_by
from public.crew_bookings
where auth_is_staff();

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
  case when auth_can_view_money() then tds_rate_percent else null::numeric end as tds_rate_percent,
  case when auth_can_view_money() then tds_amount else null::numeric end as tds_amount,
  case when auth_can_view_money() then net_payout else null::numeric end as net_payout,
  case when auth_can_view_money() then payout_notes else null::text end as payout_notes,
  paid_at,
  paid_by,
  overtime_days,
  overtime_approved_by
from public.crew_assignments
where auth_is_staff();

drop function if exists public.crew_payout_visible();
commit;
