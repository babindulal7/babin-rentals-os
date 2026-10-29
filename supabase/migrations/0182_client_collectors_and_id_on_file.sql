-- T2-12 / W28 W34 W50 W51. WRITTEN locally; never applied to a hosted database.
-- RULING 2026-10-26 (W28/W34/W50/W51): identity photos use an isolated private bucket; Client writes
-- remain closed (N-7), Manager+ alone read full numbers; own Client may read photos.
begin;

create function public.auth_client_identity_allowed(p_client_id uuid, p_write boolean default false)
returns boolean language plpgsql stable security definer set search_path=public,pg_temp as $$
declare v_role system_role:=auth_user_role(); v_actor uuid:=auth_user_id(); v_branch uuid;
begin
  if p_client_id is null or v_actor is null then return false; end if;
  if v_role='Client' then
    -- A deactivated staff seat must not regain access through the Client fallback.
    if exists(select 1 from users where id=v_actor and (not is_active or deactivated_at is not null)) then return false; end if;
    return not p_write and p_client_id=auth_client_id() and exists(
      select 1 from portal_users p where p.client_id=p_client_id and p.status='Active' and p.deactivated_at is null
        and (p.auth_user_id=v_actor or p.id=v_actor));
  end if;
  select branch_id into v_branch from users where id=v_actor and is_active and deactivated_at is null;
  if not found then return false; end if;
  if p_write and v_role not in ('Owner','Admin','Manager','Coordinator','Warehouse','Technician') then return false; end if;
  if v_role in ('Owner','Admin') then return exists(select 1 from clients where id=p_client_id); end if;
  if v_role='Driver' then
    -- RULING 2026-10-28 (PERMISSIONS D4, B-1): a trip grants its receiver's
    -- contacts, never the client's identity archive or whole collector directory.
    return false;
  end if;
  return exists(select 1 from bookings b where b.client_id=p_client_id and b.branch_id=v_branch
    and b.archived_at is null
    and (v_role not in ('Warehouse','Technician') or auth_may_perform_operation('handover',b.branch_id)))
    or (v_role in ('Manager','Coordinator') and exists(select 1 from clients c where c.id=p_client_id
      and c.created_by=v_actor and c.deactivated_at is null));
end $$;
revoke all on function public.auth_client_identity_allowed(uuid,boolean) from public,anon;
grant execute on function public.auth_client_identity_allowed(uuid,boolean) to authenticated;

insert into storage.buckets(id,name) values('client-identities','client-identities') on conflict(id) do nothing;
do $$ begin
  if exists(select 1 from information_schema.columns where table_schema='storage' and table_name='buckets' and column_name='public') then
    execute 'update storage.buckets set public=false where id=''client-identities''';
  end if;
  if exists(select 1 from information_schema.columns where table_schema='storage' and table_name='buckets' and column_name='file_size_limit') then
    execute 'update storage.buckets set file_size_limit=3145728 where id=''client-identities''';
  end if;
  if exists(select 1 from information_schema.columns where table_schema='storage' and table_name='buckets' and column_name='allowed_mime_types') then
    execute 'update storage.buckets set allowed_mime_types=array[''image/jpeg'',''image/png'',''image/webp''] where id=''client-identities''';
  end if;
end $$;

create table public.client_identity_files(
  id uuid primary key default gen_random_uuid(), client_uuid uuid not null unique,
  client_id uuid not null references clients(id) on delete restrict,
  storage_path text not null unique, content_hash text not null check(content_hash~'^[a-f0-9]{64}$'),
  content_type text not null check(content_type in ('image/jpeg','image/png','image/webp')),
  size_bytes bigint not null check(size_bytes>0 and size_bytes<=3145728),
  created_by uuid not null references users(id), created_at timestamptz not null default now(),
  constraint client_identity_files_path check(storage_path=client_id::text||'/'||created_by::text||'/'||id::text||
    case content_type when 'image/jpeg' then '.jpg' when 'image/png' then '.png' else '.webp' end)
);
create index client_identity_files_client_idx on client_identity_files(client_id);
alter table client_identity_files enable row level security;
revoke all on client_identity_files from public,anon,authenticated;
grant select,insert on client_identity_files to authenticated;
create policy client_identity_files_read on client_identity_files for select to authenticated using(
  auth_client_identity_allowed(client_id,false) and (auth_user_role() in ('Owner','Admin','Manager')
    or (auth_user_role()='Client' and client_id=auth_client_id())));
create policy client_identity_files_insert on client_identity_files for insert to authenticated with check(
  auth_client_identity_allowed(client_id,true) and created_by=auth_user_id());

create function public.auth_client_identity_object_allowed(p_name text,p_upload boolean)
returns boolean language plpgsql stable security definer set search_path=public,pg_temp as $$
declare v_client uuid; v_parts text[]:=string_to_array(p_name,'/');
begin
  if array_length(v_parts,1) is distinct from 3 or v_parts[1]!~'^[0-9a-f-]{36}$' then return false; end if;
  begin v_client:=v_parts[1]::uuid; exception when invalid_text_representation then return false; end;
  if p_upload then
    return auth_client_identity_allowed(v_client,true) and v_parts[2]=auth_user_id()::text
      and v_parts[3]~'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$';
  end if;
  return auth_client_identity_allowed(v_client,false)
    and (auth_user_role() in ('Owner','Admin','Manager') or (auth_user_role()='Client' and v_client=auth_client_id()))
    and exists(select 1 from client_identity_files f where f.client_id=v_client and f.storage_path=p_name);
end $$;
revoke all on function public.auth_client_identity_object_allowed(text,boolean) from public,anon;
grant execute on function public.auth_client_identity_object_allowed(text,boolean) to authenticated;
create policy client_identity_object_read on storage.objects for select to authenticated
  using(bucket_id='client-identities' and auth_client_identity_object_allowed(name,false));
create policy client_identity_object_insert on storage.objects for insert to authenticated
  with check(bucket_id='client-identities' and auth_client_identity_object_allowed(name,true));
create policy client_identity_object_read_boundary on storage.objects as restrictive for select to authenticated
  using(bucket_id<>'client-identities' or auth_client_identity_object_allowed(name,false));
create policy client_identity_object_insert_boundary on storage.objects as restrictive for insert to authenticated
  with check(bucket_id<>'client-identities' or auth_client_identity_object_allowed(name,true));
create policy client_identity_object_no_update on storage.objects as restrictive for update to authenticated
  using(bucket_id<>'client-identities') with check(bucket_id<>'client-identities');
create policy client_identity_object_no_delete on storage.objects as restrictive for delete to authenticated
  using(bucket_id<>'client-identities');
create policy client_identity_object_anon_boundary on storage.objects as restrictive for all to anon
  using(bucket_id<>'client-identities') with check(bucket_id<>'client-identities');

create table public.client_id_documents(
  id uuid primary key default gen_random_uuid(), client_uuid uuid not null unique,
  client_id uuid not null references clients(id) on delete restrict,
  id_type text not null check(id_type in ('citizenship_card','passport','driving_licence','pan_card','voter_id','other')),
  id_number text not null check(length(btrim(id_number))>0),
  evidence_file_id uuid not null references client_identity_files(id) on delete restrict,
  expiry_date date, verified_at timestamptz not null default now(), verified_by uuid not null references users(id),
  notes text, created_at timestamptz not null default now(), created_by uuid not null references users(id),
  updated_at timestamptz not null default now(), updated_by uuid references users(id),
  check(id_type<>'citizenship_card' or expiry_date is null)
);
create index client_id_documents_client_idx on client_id_documents(client_id);
create table public.client_collectors(
  id uuid primary key default gen_random_uuid(), client_uuid uuid not null unique,
  client_id uuid not null references clients(id) on delete restrict,
  name text not null check(length(btrim(name))>0), phone text not null check(length(btrim(phone))>0), role_title text,
  id_type text check(id_type is null or id_type in ('citizenship_card','passport','driving_licence','pan_card','voter_id','other')),
  id_number text check(id_number is null or length(btrim(id_number))>0),
  evidence_file_id uuid not null references client_identity_files(id) on delete restrict,
  is_active boolean not null default true, created_at timestamptz not null default now(), created_by uuid not null references users(id),
  updated_at timestamptz not null default now(), updated_by uuid references users(id)
);
create index client_collectors_client_idx on client_collectors(client_id) where is_active;
alter table client_id_documents enable row level security;
alter table client_collectors enable row level security;
revoke all on client_id_documents,client_collectors from public,anon,authenticated;
grant select(id,client_uuid,client_id,id_type,expiry_date,verified_at,verified_by,created_at,created_by,updated_at,updated_by)
  on client_id_documents to authenticated;
grant select(id,client_uuid,client_id,name,phone,role_title,id_type,is_active,created_at,created_by,updated_at,updated_by)
  on client_collectors to authenticated;
grant insert on client_id_documents,client_collectors to authenticated;
grant update(is_active) on client_collectors to authenticated;
create policy client_id_documents_read on client_id_documents for select to authenticated using(auth_client_identity_allowed(client_id,false));
create policy client_id_documents_insert on client_id_documents for insert to authenticated with check(auth_client_identity_allowed(client_id,true));
create policy client_collectors_read on client_collectors for select to authenticated using(auth_client_identity_allowed(client_id,false));
create policy client_collectors_insert on client_collectors for insert to authenticated with check(auth_client_identity_allowed(client_id,true));
create policy client_collectors_deactivate on client_collectors for update to authenticated
  using(is_active and auth_client_identity_allowed(client_id,true)) with check(not is_active and auth_client_identity_allowed(client_id,true));

create function public.client_identity_valid_internal(p_client_id uuid)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select exists(select 1 from client_id_documents d join client_identity_files f on f.id=d.evidence_file_id and f.client_id=d.client_id
    join storage.objects o on o.bucket_id='client-identities' and o.name=f.storage_path
    where d.client_id=p_client_id and (d.expiry_date is null or d.expiry_date >= (now() at time zone 'Asia/Kathmandu')::date));
$$;
revoke all on function client_identity_valid_internal(uuid) from public,anon,authenticated;

-- Definer views are intentional: base column privileges deny raw ID/photo reads.
-- All row scope and masking rules must therefore be repeated explicitly here.
create view public.client_id_documents_v with (security_barrier=true) as select d.id,d.client_uuid,d.client_id,d.id_type,
  case when auth_user_role() in ('Owner','Admin','Manager') then d.id_number else '••••-••••' end as id_number,
  case when auth_user_role() in ('Owner','Admin','Manager') or (auth_user_role()='Client' and d.client_id=auth_client_id())
    then d.evidence_file_id else null end as evidence_file_id,
  exists(select 1 from client_identity_files f join storage.objects o on o.bucket_id='client-identities' and o.name=f.storage_path
    where f.id=d.evidence_file_id and f.client_id=d.client_id) as has_photo,
  exists(select 1 from client_identity_files f join storage.objects o on o.bucket_id='client-identities' and o.name=f.storage_path
    where f.id=d.evidence_file_id and f.client_id=d.client_id) and
    (d.expiry_date is null or d.expiry_date >= (now() at time zone 'Asia/Kathmandu')::date) as is_valid,
  d.expiry_date,d.verified_at,d.verified_by,
  case when auth_user_role() in ('Owner','Admin','Manager') then d.notes else null end as notes,
  d.created_at,d.created_by,d.updated_at,d.updated_by
from client_id_documents d where auth_client_identity_allowed(d.client_id,false);
create view public.client_collectors_v with (security_barrier=true) as select c.id,c.client_uuid,c.client_id,c.name,c.phone,c.role_title,c.id_type,
  case when c.id_number is null then null when auth_user_role() in ('Owner','Admin','Manager') then c.id_number else '••••-••••' end as id_number,
  case when auth_user_role() in ('Owner','Admin','Manager') or (auth_user_role()='Client' and c.client_id=auth_client_id())
    then c.evidence_file_id else null end as evidence_file_id,
  exists(select 1 from client_identity_files f join storage.objects o on o.bucket_id='client-identities' and o.name=f.storage_path
    where f.id=c.evidence_file_id and f.client_id=c.client_id) as has_photo,c.is_active,c.created_at,c.created_by,c.updated_at,c.updated_by
from client_collectors c where auth_client_identity_allowed(c.client_id,false);
revoke all on client_id_documents_v,client_collectors_v from public,anon,authenticated;
grant select on client_id_documents_v,client_collectors_v to authenticated;

create function public.guard_client_identity_write()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_actor uuid:=auth_user_id();
begin
  if tg_op='DELETE' then raise exception 'Identity records cannot be deleted' using errcode='42501'; end if;
  if tg_op='UPDATE' then
    if tg_table_name<>'client_collectors' or not old.is_active or new.is_active or
      (to_jsonb(new)-array['is_active','updated_by','updated_at']) is distinct from (to_jsonb(old)-array['is_active','updated_by','updated_at']) then
      raise exception 'Identity records are immutable; deactivate a collector by name' using errcode='42501';
    end if;
    if not auth_client_identity_allowed(new.client_id,true) then raise exception 'Client identity is outside your permitted scope' using errcode='42501'; end if;
    new.updated_by:=v_actor; new.updated_at:=now(); return new;
  end if;
  if not auth_client_identity_allowed(new.client_id,true) then raise exception 'Client identity is outside your permitted scope' using errcode='42501'; end if;
  new.created_by:=v_actor; new.created_at:=now();
  if tg_table_name='client_identity_files' then
    if not auth_client_identity_object_allowed(new.storage_path,true) or not exists(
      select 1 from storage.objects where bucket_id='client-identities' and name=new.storage_path
    ) then raise exception 'Identity photo must be confirmed in private storage before recording' using errcode='23514'; end if;
  else
    if not exists(select 1 from client_identity_files f join storage.objects o on o.bucket_id='client-identities' and o.name=f.storage_path
      where f.id=new.evidence_file_id and f.client_id=new.client_id) then
      raise exception 'Identity photo must belong to this client and exist in private storage' using errcode='23514';
    end if;
    new.updated_by:=v_actor; new.updated_at:=now();
    if tg_table_name='client_id_documents' then new.verified_by:=v_actor; new.verified_at:=now(); end if;
  end if;
  return new;
end $$;
revoke all on function guard_client_identity_write() from public,anon,authenticated;
create trigger guard_client_identity_files before insert or update or delete on client_identity_files for each row execute function guard_client_identity_write();
create trigger guard_client_id_documents before insert or update or delete on client_id_documents for each row execute function guard_client_identity_write();
create trigger guard_client_collectors before insert or update or delete on client_collectors for each row execute function guard_client_identity_write();

create function public.audit_client_identity_write()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  insert into audit_events(client_uuid,event_class,category,module,action,severity,status,table_name,record_id,actor_id,actor_role,old_values,new_values)
  values(gen_random_uuid(),'status change','Administration','Clients',case when tg_op='INSERT' then 'Create'::audit_action else 'Update'::audit_action end,
    'Informational','Success',tg_table_name,new.id,auth_user_id(),auth_user_role(),
    case when tg_op='UPDATE' then to_jsonb(old)-array['id_number','evidence_file_id','storage_path','content_hash','notes'] else null end,
    to_jsonb(new)-array['id_number','evidence_file_id','storage_path','content_hash','notes']);
  return new;
end $$;
revoke all on function audit_client_identity_write() from public,anon,authenticated;
create trigger audit_client_identity_files after insert on client_identity_files for each row execute function audit_client_identity_write();
create trigger audit_client_id_documents after insert on client_id_documents for each row execute function audit_client_identity_write();
create trigger audit_client_collectors after insert or update on client_collectors for each row execute function audit_client_identity_write();

-- Registration returns only an ID: uploaders cannot read private photo paths.
-- A retry reconciles committed Storage bytes without replacing or duplicating them.
create function public.register_client_identity_file(p_input jsonb)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_id uuid := (p_input->>'id')::uuid;
  v_key uuid := (p_input->>'client_uuid')::uuid;
  v_client uuid := (p_input->>'client_id')::uuid;
  v_actor uuid := auth_user_id();
  v_existing client_identity_files%rowtype;
begin
  if v_id is null or v_key is distinct from v_id or v_actor is null or
    not auth_client_identity_allowed(v_client,true) then
    raise exception 'A scoped active staff member and a stable photo retry ID are required' using errcode='42501';
  end if;
  insert into client_identity_files(id,client_uuid,client_id,storage_path,content_hash,content_type,size_bytes,created_by)
  values(v_id,v_key,v_client,p_input->>'storage_path',p_input->>'content_hash',p_input->>'content_type',(p_input->>'size_bytes')::bigint,v_actor)
  on conflict(id) do nothing;
  select * into v_existing from client_identity_files where id=v_id;
  if v_existing.client_uuid is distinct from v_key or v_existing.client_id is distinct from v_client or
    v_existing.created_by is distinct from v_actor or v_existing.storage_path is distinct from (p_input->>'storage_path') or
    v_existing.content_hash is distinct from (p_input->>'content_hash') or
    v_existing.content_type is distinct from (p_input->>'content_type') or
    v_existing.size_bytes is distinct from (p_input->>'size_bytes')::bigint then
    raise exception 'Photo retry ID was already used for different image data' using errcode='23505';
  end if;
  return v_existing.id;
end $$;
revoke all on function register_client_identity_file(jsonb) from public,anon;
grant execute on function register_client_identity_file(jsonb) to authenticated;

create function public.client_has_id_on_file(p_client_id uuid)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select auth_client_identity_allowed(p_client_id,false) and client_identity_valid_internal(p_client_id);
$$;
revoke all on function client_has_id_on_file(uuid) from public,anon;
grant execute on function client_has_id_on_file(uuid) to authenticated;

alter table operation_sessions add column receiver_collector_id uuid references client_collectors(id) on delete restrict;
create function public.guard_handover_collector()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_col client_collectors%rowtype; v_client uuid;
begin
  if tg_op='UPDATE' and old.state='Completed' and old.receiver_collector_id is distinct from new.receiver_collector_id then
    raise exception 'A completed handover receiver is immutable' using errcode='42501';
  end if;
  if new.receiver_collector_id is null then return new; end if;
  if new.operation<>'Handover' then raise exception 'A collector may only be recorded on a handover' using errcode='23514'; end if;
  select client_id into v_client from bookings where id=new.booking_id;
  select * into v_col from client_collectors where id=new.receiver_collector_id and client_id=v_client;
  if not found or (not v_col.is_active and (tg_op='INSERT' or old.receiver_collector_id is distinct from new.receiver_collector_id
      or (new.state='Completed' and old.state<>'Completed'))) then
    raise exception 'Choose an active collector authorized for this client' using errcode='23514';
  end if;
  if tg_op='INSERT' or old.receiver_collector_id is distinct from new.receiver_collector_id then
    new.receiver_name:=v_col.name; new.receiver_phone:=v_col.phone;
  end if;
  return new;
end $$;
revoke all on function guard_handover_collector() from public,anon,authenticated;
create trigger guard_handover_collector before insert or update on operation_sessions for each row execute function guard_handover_collector();

create function public.guard_client_id_before_custody()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_booking uuid; v_client uuid; v_operation operation_kind; v_session uuid; v_collector uuid;
begin
  if tg_table_name='booking_stage_transitions' then
    if new.to_stage<>'On Rent' or new.is_reversal then return new; end if;
    v_booking:=new.booking_id;
  elsif tg_table_name='session_line_movements' then
    v_session:=new.session_id;
    select booking_id,operation into v_booking,v_operation from operation_sessions where id=v_session;
    if v_operation is distinct from 'Handover' then return new; end if;
  elsif tg_table_name='operation_sessions' then
    if new.operation<>'Handover' or new.state<>'Completed' then return new; end if;
    v_booking:=new.booking_id; v_session:=new.id;
  elsif tg_table_name='handover_lines' then
    if new.state<>'Picked Up' then return new; end if;
    if tg_op='UPDATE' and new.state=old.state and new.booking_line_id=old.booking_line_id then return new; end if;
    v_session:=coalesce(new.completed_session_id,new.first_session_id);
    select booking_id into v_booking from booking_lines where id=new.booking_line_id;
  else
    if new.unit_state<>'Picked Up' then return new; end if;
    if tg_op='UPDATE' and new.unit_state=old.unit_state and new.booking_line_id=old.booking_line_id then return new; end if;
    v_session:=new.handover_session_id;
    select booking_id into v_booking from booking_lines where id=new.booking_line_id;
  end if;
  if v_session is null then
    select id into v_session from operation_sessions where booking_id=v_booking and operation='Handover'
      and cancelled_at is null order by session_no desc limit 1;
  end if;
  select client_id into v_client from bookings where id=v_booking;
  select receiver_collector_id into v_collector from operation_sessions where id=v_session;
  if v_collector is not null and not exists(select 1 from client_collectors
      where id=v_collector and client_id=v_client and is_active) then
    raise exception 'Choose an active collector authorized for this client' using errcode='23514';
  end if;
  if v_client is null or not client_identity_valid_internal(v_client) then
    raise exception 'GATE:gate.handover.client_id_missing|Add a valid client ID with a photo on file before handing over equipment.' using errcode='P0001';
  end if;
  return new;
end $$;
revoke all on function guard_client_id_before_custody() from public,anon,authenticated;
create trigger guard_client_id_before_stage before insert on booking_stage_transitions for each row execute function guard_client_id_before_custody();
create trigger guard_client_id_before_movement before insert on session_line_movements for each row execute function guard_client_id_before_custody();
create trigger guard_client_id_before_handover before insert or update on handover_lines for each row execute function guard_client_id_before_custody();
create trigger guard_client_id_before_unit before insert or update on booking_line_units for each row execute function guard_client_id_before_custody();
create trigger guard_client_id_before_session_close before insert or update on operation_sessions for each row execute function guard_client_id_before_custody();

commit;
