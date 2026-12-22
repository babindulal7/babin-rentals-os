begin;

-- =============================================================================
-- 0347_evidence_lock_on_close_and_anchor_scope.sql - 22 Dec 2026
-- Independent audit 2026-12-21 (Agent B), findings AGB-03 and AGB-04, on RC-19.4 (0332).
--
-- WRITTEN, NOT APPLIED. Tested locally under PGlite (check:pglite, check:lifecycle L172-L173).
-- N-5: Babin applies after the backup step. Revert: supabase/rollbacks/0347_revert.sql.
--
-- Why.
--   AGB-03. 0332 enforces "a locked evidence file cannot change, and its references cannot be
--   added, removed or reassigned", and says locked_at "is set when the booking reaches Stage 11
--   Closed (0003)". Nothing ever set it: no function, trigger or app path writes locked_at, so the
--   lock never engaged on real data. A floor role could still soft-remove evidence of a closed booking.
--   AGB-04. 0332's branch test for Warehouse and Technician reads evidence_references.booking_id
--   only, and booking_id is "scoping only" (0003). Naming an own-branch booking while anchoring the
--   evidence to another branch's session (or return line, packing line, damage finding, cleaning
--   entry) passed.
--
-- What.
--   1. AGB-03: an AFTER UPDATE OF stage trigger on bookings. When a booking moves into Closed, every
--      evidence file referenced (and not soft-removed) by that booking, by one of its operation
--      sessions, packing lines, return lines, damage findings or cleaning-queue entries gets
--      locked_at = now(). 0332's two lock guards then apply to it for every role.
--   2. AGB-04: a BEFORE INSERT OR UPDATE trigger on evidence_references. Each anchor that is set
--      (session_id, packing_line_id, return_line_id, damage_finding_id, cleaning_queue_entry_id) must
--      resolve to a booking, and to the same booking as booking_id when booking_id is set. The 0332
--      policy already requires a floor role's booking_id to be in its own branch, so every anchor of a
--      floor-role write is now in that branch too. When booking_id is not set (Owner, Admin, Manager
--      only, by the 0332 policy) the anchors must still agree with each other.
--
-- Not changed: who may link evidence (0332 policy), the lock guards themselves, and anchors that are
-- not booking operations (item_id, bundle_id, serial, maintenance_id, client_id, case_id).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Shared: the booking each operational anchor belongs to. Null when the anchor is not set or does
-- not resolve. Security definer so the answer does not depend on which rows the caller can read.
-- ---------------------------------------------------------------------------
create or replace function public.evidence_anchor_booking(p_kind text, p_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case p_kind
    when 'session' then
      (select s.booking_id from public.operation_sessions s where s.id = p_id)
    when 'packing_line' then
      (select s.booking_id
         from public.packing_lines pl
         join public.operation_sessions s on s.id = pl.session_id
        where pl.id = p_id)
    when 'return_line' then
      (select bl.booking_id
         from public.return_lines rl
         join public.booking_lines bl on bl.id = rl.booking_line_id
        where rl.id = p_id)
    when 'cleaning_entry' then
      (select coalesce(c.booking_id, bl.booking_id)
         from public.cleaning_queue_entries c
         left join public.return_lines rl on rl.id = c.return_line_id
         left join public.booking_lines bl on bl.id = rl.booking_line_id
        where c.id = p_id)
    when 'damage_finding' then
      (select coalesce(rbl.booking_id, c.booking_id, cbl.booking_id)
         from public.damage_findings d
         left join public.return_lines rl on rl.id = d.return_line_id
         left join public.booking_lines rbl on rbl.id = rl.booking_line_id
         left join public.cleaning_queue_entries c on c.id = d.cleaning_queue_entry_id
         left join public.return_lines crl on crl.id = c.return_line_id
         left join public.booking_lines cbl on cbl.id = crl.booking_line_id
        where d.id = p_id)
  end;
$$;

comment on function public.evidence_anchor_booking(text, uuid) is
  'AGB-04 (0347): the booking an evidence anchor (session, packing_line, return_line, cleaning_entry, '
  'damage_finding) belongs to, or null. Used by the evidence anchor guard and the close lock.';

revoke all on function public.evidence_anchor_booking(text, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. AGB-03: closing a booking locks its evidence.
-- ---------------------------------------------------------------------------
create or replace function public.lock_evidence_on_booking_close()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if NEW.stage = 'Closed' and OLD.stage is distinct from 'Closed' then
    -- FIX 2026-12-22 (AGB-03): the lock 0332 enforces is set here, at Stage 11 Closed.
    update public.evidence_files f
       set locked_at = now()
     where f.locked_at is null
       and exists (
         select 1
           from public.evidence_references r
          where r.evidence_file_id = f.id
            and r.removed_at is null
            and (r.booking_id = NEW.id
                 or (r.session_id is not null and public.evidence_anchor_booking('session', r.session_id) = NEW.id)
                 or (r.packing_line_id is not null and public.evidence_anchor_booking('packing_line', r.packing_line_id) = NEW.id)
                 or (r.return_line_id is not null and public.evidence_anchor_booking('return_line', r.return_line_id) = NEW.id)
                 or (r.damage_finding_id is not null and public.evidence_anchor_booking('damage_finding', r.damage_finding_id) = NEW.id)
                 or (r.cleaning_queue_entry_id is not null and public.evidence_anchor_booking('cleaning_entry', r.cleaning_queue_entry_id) = NEW.id))
       );
  end if;
  return null;
end;
$$;

comment on function public.lock_evidence_on_booking_close() is
  'AGB-03 (0347): on the move into Closed, sets evidence_files.locked_at for every file the booking, '
  'its sessions or its operation lines reference. 0332 enforces the lock.';

revoke all on function public.lock_evidence_on_booking_close() from public, anon, authenticated;

drop trigger if exists trg_lock_evidence_on_booking_close on public.bookings;
create trigger trg_lock_evidence_on_booking_close
  after update of stage on public.bookings
  for each row execute function public.lock_evidence_on_booking_close();

-- ---------------------------------------------------------------------------
-- 2. AGB-04: every operational anchor belongs to the booking the reference names.
-- ---------------------------------------------------------------------------
create or replace function public.evidence_reference_anchor_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_anchor record;
  v_resolved uuid;
  v_expected uuid := NEW.booking_id;
begin
  if TG_OP = 'UPDATE'
     and NEW.booking_id is not distinct from OLD.booking_id
     and NEW.session_id is not distinct from OLD.session_id
     and NEW.packing_line_id is not distinct from OLD.packing_line_id
     and NEW.return_line_id is not distinct from OLD.return_line_id
     and NEW.damage_finding_id is not distinct from OLD.damage_finding_id
     and NEW.cleaning_queue_entry_id is not distinct from OLD.cleaning_queue_entry_id then
    return NEW;
  end if;

  for v_anchor in
    select a.kind, a.id
      from (values ('session', NEW.session_id),
                   ('packing_line', NEW.packing_line_id),
                   ('return_line', NEW.return_line_id),
                   ('damage_finding', NEW.damage_finding_id),
                   ('cleaning_entry', NEW.cleaning_queue_entry_id)) as a(kind, id)
     where a.id is not null
  loop
    v_resolved := public.evidence_anchor_booking(v_anchor.kind, v_anchor.id);
    if v_expected is null then
      -- No booking named (Owner, Admin, Manager only): the anchors must still agree with each other.
      v_expected := v_resolved;
    elsif v_resolved is distinct from v_expected then
      -- FIX 2026-12-22 (AGB-04): an anchor of another booking (and so possibly another branch) is refused.
      raise exception 'GATE:gate.evidence.anchor_mismatch|The evidence % does not belong to the booking this reference names (0347).', replace(v_anchor.kind, '_', ' ')
        using errcode = '42501';
    end if;
  end loop;

  return NEW;
end;
$$;

comment on function public.evidence_reference_anchor_guard() is
  'AGB-04 (0347): session, packing line, return line, damage finding and cleaning entry anchors of an '
  'evidence reference must resolve to the booking it names (and to one booking).';

revoke all on function public.evidence_reference_anchor_guard() from public, anon, authenticated;

drop trigger if exists evidence_references_anchor_guard on public.evidence_references;
create trigger evidence_references_anchor_guard
  before insert or update on public.evidence_references
  for each row execute function public.evidence_reference_anchor_guard();

-- Post-conditions.
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_lock_evidence_on_booking_close'
                  and tgrelid = 'public.bookings'::regclass and tgenabled = 'O') then
    raise exception '0347: trg_lock_evidence_on_booking_close is missing or disabled';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'evidence_references_anchor_guard'
                  and tgrelid = 'public.evidence_references'::regclass and tgenabled = 'O') then
    raise exception '0347: evidence_references_anchor_guard is missing or disabled';
  end if;
  if has_function_privilege('authenticated', 'public.evidence_anchor_booking(text, uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.evidence_anchor_booking(text, uuid)', 'EXECUTE') then
    raise exception '0347: evidence_anchor_booking is callable by an API role';
  end if;
end $$;

commit;
