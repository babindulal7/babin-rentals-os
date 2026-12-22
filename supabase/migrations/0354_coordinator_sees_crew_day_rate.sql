-- RULING 2026-12-22: Coordinator sees the crew day rate; TDS, net pay and payout notes stay with Owner, Admin, Manager, Accounts.

begin;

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
  case when public.crew_payout_visible() then tds_rate_percent else null::numeric end as tds_rate_percent,
  case when public.crew_payout_visible() then tds_amount else null::numeric end as tds_amount,
  case when public.crew_payout_visible() then net_payout else null::numeric end as net_payout,
  case when public.crew_payout_visible() then payout_notes else null::text end as payout_notes,
  paid_at,
  paid_by
from public.crew_bookings
where auth_is_staff();

commit;
