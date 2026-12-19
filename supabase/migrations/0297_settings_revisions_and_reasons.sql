-- 0297_settings_revisions_and_reasons.sql
-- CFG-03 (docs/architecture/CONFIGURATION_FIRST.md §5): no silent overwrite between two administrators,
-- and a reason recorded with a settings change.
--
-- 1. settings.revision: starts at 1, +1 on every change. Returned by set_setting and readable with the row.
-- 2. set_setting(..., p_expected_revision, p_reason): when the caller says which revision it saw and the row
--    has moved on, the save is refused with who changed it and when (GATE:gate.settings.stale). With no
--    revision the call behaves exactly as before, so scripts and older screens keep working.
--    The reason is optional (at most 500 characters) and is copied into settings_history. Whether it should
--    be REQUIRED for money or security settings is decision CFG-D13: a required field adds a step (R-39).
-- 3. settings_history.reason and .revision: written by the existing history trigger, still append-only.
--
-- The set_setting body is 0293's, plus the revision check, the columns and the Owner-only check for rentalIntelligenceEnabled (R-1219.4). The old five-argument function is
-- dropped first: a second overload with defaults would make every existing call ambiguous.
--
-- RULING 2026-12-13 (engineering E-7, not an owner ruling): stale settings saves are refused; reason optional (CFG-D13).
-- Ledger: docs/plans/MIGRATION_LEDGER.md row 0297. N-5: written, not applied.
-- REVERT: drop function public.set_setting(uuid, text, jsonb, text, uuid, bigint, text);
--         re-run the 0293 definition of set_setting and its grants;
--         restore the 0158 settings_write_history(); the added columns can stay (nothing else reads them).

begin;

alter table public.settings add column if not exists revision bigint not null default 1;
alter table public.settings add column if not exists last_reason text;
alter table public.settings_history add column if not exists reason text;
alter table public.settings_history add column if not exists revision bigint;

-- The 0158 trigger, now also copying the reason and the revision. Still the only writer of history.
create or replace function public.settings_write_history()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into settings_history (client_uuid, setting_id, key, scope, location_id, old_value, new_value, changed_by, reason, revision)
  values (
    coalesce(NEW.last_client_uuid, gen_random_uuid()), NEW.id, NEW.key, NEW.scope, NEW.location_id,
    case when TG_OP = 'UPDATE' then OLD.value else null end,
    NEW.value, NEW.updated_by, NEW.last_reason, NEW.revision
  );
  return NEW;
end;
$$;

revoke all on function public.settings_write_history() from public, anon, authenticated;

drop function if exists public.set_setting(uuid, text, jsonb, text, uuid);

create function public.set_setting(
  p_client_uuid uuid,
  p_key text,
  p_value jsonb,
  p_scope text default 'org',
  p_location_id uuid default null,
  p_expected_revision bigint default null,
  p_reason text default null
) returns table (setting_id uuid, value jsonb, setting_revision bigint)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_existing_hist settings_history%rowtype;
  v_row settings%rowtype;
  v_scope text := coalesce(p_scope, 'org');
  v_val_text text;
  v_problem text;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_current_revision bigint;
  v_changed_by text;
begin
  -- B26: Owner and Admin change operational settings; Manager is refused
  if auth_user_role() not in ('Owner', 'Admin') then
    raise exception 'GATE:gate.settings.role|Only Owner and Admin may change operational settings.' using errcode = 'P0001';
  end if;
  -- RULING 2026-12-19: R-1219.4 (B-1, stricter wins): the Rental Intelligence pilot switch is the Owner's alone (R-1218.4).
  if p_key = 'rentalIntelligenceEnabled' and auth_user_role() <> 'Owner' then
    raise exception 'GATE:gate.settings.role|Only the Owner may switch the Rental Intelligence pilot.' using errcode = 'P0001';
  end if;
  if p_client_uuid is null then
    raise exception 'GATE:gate.settings.idempotency|A settings change requires a client UUID.' using errcode = 'P0001';
  end if;
  if p_key is null or p_key !~ '^[A-Za-z][A-Za-z0-9]{0,63}$' then
    raise exception 'GATE:gate.settings.key|Not a valid setting key.' using errcode = 'P0001';
  end if;
  if p_value is null or jsonb_typeof(p_value) not in ('string', 'number', 'boolean') then
    raise exception 'GATE:gate.settings.value|A setting is a single text, number or yes/no value.' using errcode = 'P0001';
  end if;
  if v_scope not in ('org', 'location') then
    raise exception 'GATE:gate.settings.scope|Scope must be org or location.' using errcode = 'P0001';
  end if;
  if v_scope = 'location' and (p_location_id is null or not settings_location_overridable(p_key)) then
    raise exception 'GATE:gate.settings.not_overridable|This setting applies to the whole business and has no per-location override.' using errcode = 'P0001';
  end if;
  if v_scope = 'org' and p_location_id is not null then
    raise exception 'GATE:gate.settings.scope|An org setting carries no location.' using errcode = 'P0001';
  end if;

  -- Validate operationalDayStart: quarter-hour increments in HH:mm (0238, unchanged error code)
  if p_key = 'operationalDayStart' then
    v_val_text := p_value #>> '{}';
    if v_val_text is null or v_val_text !~ '^([01][0-9]|2[0-3]):(00|15|30|45)$' then
      raise exception 'GATE:gate.settings.operational_day_start|Rental day start must be in HH:mm format at 15-minute increments.' using errcode = '22026';
    end if;
  end if;

  -- RULING 2026-12-12 (CFG-01 F-1): only registry keys, only within the registry bounds.
  if not settings_registry_key(p_key) then
    raise exception 'GATE:gate.settings.unknown_key|% is not a setting this build knows.', p_key using errcode = 'P0001';
  end if;
  v_problem := settings_value_problem(p_key, p_value);
  if v_problem is not null then
    raise exception 'GATE:gate.settings.value|% %.', p_key, v_problem using errcode = 'P0001';
  end if;

  if v_reason is not null and length(v_reason) > 500 then
    raise exception 'GATE:gate.settings.reason|A reason is at most 500 characters.' using errcode = 'P0001';
  end if;

  select * into v_existing_hist from settings_history h where h.client_uuid = p_client_uuid;
  if found then
    if v_existing_hist.key <> p_key or v_existing_hist.new_value <> p_value
       or v_existing_hist.scope <> v_scope or v_existing_hist.location_id is distinct from p_location_id then
      raise exception 'GATE:gate.settings.idempotency_conflict|Client UUID already belongs to a different change.' using errcode = 'P0001';
    end if;
    return query select v_existing_hist.setting_id, v_existing_hist.new_value, v_existing_hist.revision;
    return;
  end if;

  select * into v_row from settings s
   where s.key = p_key and s.scope = v_scope
     and coalesce(s.location_id, '00000000-0000-0000-0000-000000000000'::uuid)
       = coalesce(p_location_id, '00000000-0000-0000-0000-000000000000'::uuid)
   for update;

  -- RULING 2026-12-13 (CFG-03, E-7): optimistic concurrency. A caller that says which revision it saw
  -- is refused when someone else has saved since, instead of silently overwriting them. A caller that
  -- sends no revision (older screens, scripts) behaves exactly as before.
  v_current_revision := case when found then v_row.revision else 0 end;
  if p_expected_revision is not null and p_expected_revision <> v_current_revision then
    select coalesce(nullif(u.full_name, ''), 'another user') into v_changed_by from users u where u.id = v_row.updated_by;
    raise exception 'GATE:gate.settings.stale|This setting was changed by % at % (Kathmandu time) after you opened it. Their value is shown; keep it or save yours.',
      coalesce(v_changed_by, 'another user'),
      to_char(coalesce(v_row.updated_at, now()) at time zone 'Asia/Kathmandu', 'DD Mon HH24:MI')
      using errcode = 'P0001';
  end if;

  if v_current_revision > 0 then
    if v_row.value = p_value then
      return query select v_row.id, v_row.value, v_row.revision;   -- no change, no history row
      return;
    end if;
    update settings s
       set value = p_value, last_client_uuid = p_client_uuid, updated_by = auth_user_id(), updated_at = now(),
           revision = s.revision + 1, last_reason = v_reason
     where s.id = v_row.id;
    return query select v_row.id, p_value, v_row.revision + 1;
  else
    insert into settings (key, value, scope, location_id, is_money, last_client_uuid, updated_by, revision, last_reason)
    values (p_key, p_value, v_scope, p_location_id, settings_is_money_key(p_key), p_client_uuid, auth_user_id(), 1, v_reason)
    returning id into v_row.id;
    return query select v_row.id, p_value, 1::bigint;
  end if;
end;
$$;

revoke all on function public.set_setting(uuid, text, jsonb, text, uuid, bigint, text) from public, anon;
grant execute on function public.set_setting(uuid, text, jsonb, text, uuid, bigint, text) to authenticated;

commit;
