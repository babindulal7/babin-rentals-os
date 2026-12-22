-- RULING 2026-12-22: a signature-required step cannot complete without a valid signature image (RC-20 item 4).
--
-- Before this, the database accepted a typed name: any row in `signatures`, even the staff
-- member's own sign-off, let a booking move to On Rent, and rows could be edited or deleted.
--
-- What it checks is the record of the image (type, size, owner, booking). It cannot see the
-- picture itself, so a blank drawing is refused by the signing screen, not here.

begin;

create or replace function public.enforce_signature_artifact()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_uid uuid;
  v_booking uuid;
  v_branch uuid;
begin
  -- Browser sessions only: seeds, imports and definer jobs are not a person signing.
  if current_user not in ('authenticated', 'anon') then
    return case when TG_OP = 'DELETE' then OLD else NEW end;
  end if;

  if TG_OP = 'DELETE' then
    raise exception 'GATE:gate.signature.immutable|A captured signature cannot be removed.' using errcode = 'P0001';
  end if;
  if TG_OP = 'UPDATE' then
    if (to_jsonb(NEW) - 'sealed_at') is distinct from (to_jsonb(OLD) - 'sealed_at')
       or (OLD.sealed_at is not null and NEW.sealed_at is distinct from OLD.sealed_at) then
      raise exception 'GATE:gate.signature.immutable|A captured signature cannot be changed.' using errcode = 'P0001';
    end if;
    return NEW;
  end if;

  v_uid := public.auth_user_id();
  NEW.created_by := v_uid;
  NEW.created_at := now();

  if NEW.signed_at > now() + interval '5 minutes' then
    raise exception 'GATE:gate.signature.time|The signature time is in the future. Check the device clock.' using errcode = 'P0001';
  end if;

  if NEW.signature_evidence_file_id is null then
    -- Warehouse staff sign off by their own login; everyone else is another person and signs on the glass.
    if NEW.signature_role in ('Receiver', 'Driver', 'Returning person') then
      raise exception 'GATE:gate.signature.image_missing|This signature has no drawn image. Ask the person to sign again.' using errcode = 'P0001';
    end if;
    return NEW;
  end if;

  select s.booking_id, b.branch_id into v_booking, v_branch
    from public.operation_sessions s
    join public.bookings b on b.id = s.booking_id
   where s.id = NEW.session_id;

  if not exists (
       select 1 from public.evidence_files f
        where f.id = NEW.signature_evidence_file_id
          and f.media_type = 'Image'
          and lower(f.format) in ('jpg', 'jpeg', 'png', 'webp')
          and f.size_bytes > 0
          and f.removed_at is null
          and f.created_by = v_uid
          and exists (select 1 from public.evidence_references r
                       where r.evidence_file_id = f.id and r.booking_id = v_booking)
     )
     or exists (
       select 1 from public.signatures other
        where other.signature_evidence_file_id = NEW.signature_evidence_file_id
          and (other.session_id, other.signature_role) is distinct from (NEW.session_id, NEW.signature_role)
     ) then
    raise exception 'GATE:gate.signature.image_invalid|The signature image is not valid for this booking. Sign again.' using errcode = 'P0001';
  end if;

  return NEW;
end;
$$;

revoke all on function public.enforce_signature_artifact() from public, anon, authenticated;

drop trigger if exists trg_signature_artifact on public.signatures;
create trigger trg_signature_artifact
  before insert or update or delete on public.signatures
  for each row execute function public.enforce_signature_artifact();

create or replace function public.audit_signature_captured()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if public.auth_user_id() is not null then
    insert into public.audit_events (client_uuid, table_name, record_id, action, actor_id, actor_role, branch_id, new_values)
    select gen_random_uuid(), 'signatures', NEW.id, 'Create', public.auth_user_id(), public.auth_user_role(), b.branch_id,
           jsonb_build_object('session_id', NEW.session_id, 'booking_id', s.booking_id, 'signature_role', NEW.signature_role,
                              'signer_name', NEW.signer_name, 'signed_at', NEW.signed_at,
                              'signature_evidence_file_id', NEW.signature_evidence_file_id)
      from public.operation_sessions s
      join public.bookings b on b.id = s.booking_id
     where s.id = NEW.session_id;
  end if;
  return null;
end;
$$;

revoke all on function public.audit_signature_captured() from public, anon, authenticated;

drop trigger if exists trg_signature_audit on public.signatures;
create trigger trg_signature_audit
  after insert on public.signatures
  for each row execute function public.audit_signature_captured();

-- The signed image itself cannot be swapped or withdrawn afterwards.
create or replace function public.protect_signature_image()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if public.auth_user_id() is not null
     and exists (select 1 from public.signatures where signature_evidence_file_id = OLD.id)
     and (TG_OP = 'DELETE'
          or (NEW.content_hash, NEW.storage_path, NEW.media_type, NEW.format, NEW.size_bytes, NEW.created_by, NEW.removed_at)
             is distinct from
             (OLD.content_hash, OLD.storage_path, OLD.media_type, OLD.format, OLD.size_bytes, OLD.created_by, OLD.removed_at)) then
    raise exception 'GATE:gate.signature.immutable|This image is a captured signature and cannot be changed or removed.' using errcode = 'P0001';
  end if;
  return case when TG_OP = 'DELETE' then OLD else NEW end;
end;
$$;

revoke all on function public.protect_signature_image() from public, anon, authenticated;

drop trigger if exists trg_signature_image_protect on public.evidence_files;
create trigger trg_signature_image_protect
  before update or delete on public.evidence_files
  for each row execute function public.protect_signature_image();

-- Equipment leaves only against the receiver's own signature.
create or replace function public.require_receiver_signature()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_session uuid;
begin
  if public.auth_user_id() is null
     or NEW.from_stage is distinct from 'Packed' or NEW.to_stage <> 'On Rent' or coalesce(NEW.is_reversal, false) then
    return NEW;
  end if;

  select id into v_session from public.operation_sessions
   where booking_id = NEW.booking_id and operation = 'Handover' and state in ('In Progress', 'Completed')
   order by created_at desc limit 1;

  -- No session is refused by the existing gate; a service-only booking hands nothing over.
  if v_session is null or not exists (
       select 1 from public.booking_lines
        where booking_id = NEW.booking_id and voided_at is null
          and line_type not in ('Service', 'Sub-rental', 'Manual item')) then
    return NEW;
  end if;

  if not exists (
       select 1 from public.signatures
        where session_id = v_session and signature_role = 'Receiver' and signature_evidence_file_id is not null) then
    raise exception 'GATE:gate.handover.receiver_unsigned|The receiver has not signed. Capture their signature before releasing the equipment.' using errcode = 'P0001';
  end if;
  return NEW;
end;
$$;

revoke all on function public.require_receiver_signature() from public, anon, authenticated;

drop trigger if exists zz_receiver_signature on public.booking_stage_transitions;
create trigger zz_receiver_signature
  before insert on public.booking_stage_transitions
  for each row execute function public.require_receiver_signature();

do $$
begin
  if (select count(*) from pg_trigger where tgname in
        ('trg_signature_artifact', 'trg_signature_audit', 'trg_signature_image_protect', 'zz_receiver_signature')) <> 4 then
    raise exception '0338: a signature trigger is missing';
  end if;
end $$;

commit;
