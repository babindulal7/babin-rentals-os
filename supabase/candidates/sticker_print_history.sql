-- Executable candidate, intentionally NOT in supabase/migrations.
-- Reconcile migration number with release #552 before promotion. Disposable DB only.
begin;

create table public.sticker_print_jobs (
  id uuid primary key,
  unit_id uuid not null references public.product_units(id),
  asset_tag text not null check (char_length(asset_tag) between 1 and 118),
  branch_id uuid not null references public.branches(id),
  attempt integer not null check (attempt > 0),
  parent_job_id uuid references public.sticker_print_jobs(id),
  state text not null check (state in ('requested','claimed','submitted','printed','verified','applied','failed','cancelled')),
  revision integer not null check (revision > 0),
  requested_by uuid not null references public.users(id),
  requested_code text not null,
  assigned_to uuid references public.users(id),
  assigned_code text,
  local_job_id text check (local_job_id is null or local_job_id ~ '^[A-Za-z0-9-]{1,64}$'),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique(unit_id, attempt),
  unique(unit_id, local_job_id),
  check ((assigned_to is null) = (assigned_code is null))
);
create unique index sticker_print_one_active_unit on public.sticker_print_jobs(unit_id)
  where state not in ('applied','failed','cancelled');
create index sticker_print_jobs_branch_updated on public.sticker_print_jobs(branch_id, updated_at desc);

create table public.sticker_print_events (
  id uuid primary key,
  job_id uuid not null references public.sticker_print_jobs(id),
  unit_id uuid not null references public.product_units(id),
  branch_id uuid not null references public.branches(id),
  revision integer not null,
  event_type text not null check (event_type in ('requested','claimed','submitted','printed','verified','applied','failed','cancelled')),
  actor_id uuid not null references public.users(id),
  actor_code text not null,
  recorded_at timestamptz not null default clock_timestamp(),
  reason text check (reason is null or char_length(reason) between 10 and 200),
  source_event_id text,
  source_job_id text,
  reported_at timestamptz,
  request_payload jsonb not null,
  unique(job_id, revision),
  unique(unit_id, source_event_id),
  check ((source_event_id is null and source_job_id is null and reported_at is null)
      or (source_event_id is not null and source_job_id is not null and reported_at is not null))
);
create index sticker_print_events_branch on public.sticker_print_events(branch_id, recorded_at desc);
create index sticker_print_events_job on public.sticker_print_events(job_id, revision);
alter table public.sticker_print_jobs enable row level security;
alter table public.sticker_print_events enable row level security;
revoke all on public.sticker_print_jobs, public.sticker_print_events from public, anon, authenticated, service_role;
grant select on public.sticker_print_jobs, public.sticker_print_events to authenticated;

-- No caller can directly INSERT/UPDATE/DELETE a job or event. Read scope uses the
-- current active staff row, not stale JWT role claims. Owner/Admin may review all
-- branches; other allowed roles only their own historical branch.
create policy sticker_print_jobs_read on public.sticker_print_jobs for select to authenticated
using (exists (
  select 1 from public.users a where a.id = (select auth.uid()) and a.is_active and a.deactivated_at is null
  and a.primary_role::text in ('Owner','Admin','Manager','Warehouse')
  and (a.primary_role::text in ('Owner','Admin') or a.branch_id = sticker_print_jobs.branch_id)
));
create policy sticker_print_events_read on public.sticker_print_events for select to authenticated
using (exists (
  select 1 from public.users a where a.id = (select auth.uid()) and a.is_active and a.deactivated_at is null
  and a.primary_role::text in ('Owner','Admin','Manager','Warehouse')
  and (a.primary_role::text in ('Owner','Admin') or a.branch_id = sticker_print_events.branch_id)
));

create function public.sticker_print_history_immutable()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Sticker print history is append-only' using errcode = '42501';
end $$;
revoke all on function public.sticker_print_history_immutable() from public, anon, authenticated, service_role;
create trigger sticker_print_events_no_edit before update or delete on public.sticker_print_events
for each row execute function public.sticker_print_history_immutable();
create trigger sticker_print_events_no_truncate before truncate on public.sticker_print_events
for each statement execute function public.sticker_print_history_immutable();

-- Single narrow command boundary. Definer is required because direct job/event
-- writes are revoked. Explicit session, active-role, site and state checks precede
-- every mutation; no supplied actor, branch, timestamp, financial field or status
-- is trusted. Caller expectation prevents misattribution after staff switching.
create function public.sticker_print_record(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor public.users%rowtype;
  v_id uuid;
  v_job_id uuid;
  v_unit_id uuid;
  v_expected integer;
  v_action text;
  v_tag text;
  v_reason text;
  v_source jsonb;
  v_source_id text;
  v_source_job text;
  v_reported_at timestamptz;
  v_unit record;
  v_job public.sticker_print_jobs%rowtype;
  v_previous public.sticker_print_jobs%rowtype;
  v_event public.sticker_print_events%rowtype;
begin
  if auth.uid() is null then raise exception 'Sticker access denied' using errcode = '42501'; end if;
  select * into v_actor from public.users where id = auth.uid() and is_active and deactivated_at is null
    and primary_role::text in ('Owner','Admin','Manager','Warehouse') for share;
  if not found then raise exception 'Sticker access denied' using errcode = '42501'; end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' or octet_length(p_payload::text) > 8192
    or (p_payload - array['client_uuid','job_id','unit_id','asset_tag','expected_revision','expected_actor','action','reason','source']) <> '{}'::jsonb
  then raise exception 'Invalid sticker command'; end if;
  if (p_payload->>'expected_actor')::uuid is distinct from v_actor.id then
    raise exception 'Staff session changed' using errcode = '42501';
  end if;
  v_id := (p_payload->>'client_uuid')::uuid;
  v_job_id := (p_payload->>'job_id')::uuid;
  v_unit_id := (p_payload->>'unit_id')::uuid;
  v_expected := (p_payload->>'expected_revision')::integer;
  v_action := p_payload->>'action';
  v_tag := p_payload->>'asset_tag';
  v_reason := nullif(btrim(coalesce(p_payload->>'reason','')), '');
  if v_id is null or v_job_id is null or v_unit_id is null or v_expected is null or v_expected < 0
    or v_action is null or v_action not in ('requested','claimed','submitted','printed','verified','applied','failed','cancelled')
    or v_tag is null or char_length(v_tag) not between 1 and 118 or v_tag <> btrim(v_tag)
    or (v_reason is not null and char_length(v_reason) not between 10 and 200)
  then raise exception 'Invalid sticker command'; end if;
  if v_action in ('failed','cancelled') and v_reason is null then
    raise exception 'A reason of at least 10 characters is required';
  end if;
  select u.asset_tag, u.status::text as status, u.retired_at, w.branch_id into v_unit
    from public.product_units u join public.warehouses w on w.id = u.warehouse_id
    where u.id = v_unit_id and (v_actor.primary_role::text in ('Owner','Admin') or w.branch_id = v_actor.branch_id)
    for update of u for share of w;
  if not found or v_unit.asset_tag is distinct from v_tag or v_unit.status = 'Retired' or v_unit.retired_at is not null then
    raise exception 'Unit unavailable, retired, or identity changed' using errcode = '42501';
  end if;

  -- Receipt evidence is untrusted operator-reported metadata, never authentication.
  v_source := p_payload->'source';
  if v_source is not null and v_source <> 'null'::jsonb then
    if jsonb_typeof(v_source) <> 'object'
      or (v_source - array['source_event_id','source_job_id','unit_id','asset_tag','action','reported_at']) <> '{}'::jsonb
      or v_action not in ('submitted','printed','verified','applied','failed','cancelled')
      or v_source->>'unit_id' is distinct from v_unit_id::text
      or v_source->>'asset_tag' is distinct from v_tag
      or v_source->>'action' is distinct from v_action
    then raise exception 'Receipt does not match the selected unit and action'; end if;
    v_source_id := v_source->>'source_event_id';
    v_source_job := v_source->>'source_job_id';
    if v_source_id is null or v_source_id !~ '^[A-Za-z0-9_.:-]{1,80}$'
      or v_source_job is null or v_source_job !~ '^[A-Za-z0-9-]{1,64}$'
      or v_source->>'reported_at' is null or char_length(v_source->>'reported_at') > 30
    then raise exception 'Invalid receipt identifiers'; end if;
    v_reported_at := (v_source->>'reported_at')::timestamptz;
    if not isfinite(v_reported_at) then raise exception 'Invalid reported time'; end if;
  end if;

  select * into v_event from public.sticker_print_events where id = v_id;
  if found then
    if v_event.actor_id is distinct from v_actor.id or v_event.branch_id is distinct from v_unit.branch_id or v_event.request_payload is distinct from p_payload then
      raise exception 'Request ID reused with a different command';
    end if;
    return jsonb_build_object('job_id',v_event.job_id,'event_id',v_event.id,'duplicate',true);
  end if;
  if v_source_id is not null then
    select * into v_event from public.sticker_print_events where unit_id = v_unit_id and source_event_id = v_source_id;
    if found then
      if v_event.actor_id is distinct from v_actor.id or v_event.branch_id is distinct from v_unit.branch_id
        or v_event.job_id is distinct from v_job_id or v_event.event_type is distinct from v_action
        or v_event.source_job_id is distinct from v_source_job or v_event.reported_at is distinct from v_reported_at
        or v_event.reason is distinct from v_reason
      then raise exception 'Receipt already belongs to a different event'; end if;
      return jsonb_build_object('job_id',v_event.job_id,'event_id',v_event.id,'duplicate',true);
    end if;
  end if;

  if v_action = 'requested' then
    if v_id <> v_job_id or v_expected <> 0 then raise exception 'Invalid new print request'; end if;
    select * into v_previous from public.sticker_print_jobs where unit_id = v_unit_id order by attempt desc limit 1;
    if found and v_previous.state not in ('applied','failed','cancelled') then raise exception 'An active print job already exists'; end if;
    if v_previous.id is not null and v_reason is null then raise exception 'A reprint reason is required'; end if;
    insert into public.sticker_print_jobs(id,unit_id,asset_tag,branch_id,attempt,parent_job_id,state,revision,requested_by,requested_code)
      values(v_job_id,v_unit_id,v_tag,v_unit.branch_id,coalesce(v_previous.attempt,0)+1,v_previous.id,'requested',1,v_actor.id,v_actor.employee_code)
      returning * into v_job;
  else
    select * into v_job from public.sticker_print_jobs where id = v_job_id and unit_id = v_unit_id for update;
    if not found or v_job.branch_id is distinct from v_unit.branch_id or v_job.asset_tag is distinct from v_tag then
      raise exception 'Job unavailable or equipment moved' using errcode = '42501';
    end if;
    if v_job.revision <> v_expected then raise exception 'Print job changed; refresh before confirming'; end if;
    if v_action = 'claimed' then
      if v_job.state <> 'requested' then raise exception 'Job already claimed or closed'; end if;
      v_job.assigned_to := v_actor.id;
      v_job.assigned_code := v_actor.employee_code;
    elsif v_action = 'cancelled' then
      if v_job.state in ('applied','failed','cancelled') or
        (v_job.assigned_to is distinct from v_actor.id and v_actor.primary_role::text not in ('Owner','Admin','Manager') and v_job.requested_by is distinct from v_actor.id)
      then raise exception 'Cancellation denied' using errcode = '42501'; end if;
    else
      if v_job.assigned_to is distinct from v_actor.id then raise exception 'Only the assigned staff member may confirm this step' using errcode = '42501'; end if;
      if not ((v_job.state = 'claimed' and v_action = 'submitted')
        or (v_job.state = 'submitted' and v_action in ('printed','failed'))
        or (v_job.state = 'printed' and v_action = 'verified')
        or (v_job.state = 'verified' and v_action = 'applied'))
      then raise exception 'Invalid print history transition'; end if;
    end if;
    if v_source_id is not null then
      if v_action = 'submitted' and v_job.state = 'claimed' then
        v_job.local_job_id := v_source_job;
      elsif v_job.local_job_id is distinct from v_source_job then
        raise exception 'Receipt belongs to another print attempt; link the submitted receipt first';
      end if;
    end if;
    update public.sticker_print_jobs set state = v_action, revision = v_expected+1,
      assigned_to = v_job.assigned_to, assigned_code = v_job.assigned_code,
      local_job_id = v_job.local_job_id, updated_at = clock_timestamp()
      where id = v_job.id returning * into v_job;
  end if;
  insert into public.sticker_print_events(id,job_id,unit_id,branch_id,revision,event_type,actor_id,actor_code,reason,source_event_id,source_job_id,reported_at,request_payload)
    values(v_id,v_job.id,v_unit_id,v_job.branch_id,v_job.revision,v_action,v_actor.id,v_actor.employee_code,v_reason,v_source_id,v_source_job,v_reported_at,p_payload);
  return jsonb_build_object('job_id',v_job.id,'event_id',v_id,'duplicate',false);
end $$;
revoke all on function public.sticker_print_record(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.sticker_print_record(jsonb) to authenticated;

-- Atomic, bounded batch; reuse the single-unit authorization and audit boundary.
create function public.sticker_print_request_batch(p_commands jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $batch$
declare
  v_command jsonb;
  v_results jsonb := '[]'::jsonb;
begin
  if auth.uid() is null then raise exception 'Sticker access denied' using errcode = '42501'; end if;
  if p_commands is null or jsonb_typeof(p_commands) <> 'array' then raise exception 'Invalid print batch'; end if;
  if jsonb_array_length(p_commands) not between 1 and 50 or octet_length(p_commands::text)>262144 then
    raise exception 'Select 1 to 50 physical units';
  end if;
  if exists(select 1 from jsonb_array_elements(p_commands) c(value)
      where jsonb_typeof(c.value) <> 'object' or c.value->>'action' is distinct from 'requested'
      or c.value->>'unit_id' is null or c.value->>'client_uuid' is null
      or c.value->>'job_id' is null or c.value->>'expected_revision' is distinct from '0'
      or (c.value->'source' is not null and c.value->'source' <> 'null'::jsonb)) then
    raise exception 'Only new print requests may be batched';
  end if;
  if (select count(distinct (value->>'unit_id')::uuid) from jsonb_array_elements(p_commands)) <> jsonb_array_length(p_commands)
    or (select count(distinct (value->>'client_uuid')::uuid) from jsonb_array_elements(p_commands)) <> jsonb_array_length(p_commands)
  then raise exception 'Duplicate unit or request in batch'; end if;
  -- Consistent lock order for overlapping batches. Any error rolls back the statement.
  for v_command in select value from jsonb_array_elements(p_commands) order by (value->>'unit_id')::uuid loop
    v_results := v_results || jsonb_build_array(public.sticker_print_record(v_command));
  end loop;
  return jsonb_build_object('count',jsonb_array_length(v_results),'results',v_results);
end $batch$;
revoke all on function public.sticker_print_request_batch(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.sticker_print_request_batch(jsonb) to authenticated;

-- DDL acceptance checks only; no fixture or production writes.
do $$ begin
  if has_table_privilege('anon','public.sticker_print_jobs','SELECT') or
     has_table_privilege('anon','public.sticker_print_events','SELECT') or
     has_function_privilege('anon','public.sticker_print_record(jsonb)','EXECUTE') or
     has_function_privilege('anon','public.sticker_print_request_batch(jsonb)','EXECUTE') or
     not has_function_privilege('authenticated','public.sticker_print_request_batch(jsonb)','EXECUTE') or
     has_table_privilege('authenticated','public.sticker_print_jobs','INSERT,UPDATE,DELETE,TRUNCATE') or
     has_table_privilege('authenticated','public.sticker_print_events','INSERT,UPDATE,DELETE,TRUNCATE') or
     not has_function_privilege('authenticated','public.sticker_print_record(jsonb)','EXECUTE')
  then raise exception 'Sticker ledger ACL invariant failed'; end if;
end $$;
commit;
