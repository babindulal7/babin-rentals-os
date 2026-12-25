-- 0361_money_locks_and_safe_retries.sql
-- AUD-009 (independent audit, 23 Dec 2026). Written and tested locally; NOT applied anywhere (N-5).
--
-- Reproduced on PostgreSQL 17:
--   * two payments at the same moment: one vanished from the balance (10 of 15 runs) or the bill was paid twice (3 of 15);
--   * more deposit could be released or applied than was held, and two receipts at once stored only one;
--   * a rental put back to Quote could never be confirmed again (4 of 4);
--   * a retried Extend added the days twice (Law 8);
--   * one confirmation from a computer with a fast clock blocked every later step of that rental;
--   * 8 of the 15 project types the form offers were refused by create_booking;
--   * Issue invoice recorded whichever person the caller named;
--   * document, repair and sub-rental numbers came from a count that staff may not read;
--   * the Booqable import could not store its references;
--   * the client list counted voided invoices, and unissued drafts of cancelled rentals, as money owed, and a fully
--     reversed payment as money paid;
--   * a sub-rental added to a confirmed rental was saved but never reached its Draft bill (W15).
--
-- No price, VAT, billing-day, deposit-requirement or approval rule changes. No stored row changes.
-- Revert: supabase/rollbacks/0361_revert.sql.

begin;

-- 1. One money movement at a time per bill, and per deposit. SECURITY DEFINER because the lock needs UPDATE rights a
--    Coordinator recording a payment does not have; it returns nothing and changes nothing.
create or replace function public.lock_money_target()
 returns trigger language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
declare
  v_booking uuid;
  v_invoice uuid;
  v_deposit record;
  v_left numeric(14,2);
begin
  if TG_TABLE_NAME = 'deposit_movements' then
    select id into v_deposit from security_deposits where id = NEW.security_deposit_id for update;
    if NEW.movement_type in ('Released', 'Applied') then
      select coalesce(sum(case when movement_type = 'Received' then amount else -amount end), 0) into v_left
        from deposit_movements where security_deposit_id = NEW.security_deposit_id;
      if NEW.amount > v_left then
        raise exception 'GATE:gate.deposit.over_release|This is more than the deposit still held. Nothing was saved.'
          using errcode = '23514';
      end if;
    end if;
    return NEW;
  end if;

  if TG_TABLE_NAME = 'payment_reversals' then
    select booking_id, invoice_id into v_booking, v_invoice from payments where id = NEW.original_payment_id;
  else
    v_booking := NEW.booking_id;
    v_invoice := NEW.invoice_id;
  end if;
  -- The rental first, then its bill: the order Edit, Extend and Confirm use. It also makes two advances with no bill yet
  -- wait for each other, so together they cannot pass the rental's ceiling.
  if v_booking is null and v_invoice is not null then
    select booking_id into v_booking from invoices where id = v_invoice;
  end if;
  perform 1 from bookings where id = v_booking for no key update;
  -- An advance with no invoice counts on the booking's first live invoice (AGB-09).
  if v_invoice is null and v_booking is not null then
    v_invoice := booking_advance_anchor_invoice(v_booking);
  end if;
  perform 1 from invoices where id = v_invoice for update;
  return NEW;
end $$;
revoke execute on function public.lock_money_target() from public, anon, authenticated;
create trigger a00_lock_money_target before insert on public.payments
  for each row execute function public.lock_money_target();
create trigger a00_lock_money_target before insert on public.payment_reversals
  for each row execute function public.lock_money_target();
create trigger a01_lock_money_target before insert on public.deposit_movements
  for each row execute function public.lock_money_target();

-- 2. A stage change is never later than the server's own clock.
create or replace function public.clamp_stage_transition_time()
 returns trigger language plpgsql set search_path to 'public', 'pg_temp'
as $$
begin
  -- Only the lifecycle function itself is exempt, not a browser that types its name as the source.
  if NEW.source = 'manage_rental_lifecycle' and not public.is_direct_browser_write() then return NEW; end if;
  NEW.occurred_at := least(NEW.occurred_at, clock_timestamp());
  return NEW;
end $$;
revoke execute on function public.clamp_stage_transition_time() from public, anon, authenticated;
create trigger a01_stage_transition_time before insert on public.booking_stage_transitions
  for each row execute function public.clamp_stage_transition_time();

-- 3. Small corrections inside long functions. Each names the exact text it replaces and stops if that text is not there
--    exactly once, so it can never half-apply to a database that differs.
create function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare
  v_def text := replace(replace(pg_get_functiondef(p_fn), E'\r\n', E'\n'), E'\r', E'\n');
  v_old text := replace(replace(p_old, E'\r\n', E'\n'), E'\r', E'\n');
  v_new text := replace(replace(p_new, E'\r\n', E'\n'), E'\r', E'\n');
begin
  if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
    raise exception '0361: % does not contain the expected text exactly once. Nothing was changed.', p_fn;
  end if;
  execute replace(v_def, v_old, v_new);
end $$;

select pg_temp.patch('public.confirm_booking_atomic(uuid,uuid,uuid,timestamptz,text)',
  'v_occurred_at := coalesce(p_occurred_at, now());',
  'v_occurred_at := least(coalesce(p_occurred_at, now()), now());  -- AUD-009: the server clock decides when a hold expires');

select pg_temp.patch('public.issue_invoice(jsonb)',
  $a$v_actor        uuid    := nullif(coalesce(p_payload ->> 'issued_by', p_payload ->> 'actor_id', ''), '')::uuid;$a$,
  $a$v_actor        uuid    := auth_user_id();  -- AUD-009: the session, never the payload$a$);

-- The first confirmation keeps its fixed key; a later one gets its own, because the audit log takes each key once.
select pg_temp.patch('public.create_draft_invoice_on_confirm()',
  $a$    ) values (
      v_client_uuid,
      'money movement',$a$,
  $a$    ) values (
      case when exists (select 1 from audit_events where client_uuid = v_client_uuid) then gen_random_uuid() else v_client_uuid end,
      'money movement',$a$);

-- Law 8: the same request, sent again, returns the first answer.
select pg_temp.patch('public.extend_booking(jsonb)',
  $a$  select * into v_booking from bookings where id = v_booking_id;
  if not found then$a$,
  $a$  select * into v_booking from bookings where id = v_booking_id for update;
  if v_client_uuid is not null and auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator') then
    select jsonb_build_object(
             'success', true, 'booking_id', v_booking_id, 'booking_no', v_booking.booking_no,
             'old_return_at', (a.old_values ->> 'return_at')::timestamptz,
             'new_return_at', (a.new_values ->> 'return_at')::timestamptz,
             'days_added', (a.new_values ->> 'days_added')::integer,
             'clash_decision', a.new_values ->> 'clash_decision', 'replayed', true)
      into v_resync
      from audit_events a
     where a.client_uuid = v_client_uuid and a.table_name = 'bookings' and a.record_id = v_booking_id
       and a.actor_id = auth_user_id() and (a.new_values ->> 'days_added')::integer = v_days;
    if v_resync is not null then
      return v_resync;
    end if;
  end if;
  if v_booking.id is null then$a$);

-- A retried clash decision keeps its first choice; a changed one is refused instead of quietly using the old one.
select pg_temp.patch('public.record_extension_clash_decision(jsonb)',
  $a$    if v_decision_id is not null then$a$,
  $a$    if v_decision_id is not null then
      if exists (select 1 from public.extension_clash_decisions
                  where id = v_decision_id and (decision, days, reason) is distinct from (v_decision, v_days, v_reason)) then
        raise exception 'GATE:gate.extend.changed_retry|This extension was already sent with a different choice or reason. Put the first one back, or reload the booking and start again.'
          using errcode = 'P0001';
      end if;$a$);

-- The 15 types of bookings_project_type_allowed and src/lib/projectTypes.ts.
select pg_temp.patch('public.create_booking(jsonb)',
  $a$'Commercial / Ad',$a$, $a$'Commercial / Advertisement', 'Event', 'Photography', 'Student Project',$a$);
select pg_temp.patch('public.create_booking(jsonb)', $a$'Corporate Video',$a$, $a$'Corporate',$a$);
select pg_temp.patch('public.create_booking(jsonb)', $a$'Wedding / Event',$a$, $a$'Wedding',$a$);
select pg_temp.patch('public.create_booking(jsonb)', $a$'Television / Series',$a$, $a$'TV / Broadcast', 'Web / Digital Content',$a$);

-- 4. Numbers come from a counter, starting after the highest number already used this year.
insert into public.number_sequences (sequence_key, prefix, include_year, padding, current_year, current_value)
select k.key, k.prefix, true, 4, extract(year from current_date)::int, coalesce((
         select max(substring(u.no from '^' || k.prefix || '\d{4}-(\d+)$')::bigint)
           from (select document_no as no from public.document_registry
                 union all select record_no from public.maintenance_records) u
          where u.no like k.prefix || extract(year from current_date)::int || '-%'), 0)
  from (values ('document', 'DOC-'), ('maintenance', 'MNT-')) k(key, prefix)
on conflict (sequence_key) do nothing;
-- Sub-rental references were a count of the lines, and some were kept in the line's note.
insert into public.number_sequences (sequence_key, prefix, include_year, padding, current_year, current_value)
select 'sub_rental', 'SR-', true, 4, extract(year from current_date)::int,
       greatest(count(*), coalesce(max(substring(line_note from 'SR-' || extract(year from current_date)::int || '-(\d+)')::bigint), 0))
  from public.booking_lines where line_type = 'Sub-rental'
on conflict (sequence_key) do nothing;

-- 5. The Booqable import stores its references: the two roles that may already read them.
create policy external_refs_insert on public.external_refs for insert to authenticated
  with check (auth_user_role() in ('Owner', 'Admin'));

-- 6. Client balances follow the ledger. Same columns, same order, same options as the view it replaces.
do $$
declare
  v_def text := pg_get_viewdef('public.client_directory_v'::regclass, true);
  v_opts text := (select array_to_string(reloptions, ', ') from pg_class where oid = 'public.client_directory_v'::regclass);
  v_owed_old constant text := 'WHERE i.client_id = c.id';
  v_owed_new constant text := 'WHERE i.client_id = c.id AND i.voided_at IS NULL AND i.status <> ''Void''::invoice_status AND NOT (i.status = ''Draft''::invoice_status AND EXISTS (SELECT 1 FROM bookings cb WHERE cb.id = i.booking_id AND cb.cancelled_at IS NOT NULL))';
  v_paid_old constant text := 'sum(p.amount) AS paid_total';
  v_paid_new constant text := 'sum(p.amount - COALESCE((SELECT sum(r.amount) FROM payment_reversals r WHERE r.original_payment_id = p.id), 0::numeric)) AS paid_total';
begin
  if (length(v_def) - length(replace(v_def, v_owed_old, ''))) / length(v_owed_old) <> 1
     or (length(v_def) - length(replace(v_def, v_paid_old, ''))) / length(v_paid_old) <> 1 then
    raise exception '0361: client_directory_v is not the expected version. Nothing was changed.';
  end if;
  execute 'create or replace view public.client_directory_v' || coalesce(' with (' || v_opts || ')', '') || ' as '
    || replace(replace(v_def, v_owed_old, v_owed_new), v_paid_old, v_paid_new);
end $$;

-- 7. W15: the Draft follows the booking. The other line writers already re-sync it; the sub-rental form writes the line
--    directly. An issued invoice is not touched (resync_draft_invoice changes a Draft only).
create or replace function public.resync_draft_after_subrental()
 returns trigger language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
begin
  if exists (select 1 from invoices where booking_id = NEW.booking_id and status = 'Draft' and voided_at is null) then
    perform resync_draft_invoice(NEW.booking_id);
  end if;
  return NEW;
end $$;
revoke execute on function public.resync_draft_after_subrental() from public, anon, authenticated;
create trigger trg_resync_draft_after_subrental after insert on public.booking_lines
  for each row when (NEW.line_type = 'Sub-rental' and public.is_direct_browser_write()) execute function public.resync_draft_after_subrental();

commit;
