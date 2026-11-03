-- 0191_proof_of_delivery.sql
-- T4-03 / DELIVERY_DISPATCH_PHASE2: Proof of delivery
-- Receiver name plus drawn signature and optional photo, linked to the delivery job and document registry.
begin;

-- 1. Add proof columns to delivery_jobs
alter table public.delivery_jobs
  add column if not exists signature_svg text,
  add column if not exists signature_file_id uuid references public.evidence_files(id),
  add column if not exists photo_file_id uuid references public.evidence_files(id),
  add column if not exists photo_url text;

-- 2. Add delivery_job_id anchor to evidence_references
alter table public.evidence_references
  add column if not exists delivery_job_id uuid references public.delivery_jobs(id);

alter table public.evidence_references
  drop constraint if exists evidence_references_operational_stage_needs_a_session;

alter table public.evidence_references
  add constraint evidence_references_operational_stage_needs_a_session
    check (
      operation_stage not in ('Packing', 'Pickup', 'Delivery', 'Return', 'Inspection')
      or session_id is not null
      or delivery_job_id is not null
    );

-- 3. Replace delivery_transition_job to accept signature & photo
drop function if exists public.delivery_transition_job(uuid,text,text,uuid,text,text);

create or replace function public.delivery_transition_job(
  p_job_id uuid,
  p_expected_status text,
  p_next_status text,
  p_request_key uuid,
  p_recipient text default null,
  p_note text default null,
  p_signature_svg text default null,
  p_signature_file_id uuid default null,
  p_photo_file_id uuid default null,
  p_photo_url text default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_role text := (
    select u.primary_role::text from public.users u
    where u.id = auth.uid() and u.is_active
  );
  v_job public.delivery_jobs%rowtype;
  v_booking public.bookings%rowtype;
  v_receipt public.delivery_job_events%rowtype;
  v_manager boolean;
  v_warehouse boolean;
  v_assigned_driver boolean;
  v_clean_recipient text;
begin
  if v_actor is null or p_job_id is null or p_request_key is null
     or not exists (select 1 from public.users u where u.id = v_actor and u.is_active) then
    raise exception 'Delivery transition requires an authenticated actor' using errcode = '42501';
  end if;

  select * into v_job from public.delivery_jobs where id = p_job_id for update;
  if not found then raise exception 'Delivery job not found'; end if;

  v_manager := v_role in ('Owner','Admin') or (
    v_role in ('Manager','Coordinator') and exists (
      select 1 from public.users u where u.id = v_actor and u.branch_id = v_job.branch_id
    )
  );
  v_warehouse := v_role = 'Warehouse' and exists (
    select 1 from public.users u where u.id = v_actor and u.branch_id = v_job.branch_id
  );
  v_assigned_driver := v_role = 'Driver' and v_job.assigned_driver_id = v_actor;

  if not (v_manager or v_warehouse or v_assigned_driver) then
    raise exception 'Delivery transition role or assignment denied' using errcode = '42501';
  end if;

  select * into v_receipt from public.delivery_job_events where request_key = p_request_key;
  if found then
    if v_receipt.job_id = p_job_id and v_receipt.actor_id = v_actor
       and v_receipt.event_kind = 'Transition'
       and v_receipt.previous_status = p_expected_status
       and v_receipt.next_status = p_next_status
       and v_receipt.metadata->>'request_fingerprint' = md5(
         jsonb_build_array(p_request_key::text, coalesce(btrim(p_recipient),''), coalesce(btrim(p_note),''))::text
       ) then
      return p_job_id;
    end if;
    raise exception 'Transition key belongs to a different request';
  end if;

  if v_job.status is distinct from p_expected_status then
    raise exception 'Delivery status changed. Reload before saving.' using errcode = '40001';
  end if;

  if not (
      (p_expected_status = 'Scheduled' and p_next_status = 'Ready' and (v_manager or v_warehouse))
   or (p_expected_status = 'Ready' and p_next_status = 'In Transit' and (v_manager or v_assigned_driver))
   or (p_expected_status = 'In Transit' and p_next_status = 'Delivered' and (v_manager or v_assigned_driver))
   or (p_expected_status in ('Scheduled','Ready','In Transit') and p_next_status = 'Failed' and v_manager)
  ) then
    raise exception 'This delivery transition is not permitted' using errcode = '42501';
  end if;

  select * into v_booking from public.bookings where id = v_job.booking_id for share;
  if not found or v_booking.cancelled_at is not null then
    raise exception 'Cancelled or missing booking cannot be dispatched';
  end if;

  if p_next_status in ('Ready','In Transit') and v_job.leg = 'Outbound'
     and v_booking.stage not in ('Packed','On Rent') then
    raise exception 'Packing must finish before outbound dispatch';
  end if;

  if p_next_status = 'In Transit' and (
    v_job.assigned_driver_id is null and nullif(btrim(coalesce(v_job.rider_name, '')), '') is null
  ) then
    raise exception 'An active assigned driver or hired rider is required before dispatch';
  end if;

  if p_next_status = 'Delivered' then
    v_clean_recipient := btrim(coalesce(p_recipient,''));
    if length(v_clean_recipient) < 2 then
      raise exception 'Delivery receipt requires the recipient name (minimum 2 characters)';
    end if;
  end if;

  if p_next_status = 'Failed' and length(btrim(coalesce(p_note,''))) < 10 then
    raise exception 'Failed dispatch requires an explanatory note';
  end if;

  update public.delivery_jobs
  set status = p_next_status,
      dispatched_at = case when p_next_status = 'In Transit' then now() else dispatched_at end,
      delivered_at = case when p_next_status = 'Delivered' then now() else delivered_at end,
      received_by = case when p_next_status = 'Delivered' then v_clean_recipient else received_by end,
      last_note = nullif(btrim(coalesce(p_note,'')),''),
      signature_svg = case when p_next_status = 'Delivered' then coalesce(p_signature_svg, signature_svg) else signature_svg end,
      signature_file_id = case when p_next_status = 'Delivered' then coalesce(p_signature_file_id, signature_file_id) else signature_file_id end,
      photo_file_id = case when p_next_status = 'Delivered' then coalesce(p_photo_file_id, photo_file_id) else photo_file_id end,
      photo_url = case when p_next_status = 'Delivered' then coalesce(p_photo_url, photo_url) else photo_url end,
      version = version + 1,
      updated_at = now(),
      updated_by = v_actor
  where id = p_job_id;

  -- If delivered, link proof to booking's Delivery Note in document_registry if present
  if p_next_status = 'Delivered' then
    update public.document_registry
       set signed_at = coalesce(signed_at, now()),
           signed_by_name = coalesce(signed_by_name, v_clean_recipient),
           signature_url = coalesce(signature_url, p_signature_svg, p_photo_url),
           lifecycle_status = case when lifecycle_status = 'Draft' then 'Signed' else lifecycle_status end,
           updated_at = now()
     where booking_id = v_job.booking_id
       and document_type = 'Delivery Note';
  end if;

  insert into public.delivery_job_events (
    request_key, job_id, event_kind, previous_status, next_status, actor_id, metadata
  ) values (
    p_request_key, p_job_id, 'Transition', p_expected_status, p_next_status, v_actor,
    jsonb_strip_nulls(jsonb_build_object(
      'request_fingerprint', md5(
        jsonb_build_array(p_request_key::text, coalesce(btrim(p_recipient),''), coalesce(btrim(p_note),''))::text
      ),
      'has_signature', (p_signature_svg is not null or p_signature_file_id is not null),
      'signature_file_id', p_signature_file_id,
      'has_photo', (p_photo_file_id is not null or p_photo_url is not null),
      'photo_file_id', p_photo_file_id
    ))
  );

  return p_job_id;
end;
$$;

revoke all on function public.delivery_transition_job(uuid,text,text,uuid,text,text,text,uuid,uuid,text) from public, anon;
grant execute on function public.delivery_transition_job(uuid,text,text,uuid,text,text,text,uuid,uuid,text) to authenticated;

-- 4. Update rider_complete_delivery to record signature_svg and photo_url on delivery_jobs and document_registry
create or replace function public.rider_complete_delivery(
  p_token_hash text,
  p_receiver_name text,
  p_signature_svg text default null,
  p_photo_url text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_link public.delivery_job_links%rowtype;
  v_job public.delivery_jobs%rowtype;
  v_clean_receiver text;
begin
  if p_token_hash is null or char_length(p_token_hash) <> 64 then
    raise exception 'Invalid delivery token' using errcode = '42501';
  end if;

  v_clean_receiver := btrim(coalesce(p_receiver_name, ''));
  if length(v_clean_receiver) < 2 then
    raise exception 'Receiver name is required (minimum 2 characters)';
  end if;

  select * into v_link from public.delivery_job_links where token_hash = p_token_hash for update;
  if not found then raise exception 'Delivery link does not exist' using errcode = '42501'; end if;
  if v_link.revoked_at is not null then raise exception 'Delivery link has been revoked' using errcode = '42501'; end if;
  if v_link.expires_at <= now() then raise exception 'Delivery link has expired' using errcode = '42501'; end if;
  if v_link.completed_at is not null then raise exception 'Delivery link has already been completed' using errcode = '42501'; end if;

  select * into v_job from public.delivery_jobs where id = v_link.job_id for update;
  if not found then raise exception 'Delivery job not found'; end if;

  if v_job.status = 'Delivered' then
    raise exception 'Delivery job is already marked as Delivered';
  end if;

  if v_job.status = 'Failed' then
    raise exception 'Delivery job is marked as Failed and cannot be completed';
  end if;

  -- Complete the link atomically
  update public.delivery_job_links
     set completed_at = now()
   where id = v_link.id;

  -- Complete the job and record proof of delivery
  update public.delivery_jobs
     set status = 'Delivered',
         delivered_at = now(),
         received_by = v_clean_receiver,
         signature_svg = coalesce(p_signature_svg, signature_svg),
         photo_url = coalesce(p_photo_url, photo_url),
         version = version + 1,
         updated_at = now()
   where id = v_job.id;

  -- Also link to Delivery Note on the booking if present
  update public.document_registry
     set signed_at = coalesce(signed_at, now()),
         signed_by_name = coalesce(signed_by_name, v_clean_receiver),
         signature_url = coalesce(signature_url, p_signature_svg, p_photo_url),
         lifecycle_status = case when lifecycle_status = 'Draft' then 'Signed' else lifecycle_status end,
         updated_at = now()
   where booking_id = v_job.booking_id
     and document_type = 'Delivery Note';

  -- Record event
  insert into public.delivery_job_events (
    request_key, job_id, event_kind, previous_status, next_status, actor_id, metadata
  ) values (
    gen_random_uuid(),
    v_job.id,
    'Transition',
    v_job.status,
    'Delivered',
    v_link.created_by,
    jsonb_build_object(
      'rider_name', v_link.rider_name,
      'rider_link_id', v_link.id,
      'receiver_name', v_clean_receiver,
      'has_signature', p_signature_svg is not null and length(p_signature_svg) > 10,
      'has_photo', p_photo_url is not null and length(p_photo_url) > 5,
      'signature_svg', p_signature_svg,
      'photo_url', p_photo_url
    )
  );

  return jsonb_build_object(
    'success', true,
    'status', 'Delivered',
    'received_by', v_clean_receiver
  );
end;
$$;

revoke all on function public.rider_complete_delivery(text, text, text, text) from public, anon;
grant execute on function public.rider_complete_delivery(text, text, text, text) to authenticated, service_role;

commit;
