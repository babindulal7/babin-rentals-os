-- =============================================================================
-- 0332_staff_profiles.sql: job title, reporting line, weekly holidays and working
-- schedule for a staff row. Direct writes to users closed for the API roles.
--
-- Centralized administration, CFG roadmap §0.4 step 2 (owner direction, 20 Dec 2026).
-- RULING 2026-12-20 (RULINGS-2026-12-20.md): the owner accepted the O-82 to O-86
-- defaults. Staff profile writes are Owner-only, the gate that set_staff_role and
-- set_staff_active already use (0101, R-27), applied under B-1 (stricter wins).
--
-- What users (0007) already holds, and this migration does NOT re-add:
-- employee_code, full_name, email, mobile, department, branch_id, warehouse_id,
-- is_active. What is added: job_title, reporting_manager_id, weekly_holidays and
-- working_schedule.
--
-- Nothing here grants authority. No capability check reads these columns, and a
-- reporting line does not give the manager any right.
--
-- Closing a gap found in the audit (CFG roadmap §0.1): 0120 gave Owner and Admin a
-- direct UPDATE policy on users. Its own header says it was meant for
-- primary_role, branch_id and deactivated_at only, but the policy lets any column be
-- written, so an Admin could set is_active on an Owner's row and bypass
-- set_staff_active (Owner only). From this migration, every write to users goes
-- through a SECURITY DEFINER RPC: set_staff_role and set_staff_active (0101), and
-- set_staff_profile below. The API roles get no INSERT or UPDATE on users. Creating a
-- sign-in identity still needs an Edge Function with the service key; it is not part
-- of this migration.
--
-- weekly_holidays uses 0 = Sunday to 6 = Saturday, the same numbering as EXTRACT(DOW).
-- working_schedule is an object keyed by 'sun'..'sat'. Each value is null (not working
-- that day) or {"start":"HH:MM","end":"HH:MM"} with start before end.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Close the direct write path on users for the API roles.
-- -----------------------------------------------------------------------------
drop policy if exists users_update_admin on users;
drop policy if exists users_insert_admin on users;
revoke insert, update on users from authenticated, anon;
-- service_role keeps its grants: Edge Functions and migrations run as it.
-- An Owner or Admin may still change their own display name (SEC-04, check-astra-phase0). Nothing else on the
-- row: not the role, the identity, the activity flag, or anyone else's name.
grant update (full_name) on users to authenticated;
drop policy if exists users_update_own_name on users;
create policy users_update_own_name on users
  for update to authenticated
  using (auth_user_role() in ('Owner', 'Admin'))
  with check (auth_user_role() in ('Owner', 'Admin'));

-- Row-level security skips rows the caller may not change, which would turn a refused write into a silent zero-row
-- update. This trigger refuses it explicitly, so another person's row is never changed by a browser session.
create or replace function guard_users_own_name()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if current_user in ('authenticated', 'anon') and old.id is distinct from auth_user_id() then
    raise exception 'permission denied for table users' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function guard_users_own_name() from public, anon, authenticated;
drop trigger if exists a00_own_name_only on users;
create trigger a00_own_name_only
  before update on users
  for each row execute function guard_users_own_name();

-- -----------------------------------------------------------------------------
-- 2. The profile table.
-- -----------------------------------------------------------------------------
create table staff_profiles (
  user_id              uuid         primary key references users (id),
  job_title            text         check (job_title is null or char_length(btrim(job_title)) between 1 and 80),
  reporting_manager_id uuid         references users (id),
  weekly_holidays      smallint[]   not null default '{}'::smallint[]
    check (weekly_holidays <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[] and cardinality(weekly_holidays) <= 6),
  working_schedule     jsonb        not null default '{}'::jsonb
    check (jsonb_typeof(working_schedule) = 'object'),
  last_client_uuid     uuid,
  created_at           timestamptz  not null default now(),
  created_by           uuid         references users (id),
  updated_at           timestamptz  not null default now(),
  updated_by           uuid         references users (id),

  constraint staff_profiles_not_own_manager check (reporting_manager_id is distinct from user_id)
);

comment on table staff_profiles is
  'Job title, reporting line, weekly holidays and working schedule for a staff row. Written only by set_staff_profile (Owner). Grants no authority (RULING 2026-12-20).';

-- Law 3: nothing is deleted. A profile is changed, never removed.
create or replace function reject_staff_profile_delete()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception 'Staff profiles are never deleted (Law 3). Change the profile instead.';
end;
$$;

drop trigger if exists trg_staff_profiles_no_delete on staff_profiles;
create trigger trg_staff_profiles_no_delete
  before delete on staff_profiles
  for each row execute function reject_staff_profile_delete();
revoke execute on function reject_staff_profile_delete() from public, anon, authenticated;

-- Row access. Owner and Admin read every profile. Manager reads its own branch.
-- Anyone staff reads their own. Client has no staff row, so it matches none of
-- these predicates. There is no write policy: writes go through the RPC below.
alter table staff_profiles enable row level security;

drop policy if exists staff_profiles_read on staff_profiles;
create policy staff_profiles_read on staff_profiles
  for select
  using (
    auth_user_role() in ('Owner', 'Admin')
    or user_id = auth_user_id()
    or (
      auth_user_role() = 'Manager'
      and exists (
        select 1 from users u
         where u.id = staff_profiles.user_id
           and u.branch_id = auth_user_branch_id()
      )
    )
  );

revoke all on staff_profiles from public, anon, authenticated;
grant select on staff_profiles to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Read view for the Settings screen. security_invoker, so users' row policy and
--    the profile policy both apply to whoever reads it.
-- -----------------------------------------------------------------------------
create or replace view staff_profile_v with (security_invoker = true) as
select
  u.id                  as user_id,
  u.employee_code,
  u.full_name,
  u.email,
  u.mobile,
  u.department,
  u.primary_role,
  u.branch_id,
  u.is_active,
  p.job_title,
  p.reporting_manager_id,
  p.weekly_holidays,
  p.working_schedule,
  p.updated_at          as profile_updated_at
from users u
left join staff_profiles p on p.user_id = u.id;

revoke all on staff_profile_v from public, anon, authenticated;
grant select on staff_profile_v to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. The one write path for profile fields. Owner only. Idempotent on p_client_uuid
--    (Law 8). Refuses a reporting loop, an inactive or Client manager, an inactive
--    branch, a holiday that also has hours, and a bad schedule. Writes the audit row
--    in the same transaction.
-- -----------------------------------------------------------------------------
create or replace function set_staff_profile(
  p_user_id              uuid,
  p_client_uuid          uuid,
  p_full_name            text,
  p_mobile               text,
  p_employee_code        text,
  p_department           text,
  p_branch_id            uuid,
  p_job_title            text,
  p_reporting_manager_id uuid,
  p_weekly_holidays      smallint[],
  p_working_schedule     jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor       uuid := auth_user_id();
  v_user        users%rowtype;
  v_profile     staff_profiles%rowtype;
  v_manager     users%rowtype;
  v_loop        int;
  v_holidays    smallint[];
  v_days        text[] := array['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  v_day         text;
  v_entry       jsonb;
  v_start       text;
  v_end         text;
  v_job_title   text := nullif(btrim(p_job_title), '');
  v_department  text := nullif(btrim(p_department), '');
  v_old         jsonb;
  v_new         jsonb;
begin
  if v_actor is null then
    raise exception 'Changing a staff profile requires a signed-in session.';
  end if;

  -- RULING 2026-12-20 / R-27 / B-1: the Owner alone writes a staff profile.
  if auth_user_role() <> 'Owner' then
    raise exception 'Only the Owner may change a staff profile (rbac.canManageSettings).';
  end if;

  if p_client_uuid is null then
    raise exception 'A client_uuid is required, so a repeated save is recognised.';
  end if;

  select * into v_user from users where id = p_user_id for update;
  if not found then
    raise exception 'No staff row for that identity.';
  end if;

  select * into v_profile from staff_profiles where user_id = p_user_id;

  -- Law 8: the same save, sent again, returns the stored state and writes nothing.
  if found and v_profile.last_client_uuid = p_client_uuid then
    return jsonb_build_object(
      'user_id', p_user_id,
      'job_title', v_profile.job_title,
      'reporting_manager_id', v_profile.reporting_manager_id,
      'weekly_holidays', v_profile.weekly_holidays,
      'working_schedule', v_profile.working_schedule,
      'replayed', true
    );
  end if;

  -- Identity fields the profile owns. Email is deliberately not here: it is the
  -- sign-in identity, and changing it needs the account process (GoTrue).
  if p_full_name is null or char_length(btrim(p_full_name)) not between 1 and 120 then
    raise exception 'Full name is required (1 to 120 characters).';
  end if;
  if p_mobile is null or char_length(btrim(p_mobile)) not between 5 and 32 then
    raise exception 'A mobile number is required (5 to 32 characters).';
  end if;
  if p_employee_code is null or char_length(btrim(p_employee_code)) not between 1 and 40 then
    raise exception 'An employee code is required (1 to 40 characters).';
  end if;
  if exists (
    select 1 from users
     where employee_code = btrim(p_employee_code)
       and id <> p_user_id
  ) then
    raise exception 'Employee code % is already used by another staff row.', btrim(p_employee_code);
  end if;
  if v_department is not null and char_length(v_department) > 80 then
    raise exception 'Department is too long (80 characters at most).';
  end if;
  if v_job_title is not null and char_length(v_job_title) > 80 then
    raise exception 'Job title is too long (80 characters at most).';
  end if;

  -- Branch decides which rows this person can see, so it is checked as carefully as
  -- a role: the branch must exist and be active.
  if p_branch_id is null or not exists (
    select 1 from branches where id = p_branch_id and is_active
  ) then
    raise exception 'The branch is not an active branch.';
  end if;

  -- Reporting line. It names a person and grants nothing.
  if p_reporting_manager_id is not null then
    if p_reporting_manager_id = p_user_id then
      raise exception 'A person cannot report to themselves.';
    end if;
    select * into v_manager from users where id = p_reporting_manager_id;
    if not found then
      raise exception 'The reporting manager is not a staff row.';
    end if;
    if not v_manager.is_active then
      raise exception 'The reporting manager is deactivated. Choose an active person.';
    end if;
    if v_manager.primary_role = 'Client' then
      raise exception 'A client cannot be a reporting manager.';
    end if;
    -- Walk up from the proposed manager. Reaching this person means a loop.
    with recursive chain(id, depth) as (
      select p_reporting_manager_id, 1
      union all
      select sp.reporting_manager_id, c.depth + 1
        from chain c
        join staff_profiles sp on sp.user_id = c.id
       where sp.reporting_manager_id is not null
         and c.depth < 50
    )
    select count(*) into v_loop from chain where id = p_user_id;
    if v_loop > 0 then
      raise exception 'That reporting line would form a loop. Choose someone who does not report to this person.';
    end if;
  end if;

  -- Weekly holidays: drop nulls, sort, de-duplicate, then range-check.
  select coalesce(array(
           select distinct d from unnest(coalesce(p_weekly_holidays, '{}'::smallint[])) as d
            where d is not null
            order by d), '{}'::smallint[])
    into v_holidays;
  if exists (select 1 from unnest(v_holidays) as d where d < 0 or d > 6) then
    raise exception 'Weekly holidays use 0 (Sunday) to 6 (Saturday).';
  end if;
  if cardinality(v_holidays) > 6 then
    raise exception 'At most six weekly holidays. A person works at least one day a week.';
  end if;

  -- Working schedule: keyed by day, each day null or a start and end in 24-hour time.
  if p_working_schedule is null or jsonb_typeof(p_working_schedule) <> 'object' then
    raise exception 'The working schedule must be an object keyed by day (sun, mon, tue, wed, thu, fri, sat).';
  end if;
  for v_day, v_entry in select key, value from jsonb_each(p_working_schedule) loop
    if not (v_day = any (v_days)) then
      raise exception 'Unknown day "%" in the working schedule.', v_day;
    end if;
    if jsonb_typeof(v_entry) = 'null' then
      continue;
    end if;
    if jsonb_typeof(v_entry) <> 'object' or not (v_entry ? 'start' and v_entry ? 'end') then
      raise exception 'Working hours for % need a start and an end.', v_day;
    end if;
    v_start := v_entry ->> 'start';
    v_end   := v_entry ->> 'end';
    if v_start !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or v_end !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
      raise exception 'Working hours for % must be 24-hour times such as 09:00.', v_day;
    end if;
    if v_start >= v_end then
      raise exception 'Working hours for % must end after they start.', v_day;
    end if;
    if (array_position(v_days, v_day) - 1)::smallint = any (v_holidays) then
      raise exception '% is a weekly holiday and cannot also have working hours.', v_day;
    end if;
  end loop;

  v_old := jsonb_build_object(
    'full_name', v_user.full_name,
    'mobile', v_user.mobile,
    'employee_code', v_user.employee_code,
    'department', v_user.department,
    'branch_id', v_user.branch_id,
    'job_title', v_profile.job_title,
    'reporting_manager_id', v_profile.reporting_manager_id,
    'weekly_holidays', v_profile.weekly_holidays,
    'working_schedule', v_profile.working_schedule
  );

  update users
     set full_name     = btrim(p_full_name),
         mobile        = btrim(p_mobile),
         employee_code = btrim(p_employee_code),
         department    = v_department,
         branch_id     = p_branch_id,
         updated_at    = now(),
         updated_by    = v_actor
   where id = p_user_id;

  insert into staff_profiles (
    user_id, job_title, reporting_manager_id, weekly_holidays, working_schedule,
    last_client_uuid, created_by, updated_by, updated_at
  )
  values (
    p_user_id, v_job_title, p_reporting_manager_id, v_holidays, p_working_schedule,
    p_client_uuid, v_actor, v_actor, now()
  )
  on conflict (user_id) do update
     set job_title            = excluded.job_title,
         reporting_manager_id = excluded.reporting_manager_id,
         weekly_holidays      = excluded.weekly_holidays,
         working_schedule     = excluded.working_schedule,
         last_client_uuid     = excluded.last_client_uuid,
         updated_by           = excluded.updated_by,
         updated_at           = excluded.updated_at;

  v_new := jsonb_build_object(
    'full_name', btrim(p_full_name),
    'mobile', btrim(p_mobile),
    'employee_code', btrim(p_employee_code),
    'department', v_department,
    'branch_id', p_branch_id,
    'job_title', v_job_title,
    'reporting_manager_id', p_reporting_manager_id,
    'weekly_holidays', v_holidays,
    'working_schedule', p_working_schedule
  );

  insert into audit_events (
    client_uuid, event_class, category, module, action,
    severity, status, table_name, record_id, branch_id,
    actor_id, actor_role, old_values, new_values, reason
  )
  values (
    gen_random_uuid(),
    'status change',
    'Users',
    'Settings',
    'Update',
    'Medium',
    'Success',
    'staff_profiles',
    p_user_id,
    p_branch_id,
    v_actor,
    auth_user_role(),
    v_old,
    v_new,
    format('Staff profile saved for %s (%s).', btrim(p_full_name), btrim(p_employee_code))
  );

  return jsonb_build_object(
    'user_id', p_user_id,
    'job_title', v_job_title,
    'reporting_manager_id', p_reporting_manager_id,
    'weekly_holidays', v_holidays,
    'working_schedule', p_working_schedule,
    'replayed', false
  );
end;
$$;

comment on function set_staff_profile(uuid, uuid, text, text, text, text, uuid, text, uuid, smallint[], jsonb) is
  'RULING 2026-12-20 (O-82 to O-86 defaults). Owner only. Writes a staff profile, its branch and its audit row. Idempotent on p_client_uuid. Grants no authority.';

revoke all on function set_staff_profile(uuid, uuid, text, text, text, text, uuid, text, uuid, smallint[], jsonb) from public, anon;
grant execute on function set_staff_profile(uuid, uuid, text, text, text, text, uuid, text, uuid, smallint[], jsonb) to authenticated, service_role;
