-- 0296_booking_rules.sql
-- CFG-04 booking rules (docs/audits/COMPETITOR_CONFIGURATION_BENCHMARK.md §3 "Adopt" 1–2).
-- Owner-configurable limits on how long and how far ahead a booking may be, enforced by the database.
--
-- Settings (all organisation-wide, not money; registry: src/lib/settingsStore.ts, bounds: 0293):
--   bookingMinRentalDays   1  = no extra rule (Law 9 already requires at least 1 day). 1–365.
--   bookingMaxRentalDays   0  = off. 0–3650.
--   bookingMinNoticeHours  0  = off. 0–720. Online requests only (see below).
--   bookingMaxAdvanceDays  0  = off. 0–1095.
--   bookingRulesScope      'Online requests only' (default) | 'Online requests and staff bookings'.
--
-- Every default leaves behaviour exactly as today: no rule is on until the owner turns it on.
-- RULING 2026-12-12 engineering (E-6): the mechanism only; no limit is chosen here (B-5).
--
-- Where it is enforced
--   1. booking_requests (online requests from submit_booking_request): every rule.
--      A request has dates, not times, so its rental days are (end - start + 1) — the same count
--      submit_booking_request already prices with (0265) — and its pickup instant is the start of
--      the rental day on start_date (operationalDayStart, Kathmandu time).
--   2. bookings, only when bookingRulesScope = 'Online requests and staff bookings', and only for a
--      signed-in staff write (auth_user_role() is not null). System and import writes, such as the
--      Booqable bridge, are never refused. Minimum notice does NOT apply to staff bookings: staff
--      take walk-ins and confirm online requests after they arrive, and a notice rule measured at
--      confirmation would refuse a request that met it when it was made.
--      Rental days use the booking's own rental_day_start (0238), exactly like rentalDaysBetween().
--   Inserts only. Changing an existing booking's dates is a staff decision (change_booking) and
--   rules apply prospectively (contract §6).
--
-- Not done here (recorded as CFG-D11): products.min_rental_days is stored and editable on every
-- product but enforced nowhere. Turning it on could refuse bookings for existing products.
--
-- Ledger: docs/plans/MIGRATION_LEDGER.md row 0296. N-5: written, not applied.
-- REVERT: drop trigger trg_bookings_booking_rules on public.bookings;
--         drop trigger trg_booking_requests_booking_rules on public.booking_requests;
--         drop function public.trg_bookings_booking_rules(); drop function public.trg_booking_requests_booking_rules();
--         drop function public.booking_rules_problem(integer, timestamptz, timestamptz, boolean);
--         drop function public.booking_rule_number(jsonb, numeric); drop function public.rental_days_between(timestamptz, timestamptz, integer);

begin;

-- The SQL twin of src/lib/rentalDays.ts rentalDaysBetween(). Half-open [pickup, return), shifted by
-- the rental-day start (minutes after Kathmandu midnight). Minimum 1 day (Law 9).
create or replace function public.rental_days_between(
  p_pickup timestamptz,
  p_return timestamptz,
  p_day_start_minutes integer default 360
) returns integer
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select case
    when p_pickup is null or p_return is null or p_return <= p_pickup then null
    else greatest(
      1,
      (floor(((extract(epoch from p_return) * 1000) - 1 - ((coalesce(p_day_start_minutes, 360) - 345) * 60000)) / 86400000)
       - floor(((extract(epoch from p_pickup) * 1000) - ((coalesce(p_day_start_minutes, 360) - 345) * 60000)) / 86400000)
       + 1)::integer
    )
  end
$$;

comment on function public.rental_days_between(timestamptz, timestamptz, integer) is
  'Rental days for [pickup, return) under a rental-day start in minutes after Kathmandu midnight. Twin of rentalDaysBetween() in src/lib/rentalDays.ts.';

-- A booking-rule setting value as a whole number, or the default when it is missing or not a number.
create or replace function public.booking_rule_number(p_value jsonb, p_default numeric)
returns numeric
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select case when (p_value #>> '{}') ~ '^[0-9]+(\.[0-9]+)?$' then (p_value #>> '{}')::numeric else p_default end
$$;

-- The first rule a booking breaks, as 'code|message', or null when it breaks none.
create or replace function public.booking_rules_problem(
  p_rental_days integer,
  p_pickup timestamptz,
  p_now timestamptz,
  p_check_notice boolean
) returns text
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_min_days numeric := 1;
  v_max_days numeric := 0;
  v_notice_h numeric := 0;
  v_advance_d numeric := 0;
begin
  select booking_rule_number(s.value, 1) into v_min_days from settings s
   where s.key = 'bookingMinRentalDays' and s.scope = 'org' and s.location_id is null;
  select booking_rule_number(s.value, 0) into v_max_days from settings s
   where s.key = 'bookingMaxRentalDays' and s.scope = 'org' and s.location_id is null;
  select booking_rule_number(s.value, 0) into v_notice_h from settings s
   where s.key = 'bookingMinNoticeHours' and s.scope = 'org' and s.location_id is null;
  select booking_rule_number(s.value, 0) into v_advance_d from settings s
   where s.key = 'bookingMaxAdvanceDays' and s.scope = 'org' and s.location_id is null;
  v_min_days := coalesce(v_min_days, 1);
  v_max_days := coalesce(v_max_days, 0);
  v_notice_h := coalesce(v_notice_h, 0);
  v_advance_d := coalesce(v_advance_d, 0);
  if p_rental_days is not null and v_min_days > 1 and p_rental_days < v_min_days then
    return 'min_days|Bookings must be at least ' || v_min_days::integer || ' rental days.';
  end if;
  if p_rental_days is not null and v_max_days > 0 and p_rental_days > v_max_days then
    return 'max_days|Bookings can be at most ' || v_max_days::integer || ' rental days.';
  end if;
  if p_check_notice and p_pickup is not null and v_notice_h > 0
     and p_pickup < p_now + make_interval(secs => (v_notice_h * 3600)::double precision) then
    return 'min_notice|Pickup must be at least ' || v_notice_h::integer || ' hours from now.';
  end if;
  if p_pickup is not null and v_advance_d > 0
     and p_pickup > p_now + make_interval(days => v_advance_d::integer) then
    return 'max_advance|Bookings can start at most ' || v_advance_d::integer || ' days ahead.';
  end if;
  return null;
end;
$$;

-- 1. Online requests ------------------------------------------------------------------------------
create or replace function public.trg_booking_requests_booking_rules()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_start_text text;
  v_pickup timestamptz;
  v_problem text;
begin
  select coalesce(
           (select s.value #>> '{}' from settings s
             where s.key = 'operationalDayStart' and s.scope = 'org' and s.location_id is null),
           '06:00')
    into v_start_text;
  if v_start_text !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    v_start_text := '06:00';
  end if;
  v_pickup := (NEW.start_date::timestamp + v_start_text::time) at time zone 'Asia/Kathmandu';

  v_problem := booking_rules_problem((NEW.end_date - NEW.start_date) + 1, v_pickup, now(), true);
  if v_problem is not null then
    raise exception 'GATE:gate.booking_rules.%', v_problem using errcode = 'P0001';
  end if;
  return NEW;
end;
$$;

drop trigger if exists trg_booking_requests_booking_rules on public.booking_requests;
create trigger trg_booking_requests_booking_rules
  before insert on public.booking_requests
  for each row execute function public.trg_booking_requests_booking_rules();

-- 2. Staff bookings (opt-in) ----------------------------------------------------------------------
create or replace function public.trg_bookings_booking_rules()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_scope text;
  v_problem text;
begin
  select s.value #>> '{}' into v_scope
    from settings s
   where s.key = 'bookingRulesScope' and s.scope = 'org' and s.location_id is null;
  if coalesce(v_scope, 'Online requests only') <> 'Online requests and staff bookings' then
    return NEW;
  end if;
  if auth_user_role() is null then
    return NEW;   -- system, import and bridge writes are never refused
  end if;

  v_problem := booking_rules_problem(
    rental_days_between(NEW.pickup_at, NEW.return_at, NEW.rental_day_start),
    NEW.pickup_at, now(), false);
  if v_problem is not null then
    raise exception 'GATE:gate.booking_rules.%', v_problem using errcode = 'P0001';
  end if;
  return NEW;
end;
$$;

drop trigger if exists trg_bookings_booking_rules on public.bookings;
create trigger trg_bookings_booking_rules
  before insert on public.bookings
  for each row execute function public.trg_bookings_booking_rules();

-- The two pure helpers are only called inside the SECURITY DEFINER functions above,
-- so anonymous callers need no direct EXECUTE (function-leak gate, check:pglite).
revoke all on function public.rental_days_between(timestamptz, timestamptz, integer) from public, anon;
revoke all on function public.booking_rule_number(jsonb, numeric) from public, anon;
revoke all on function public.booking_rules_problem(integer, timestamptz, timestamptz, boolean) from public, anon;
revoke all on function public.trg_booking_requests_booking_rules() from public, anon;
revoke all on function public.trg_bookings_booking_rules() from public, anon;
grant execute on function public.rental_days_between(timestamptz, timestamptz, integer) to authenticated;
grant execute on function public.booking_rules_problem(integer, timestamptz, timestamptz, boolean) to authenticated;

commit;
