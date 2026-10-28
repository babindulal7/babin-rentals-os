-- Migration 0189: Team notes on the database (T4-04, Ruling S6)
-- =============================================================================
-- Ruling S6 (26 Oct 2026): Team notes read and write the database instead of
-- one browser's localStorage. Staff notes support: author, text, optional links
-- (booking, asset, client), pinned, status, priority, category, and audit logging.
-- Law 3: Archive, never delete (archived_at is not null).
-- Law 6: Notes that mention money are a writer's choice, so note text is visible
-- to every staff role ("Notes are seen by all staff"). Client seat sees none.
-- Law 8: Every write carries a client_uuid idempotency key.
-- =============================================================================

begin;

-- 1. Create team_notes table
create table public.team_notes (
  id                  uuid        not null default gen_random_uuid() primary key,
  client_uuid         uuid        not null unique,
  author_id           uuid        references public.users (id) on delete set null,
  author_name         text        not null default 'Staff Member',
  author_role         text        not null default 'Operations',
  text                text        not null check (char_length(btrim(text)) > 0),
  category            text        not null default 'General',
  priority            text        not null default 'normal',
  status              text        not null default 'open',
  pinned              boolean     not null default false,
  resolved_at         timestamptz,
  resolved_by         uuid        references public.users (id) on delete set null,
  resolved_by_name    text,
  reference_id        text,
  reference_ids       text[]      not null default '{}'::text[],
  booking_id          uuid        references public.bookings (id) on delete set null,
  asset_id            uuid        references public.product_units (id) on delete set null,
  client_id           uuid        references public.clients (id) on delete set null,
  archived_at         timestamptz,
  archived_by         uuid        references public.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

comment on table public.team_notes is
  'Shared staff internal notes and scratchpad. Staff-only (auth_is_staff). Archive, never delete (Law 3).';

comment on column public.team_notes.archived_at is
  'Archived, never deleted (Law 3). Active lists filter out archived notes.';

-- 2. Indexes
create index if not exists idx_team_notes_created_at on public.team_notes (created_at desc);
create index if not exists idx_team_notes_active on public.team_notes (created_at desc) where archived_at is null;
create index if not exists idx_team_notes_booking on public.team_notes (booking_id) where booking_id is not null;
create index if not exists idx_team_notes_client on public.team_notes (client_id) where client_id is not null;
create index if not exists idx_team_notes_asset on public.team_notes (asset_id) where asset_id is not null;
create index if not exists idx_team_notes_pinned on public.team_notes (pinned) where pinned = true;

-- 3. Grants and permissions (Staff only; Client has 0 access)
revoke all on public.team_notes from public, anon;
grant select, insert, update on public.team_notes to authenticated;
revoke delete on public.team_notes from public, anon, authenticated;

-- 4. Row Level Security: staff-only
alter table public.team_notes enable row level security;

create policy team_notes_select on public.team_notes
  for select
  using (public.auth_is_staff());

create policy team_notes_insert on public.team_notes
  for insert
  with check (public.auth_is_staff());

create policy team_notes_update on public.team_notes
  for update
  using (public.auth_is_staff())
  with check (public.auth_is_staff());

-- 5. Views: team_notes_v (masked/filtered with auth_is_staff())
create or replace view public.team_notes_v as
select
  id,
  client_uuid,
  author_id,
  author_name,
  author_role,
  text,
  category,
  priority,
  status,
  pinned,
  resolved_at,
  resolved_by,
  resolved_by_name,
  reference_id,
  reference_ids,
  booking_id,
  asset_id,
  client_id,
  archived_at,
  archived_by,
  created_at,
  updated_at
from public.team_notes
where public.auth_is_staff();

revoke all on public.team_notes_v from public, anon;
grant select on public.team_notes_v to authenticated;

-- 6. Delete prevention trigger (Law 3)
create or replace function public.trg_team_notes_prevent_delete()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  raise exception 'HARD DELETE FORBIDDEN (Law 3): Team notes must be archived, not deleted';
end;
$$;

revoke all on function public.trg_team_notes_prevent_delete() from public, anon;
grant execute on function public.trg_team_notes_prevent_delete() to authenticated;

drop trigger if exists trg_prevent_delete_team_notes on public.team_notes;
create trigger trg_prevent_delete_team_notes
  before delete on public.team_notes
  for each row execute function public.trg_team_notes_prevent_delete();

-- 7. Audit trigger (P2, Law 8)
create or replace function public.trg_team_notes_audit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid;
  v_role system_role;
  v_row jsonb := to_jsonb(NEW);
  v_action audit_action;
begin
  begin
    v_actor := auth_user_id();
    v_role := auth_user_role();
  exception when others then
    v_actor := null;
    v_role := null;
  end;
  if v_actor is null then
    begin
      v_actor := nullif(current_setting('app.current_user_id', true), '')::uuid;
    exception when others then
      v_actor := null;
    end;
  end if;
  v_actor := coalesce(
    v_actor,
    nullif(v_row ->> 'updated_by', '')::uuid,
    nullif(v_row ->> 'created_by', '')::uuid,
    nullif(v_row ->> 'author_id', '')::uuid
  );

  if TG_OP = 'INSERT' then
    v_action := 'Create'::audit_action;
  elsif TG_OP = 'UPDATE' and NEW.archived_at is not null and OLD.archived_at is null then
    v_action := 'Archive'::audit_action;
  else
    v_action := 'Update'::audit_action;
  end if;

  insert into public.audit_events (
    client_uuid, event_class, category, module, action, severity, status,
    table_name, record_id, actor_id, actor_role, old_values, new_values
  ) values (
    gen_random_uuid(),
    'session'::audit_event_class,
    'Administration'::audit_category,
    'Today Operations'::audit_module,
    v_action,
    'Informational'::audit_severity,
    'Success'::audit_status,
    'team_notes',
    NEW.id,
    v_actor,
    v_role,
    case when TG_OP = 'UPDATE' then to_jsonb(OLD) else null end,
    v_row
  );
  return NEW;
end;
$$;

revoke all on function public.trg_team_notes_audit() from public, anon;
grant execute on function public.trg_team_notes_audit() to authenticated;

drop trigger if exists trg_audit_team_notes on public.team_notes;
create trigger trg_audit_team_notes
  after insert or update on public.team_notes
  for each row execute function public.trg_team_notes_audit();

-- 8. Stored procedures for atomic operations
create or replace function public.create_team_note(
  p_client_uuid uuid,
  p_author_name text,
  p_author_role text,
  p_text text,
  p_category text default 'General',
  p_priority text default 'normal',
  p_reference_id text default null,
  p_reference_ids text[] default null,
  p_booking_id uuid default null,
  p_asset_id uuid default null,
  p_client_id uuid default null
) returns public.team_notes
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_note public.team_notes;
  v_actor uuid;
  v_existing public.team_notes;
begin
  if not public.auth_is_staff() then
    raise exception 'FORBIDDEN: Staff only';
  end if;

  if p_client_uuid is null then
    raise exception 'client_uuid is required (Law 8)';
  end if;

  if p_text is null or char_length(btrim(p_text)) = 0 then
    raise exception 'Note text cannot be empty';
  end if;

  select * into v_existing from public.team_notes where client_uuid = p_client_uuid;
  if v_existing.id is not null then
    return v_existing;
  end if;

  begin
    v_actor := auth_user_id();
  exception when others then
    v_actor := null;
  end;

  insert into public.team_notes (
    client_uuid,
    author_id,
    author_name,
    author_role,
    text,
    category,
    priority,
    status,
    pinned,
    reference_id,
    reference_ids,
    booking_id,
    asset_id,
    client_id,
    created_at,
    updated_at
  ) values (
    p_client_uuid,
    v_actor,
    coalesce(nullif(btrim(p_author_name), ''), 'Staff Member'),
    coalesce(nullif(btrim(p_author_role), ''), 'Operations'),
    btrim(p_text),
    coalesce(nullif(btrim(p_category), ''), 'General'),
    coalesce(nullif(btrim(p_priority), ''), 'normal'),
    'open',
    false,
    p_reference_id,
    coalesce(p_reference_ids, '{}'::text[]),
    p_booking_id,
    p_asset_id,
    p_client_id,
    now(),
    now()
  )
  returning * into v_note;

  return v_note;
end;
$$;

revoke all on function public.create_team_note(uuid, text, text, text, text, text, text, text[], uuid, uuid, uuid) from public, anon;
grant execute on function public.create_team_note(uuid, text, text, text, text, text, text, text[], uuid, uuid, uuid) to authenticated;

create or replace function public.archive_team_note(p_note_id uuid)
returns public.team_notes
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_note public.team_notes;
begin
  if not public.auth_is_staff() then
    raise exception 'FORBIDDEN: Staff only';
  end if;

  update public.team_notes
  set
    archived_at = coalesce(archived_at, now()),
    archived_by = auth_user_id(),
    updated_at = now()
  where id = p_note_id
  returning * into v_note;

  if v_note.id is null then
    raise exception 'Note not found';
  end if;

  return v_note;
end;
$$;

revoke all on function public.archive_team_note(uuid) from public, anon;
grant execute on function public.archive_team_note(uuid) to authenticated;

create or replace function public.toggle_pin_team_note(p_note_id uuid)
returns public.team_notes
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_note public.team_notes;
begin
  if not public.auth_is_staff() then
    raise exception 'FORBIDDEN: Staff only';
  end if;

  update public.team_notes
  set
    pinned = not pinned,
    updated_at = now()
  where id = p_note_id
  returning * into v_note;

  if v_note.id is null then
    raise exception 'Note not found';
  end if;

  return v_note;
end;
$$;

revoke all on function public.toggle_pin_team_note(uuid) from public, anon;
grant execute on function public.toggle_pin_team_note(uuid) to authenticated;

create or replace function public.toggle_resolve_team_note(p_note_id uuid, p_operator_name text default null)
returns public.team_notes
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_note public.team_notes;
  v_is_resolved boolean;
begin
  if not public.auth_is_staff() then
    raise exception 'FORBIDDEN: Staff only';
  end if;

  select (status = 'resolved') into v_is_resolved from public.team_notes where id = p_note_id;
  if v_is_resolved is null then
    raise exception 'Note not found';
  end if;

  update public.team_notes
  set
    status = case when v_is_resolved then 'open' else 'resolved' end,
    resolved_at = case when v_is_resolved then null else now() end,
    resolved_by = case when v_is_resolved then null else auth_user_id() end,
    resolved_by_name = case when v_is_resolved then null else coalesce(p_operator_name, 'Operations Staff') end,
    updated_at = now()
  where id = p_note_id
  returning * into v_note;

  return v_note;
end;
$$;

revoke all on function public.toggle_resolve_team_note(uuid, text) from public, anon;
grant execute on function public.toggle_resolve_team_note(uuid, text) to authenticated;

commit;
