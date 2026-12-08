-- ============================================================================
-- 0273_settings_floor_read_allowlist.sql — written 05 Dec 2026. NOT APPLIED to live (N-5).
--
-- WHY
-- ---
-- O-31 (owner, 4 Dec 2026): the database should hand each floor role only the settings it reads. Option 1
-- was chosen: today every non-money key stays readable, so this migration lists all of them for the
-- three floor roles. The effect is no change for any role today. A NEW key is hidden from the floor
-- roles until a later migration lists it. Money keys keep the rule from 0158, 0202 and 0249.
--
-- WHAT
-- ----
--   settings_floor_read_allowlist   one row per (floor role, key) the role may read. Written only by this
--                                   migration; no client role can read or write it.
--   settings_floor_may_read(key)    for a floor role: true only when its allowlist row exists. For every other
--                                   caller (including Client, which auth_is_staff() already excludes): true.
--   settings_select                 the 0158 rule plus settings_floor_may_read(key).
--
-- RULING 2026-12-04: R-12-04-B (O-31), option 1 (keep current access; new keys default-deny for floor roles).
-- REVERT: drop policy settings_select; recreate it as in 0158 (auth_is_staff() and (not is_money or
-- auth_can_view_money())); drop function settings_floor_may_read(text); drop table
-- settings_floor_read_allowlist. Nothing else references them.
-- ============================================================================

begin;

create table settings_floor_read_allowlist (
  floor_role  text  not null check (floor_role in ('Warehouse', 'Technician', 'Driver')),
  key         text  not null check (key ~ '^[A-Za-z][A-Za-z0-9]{0,63}$'),
  primary key (floor_role, key)
);

-- Rows mirror FLOOR_READ_ALLOWLIST in src/lib/settingsFloorRead.ts (a vitest test compares them).
insert into settings_floor_read_allowlist (floor_role, key) values
  ('Warehouse', 'businessDescription'),
  ('Warehouse', 'businessPhone'),
  ('Warehouse', 'crewPayoutTdsPercent'),
  ('Warehouse', 'dateFormat'),
  ('Warehouse', 'decimalPlaces'),
  ('Warehouse', 'defaultPickupTime'),
  ('Warehouse', 'defaultReturnTime'),
  ('Warehouse', 'evidenceRetentionDays'),
  ('Warehouse', 'managerApprovalRouting'),
  ('Warehouse', 'operationalDayStart'),
  ('Warehouse', 'organisationName'),
  ('Warehouse', 'ownerWhatsappNumber'),
  ('Warehouse', 'packingPhotosRequired'),
  ('Warehouse', 'packingTreeGrouping'),
  ('Warehouse', 'passwordPolicy'),
  ('Warehouse', 'rentalTurnaround'),
  ('Warehouse', 'resetNeededNextHours'),
  ('Warehouse', 'sessionTimeoutMinutes'),
  ('Warehouse', 'timeBetweenRentals'),
  ('Warehouse', 'unitAvailabilityRule'),
  ('Warehouse', 'vatNumber'),
  ('Warehouse', 'weekStarts'),
  ('Warehouse', 'managerApprovalsToOwner'),
  ('Warehouse', 'onlineBookingAway'),
  ('Warehouse', 'onlineBookingAwayMessage'),
  ('Warehouse', 'onlineBookingAwayResumeDate'),
  ('Warehouse', 'twoStepAuthRequired'),
  ('Technician', 'businessDescription'),
  ('Technician', 'businessPhone'),
  ('Technician', 'crewPayoutTdsPercent'),
  ('Technician', 'dateFormat'),
  ('Technician', 'decimalPlaces'),
  ('Technician', 'defaultPickupTime'),
  ('Technician', 'defaultReturnTime'),
  ('Technician', 'evidenceRetentionDays'),
  ('Technician', 'managerApprovalRouting'),
  ('Technician', 'operationalDayStart'),
  ('Technician', 'organisationName'),
  ('Technician', 'ownerWhatsappNumber'),
  ('Technician', 'packingPhotosRequired'),
  ('Technician', 'packingTreeGrouping'),
  ('Technician', 'passwordPolicy'),
  ('Technician', 'rentalTurnaround'),
  ('Technician', 'resetNeededNextHours'),
  ('Technician', 'sessionTimeoutMinutes'),
  ('Technician', 'timeBetweenRentals'),
  ('Technician', 'unitAvailabilityRule'),
  ('Technician', 'vatNumber'),
  ('Technician', 'weekStarts'),
  ('Technician', 'managerApprovalsToOwner'),
  ('Technician', 'onlineBookingAway'),
  ('Technician', 'onlineBookingAwayMessage'),
  ('Technician', 'onlineBookingAwayResumeDate'),
  ('Technician', 'twoStepAuthRequired'),
  ('Driver', 'businessDescription'),
  ('Driver', 'businessPhone'),
  ('Driver', 'crewPayoutTdsPercent'),
  ('Driver', 'dateFormat'),
  ('Driver', 'decimalPlaces'),
  ('Driver', 'defaultPickupTime'),
  ('Driver', 'defaultReturnTime'),
  ('Driver', 'evidenceRetentionDays'),
  ('Driver', 'managerApprovalRouting'),
  ('Driver', 'operationalDayStart'),
  ('Driver', 'organisationName'),
  ('Driver', 'ownerWhatsappNumber'),
  ('Driver', 'packingPhotosRequired'),
  ('Driver', 'packingTreeGrouping'),
  ('Driver', 'passwordPolicy'),
  ('Driver', 'rentalTurnaround'),
  ('Driver', 'resetNeededNextHours'),
  ('Driver', 'sessionTimeoutMinutes'),
  ('Driver', 'timeBetweenRentals'),
  ('Driver', 'unitAvailabilityRule'),
  ('Driver', 'vatNumber'),
  ('Driver', 'weekStarts'),
  ('Driver', 'managerApprovalsToOwner'),
  ('Driver', 'onlineBookingAway'),
  ('Driver', 'onlineBookingAwayMessage'),
  ('Driver', 'onlineBookingAwayResumeDate'),
  ('Driver', 'twoStepAuthRequired');

alter table settings_floor_read_allowlist enable row level security;
revoke all on settings_floor_read_allowlist from public, anon, authenticated;
-- No policy: only settings_floor_may_read() reads it, and that runs as the owner of this migration.

create or replace function settings_floor_may_read(p_key text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when auth_user_role()::text in ('Warehouse', 'Technician', 'Driver') then exists (
      select 1 from settings_floor_read_allowlist a
       where a.floor_role = auth_user_role()::text and a.key = p_key)
    else true
  end;
$$;

revoke all on function settings_floor_may_read(text) from public, anon;
grant execute on function settings_floor_may_read(text) to authenticated;

drop policy if exists settings_select on settings;
create policy settings_select on settings for select to authenticated
  using (auth_is_staff() and (not is_money or auth_can_view_money()) and settings_floor_may_read(key));

commit;
