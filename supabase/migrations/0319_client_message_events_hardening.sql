-- =============================================================================
-- 0319_client_message_events_hardening.sql — 16 Dec 2026 (renumbered from 0304 on 18 Dec 2026 to follow 0305-0318)
--
-- Closes remaining Customer Email Automation security and correctness gaps
-- across 0218_client_message_events.sql and 0219_payment_reminders.sql:
--
--   1. process_due_client_message_events(int):
--      - Stops inserting fake 'mock_sent' rows into email_log and never marks
--        email events 'sent' without a real provider receipt (matches 0270).
--      - Filters channel = 'whatsapp_draft' BEFORE LIMIT so unsendable email
--        rows cannot starve WhatsApp draft tasks (matches 0284).
--      - Re-checks booking state before emitting draft_ready: cancels pending
--        events for cancelled/closed bookings, cancels return_reminder and
--        late_return for Returned bookings, cancels pickup_reminder for
--        On Rent / Returned bookings, skips stale return_reminder after
--        scheduled return_at, and reschedules mismatched return_reminder rows.
--      - Revokes execute from public, anon, authenticated; grants service_role.
--      - Leaves sent_at NULL on draft_ready until staff actually marks sent.
--
--   2. trg_booking_client_message_events_fn():
--      - Keeps return_reminder (return_at - 2h) and late_return (return_at + 30m)
--        synchronized when return_at is updated while stage = 'On Rent'
--        (extensions before expiry reschedule the pending reminder).
--      - Cancels pending pickup_reminder on transition to 'On Rent'.
--
--   3. Revokes direct EXECUTE from public, anon, authenticated on 0218/0219
--      SECURITY DEFINER trigger functions (PostgreSQL fires triggers as owner).
--
--   4. mark_client_message_event_sent(uuid, uuid):
--      - Requires active staff, null-safe role guard, p_client_uuid not null,
--        branch scope for non-global roles, and money-visible role for
--        damage_charge.
--      - Restricts transitions strictly to channel = 'whatsapp_draft' and
--        status = 'draft_ready' (cannot mark email rows sent or skip draft).
--
--   5. get_pending_whatsapp_draft_tasks():
--      - Requires active staff, branch scope for non-global roles.
--      - Law 6: Floor roles (Warehouse, Technician, Driver) never receive
--        payment_reminder or damage_charge rows, and approved_amount /
--        outstanding_amount keys are stripped defensively.
--
--   6. pause_client_payment_reminders / resume_client_payment_reminders:
--      - Restrict to active money-visible staff roles (Owner, Admin, Manager,
--        Coordinator, Accounts), matching ClientDetail.tsx.
--
--   7. RLS on client_message_events and payment_reminders:
--      - Wraps auth calls in scalar subqueries (0276 initplan pattern).
--      - Enforces active staff check, branch scope for non-global roles,
--        Law 6 isolation for floor roles (no damage_charge / no payment_reminders),
--        and client own-row SELECT via public.auth_client_id().
--
-- Staging-first candidate only. Do NOT apply to live without owner approval
-- and fresh backup (N-5). Does NOT enable Cron or send real emails.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Trigger: Booking stage & On Rent extension reminder rescheduling
-- -----------------------------------------------------------------------------
create or replace function public.trg_booking_client_message_events_fn()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_client record;
  v_channel text;
begin
  select id, name, email, phone
  into v_client
  from public.clients
  where id = NEW.client_id;

  if v_client.id is not null and v_client.email is not null and trim(v_client.email) <> '' then
    v_channel := 'email';
  else
    v_channel := 'whatsapp_draft';
  end if;

  -- 1a. Pickup reminder (2 hours before pickup) while awaiting pickup (Booked / Packed)
  if NEW.stage in ('Booked', 'Packed') and NEW.cancelled_at is null and NEW.pickup_at is not null then
    insert into public.client_message_events (
      client_uuid, booking_id, event_type, channel, status, due_at,
      recipient_name, recipient_email, recipient_phone, payload
    ) values (
      gen_random_uuid(), NEW.id, 'pickup_reminder', v_channel, 'pending',
      NEW.pickup_at - interval '2 hours',
      v_client.name, v_client.email, v_client.phone,
      jsonb_build_object('booking_no', NEW.booking_no, 'pickup_at', NEW.pickup_at, 'return_at', NEW.return_at)
    )
    on conflict (booking_id, event_type, coalesce(finding_id, '00000000-0000-0000-0000-000000000000'::uuid))
    do update set
      due_at = excluded.due_at,
      channel = excluded.channel,
      recipient_name = excluded.recipient_name,
      recipient_email = excluded.recipient_email,
      recipient_phone = excluded.recipient_phone,
      payload = excluded.payload,
      updated_at = now()
    where client_message_events.status = 'pending';
  end if;

  -- 1b. Return reminder (2h before return_at) and late return (+30m grace end)
  --     Stay synchronized through On Rent so approved extensions reschedule pending reminders.
  if NEW.stage in ('Booked', 'Packed', 'On Rent') and NEW.cancelled_at is null and NEW.return_at is not null then
    insert into public.client_message_events (
      client_uuid, booking_id, event_type, channel, status, due_at,
      recipient_name, recipient_email, recipient_phone, payload
    ) values (
      gen_random_uuid(), NEW.id, 'return_reminder', v_channel, 'pending',
      NEW.return_at - interval '2 hours',
      v_client.name, v_client.email, v_client.phone,
      jsonb_build_object('booking_no', NEW.booking_no, 'return_at', NEW.return_at)
    )
    on conflict (booking_id, event_type, coalesce(finding_id, '00000000-0000-0000-0000-000000000000'::uuid))
    do update set
      due_at = excluded.due_at,
      channel = excluded.channel,
      recipient_name = excluded.recipient_name,
      recipient_email = excluded.recipient_email,
      recipient_phone = excluded.recipient_phone,
      payload = excluded.payload,
      updated_at = now()
    where client_message_events.status = 'pending';

    insert into public.client_message_events (
      client_uuid, booking_id, event_type, channel, status, due_at,
      recipient_name, recipient_email, recipient_phone, payload
    ) values (
      gen_random_uuid(), NEW.id, 'late_return', v_channel, 'pending',
      NEW.return_at + interval '30 minutes',
      v_client.name, v_client.email, v_client.phone,
      jsonb_build_object('booking_no', NEW.booking_no, 'return_at', NEW.return_at)
    )
    on conflict (booking_id, event_type, coalesce(finding_id, '00000000-0000-0000-0000-000000000000'::uuid))
    do update set
      due_at = excluded.due_at,
      channel = excluded.channel,
      recipient_name = excluded.recipient_name,
      recipient_email = excluded.recipient_email,
      recipient_phone = excluded.recipient_phone,
      payload = excluded.payload,
      updated_at = now()
    where client_message_events.status = 'pending';
  end if;

  -- 2. Handover completes -> stage becomes 'On Rent'
  if NEW.stage = 'On Rent' and (TG_OP = 'INSERT' or OLD.stage is distinct from 'On Rent') then
    update public.client_message_events
    set status = 'cancelled',
        error_message = 'Booking already handed over',
        updated_at = now()
    where booking_id = NEW.id
      and event_type = 'pickup_reminder'
      and status = 'pending';

    insert into public.client_message_events (
      client_uuid, booking_id, event_type, channel, status, due_at,
      recipient_name, recipient_email, recipient_phone, payload
    ) values (
      gen_random_uuid(), NEW.id, 'pickup_receipt', v_channel, 'pending',
      now(),
      v_client.name, v_client.email, v_client.phone,
      jsonb_build_object('booking_no', NEW.booking_no, 'pickup_at', NEW.pickup_at, 'return_at', NEW.return_at)
    )
    on conflict (booking_id, event_type, coalesce(finding_id, '00000000-0000-0000-0000-000000000000'::uuid))
    do nothing;
  end if;

  -- 3. Return completes -> stage becomes 'Returned'
  if NEW.stage = 'Returned' and (TG_OP = 'INSERT' or OLD.stage is distinct from 'Returned') then
    insert into public.client_message_events (
      client_uuid, booking_id, event_type, channel, status, due_at,
      recipient_name, recipient_email, recipient_phone, payload
    ) values (
      gen_random_uuid(), NEW.id, 'return_receipt', v_channel, 'pending',
      now(),
      v_client.name, v_client.email, v_client.phone,
      jsonb_build_object('booking_no', NEW.booking_no, 'returned_at', now())
    )
    on conflict (booking_id, event_type, coalesce(finding_id, '00000000-0000-0000-0000-000000000000'::uuid))
    do nothing;

    update public.client_message_events
    set status = 'cancelled',
        error_message = 'Booking already returned',
        updated_at = now()
    where booking_id = NEW.id
      and event_type in ('pickup_reminder', 'return_reminder', 'late_return')
      and status = 'pending';
  end if;

  -- 4. Cancelled or Closed
  if NEW.cancelled_at is not null or NEW.stage = 'Closed' then
    update public.client_message_events
    set status = 'cancelled',
        error_message = 'Booking cancelled or closed',
        updated_at = now()
    where booking_id = NEW.id
      and status = 'pending';
  end if;

  return NEW;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. RPC: process_due_client_message_events (service_role only, no mock_sent)
-- -----------------------------------------------------------------------------
create or replace function public.process_due_client_message_events(
  p_limit int default 50
)
returns table (
  event_id uuid,
  booking_id uuid,
  event_type text,
  channel text,
  status text,
  recipient_email text,
  recipient_phone text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  r record;
  v_expected_due timestamptz;
begin
  for r in
    select
      e.*,
      b.booking_no,
      b.stage as booking_stage,
      b.cancelled_at as booking_cancelled_at,
      b.return_at as booking_return_at
    from public.client_message_events e
    join public.bookings b on b.id = e.booking_id
    where e.status = 'pending'
      and e.channel = 'whatsapp_draft'
      -- Do not let unsendable email rows crowd out WhatsApp draft tasks.
      and e.due_at <= now()
    order by e.due_at asc
    limit p_limit
    for update of e skip locked
  loop
    -- Re-validate live booking state before emitting any draft task.
    if r.booking_cancelled_at is not null or r.booking_stage = 'Closed' then
      update public.client_message_events
      set status = 'cancelled',
          error_message = 'Booking cancelled or closed',
          updated_at = now()
      where id = r.id;
      continue;
    end if;

    if r.event_type in ('return_reminder', 'late_return') and r.booking_stage = 'Returned' then
      update public.client_message_events
      set status = 'cancelled',
          error_message = 'Booking already returned',
          updated_at = now()
      where id = r.id;
      continue;
    end if;

    if r.event_type = 'pickup_reminder' and r.booking_stage in ('On Rent', 'Returned') then
      update public.client_message_events
      set status = 'cancelled',
          error_message = 'Booking already handed over',
          updated_at = now()
      where id = r.id;
      continue;
    end if;

    if r.event_type = 'return_reminder' and r.booking_return_at is not null then
      v_expected_due := r.booking_return_at - interval '2 hours';
      if r.due_at is distinct from v_expected_due then
        if v_expected_due > now() then
          update public.client_message_events
          set due_at = v_expected_due,
              payload = coalesce(payload, '{}'::jsonb) || jsonb_build_object('return_at', r.booking_return_at),
              updated_at = now()
          where id = r.id;
          continue;
        end if;
      end if;

      if now() >= r.booking_return_at then
        update public.client_message_events
        set status = 'cancelled',
            error_message = 'Skipped stale return reminder after scheduled return time',
            updated_at = now()
        where id = r.id;
        continue;
      end if;
    end if;

    -- SECURITY: This SQL worker has no email provider. Never mint an email_log
    -- 'mock_sent' entry or mark email rows 'sent' here. Email rows stay pending
    -- until a separately approved, verified Resend outbox worker processes them.
    update public.client_message_events
    set status = 'draft_ready',
        updated_at = now()
    where id = r.id;

    perform public.notify_staff(
      'general',
      'WhatsApp Draft Ready: ' || r.event_type,
      'Client ' || coalesce(r.recipient_name, 'Client') || ' for booking ' || r.booking_no || ' has no email. WhatsApp draft ready to send.',
      'Client ' || coalesce(r.recipient_name, 'Client') || ' for booking ' || r.booking_no || ' has no email. WhatsApp draft ready to send.',
      '/rentals/' || r.booking_id,
      'booking',
      r.booking_no
    );

    event_id := r.id;
    booking_id := r.booking_id;
    event_type := r.event_type;
    channel := r.channel;
    status := 'draft_ready';
    recipient_email := r.recipient_email;
    recipient_phone := r.recipient_phone;
    return next;
  end loop;
end;
$$;

revoke execute on function public.process_due_client_message_events(integer) from public, anon, authenticated;
grant execute on function public.process_due_client_message_events(integer) to service_role;

-- -----------------------------------------------------------------------------
-- 3. Revoke direct execution of 0218 / 0219 SECURITY DEFINER trigger functions
-- -----------------------------------------------------------------------------
revoke all on function public.trg_client_message_events_prevent_delete_fn() from public, anon, authenticated;
revoke all on function public.trg_client_message_events_update_guard_fn() from public, anon, authenticated;
revoke all on function public.trg_booking_client_message_events_fn() from public, anon, authenticated;
revoke all on function public.trg_damage_finding_client_message_events_fn() from public, anon, authenticated;
revoke all on function public.trg_payment_reminders_prevent_delete_fn() from public, anon, authenticated;
revoke all on function public.trg_payment_reminders_update_guard_fn() from public, anon, authenticated;
revoke all on function public.trg_invoice_payment_reminder_settled_fn() from public, anon, authenticated;
revoke all on function public.trg_booking_payment_reminder_completion_fn() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. RPC: mark_client_message_event_sent (branch + role + draft_ready only)
-- -----------------------------------------------------------------------------
create or replace function public.mark_client_message_event_sent(
  p_client_uuid uuid,
  p_event_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
  v_branch uuid;
  v_event record;
begin
  if p_client_uuid is null then
    raise exception 'client_uuid is required' using errcode = '22023';
  end if;

  select u.primary_role::text, u.branch_id
  into v_role, v_branch
  from public.users u
  where u.id = auth.uid()
    and u.is_active
    and u.deactivated_at is null;

  if coalesce(v_role, '') not in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician', 'Driver', 'Accounts') then
    raise exception 'Permission denied: only active staff may mark client message events sent'
      using errcode = '42501';
  end if;

  select e.id, e.channel, e.status, e.event_type, b.branch_id
  into v_event
  from public.client_message_events e
  join public.bookings b on b.id = e.booking_id
  where e.id = p_event_id;

  if not found then
    return false;
  end if;

  if coalesce(v_role, '') not in ('Owner', 'Admin') and (v_branch is null or v_event.branch_id is distinct from v_branch) then
    raise exception 'Permission denied: event belongs to another branch'
      using errcode = '42501';
  end if;

  if v_event.event_type = 'damage_charge'
     and coalesce(v_role, '') not in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts') then
    raise exception 'Permission denied: money-blind roles cannot act on damage charge messages'
      using errcode = '42501';
  end if;

  -- Only WhatsApp draft tasks that are draft_ready can be marked sent by staff.
  -- Email events require a real provider acceptance receipt via service_role.
  update public.client_message_events
  set status = 'sent',
      sent_at = coalesce(sent_at, now()),
      updated_at = now()
  where id = p_event_id
    and channel = 'whatsapp_draft'
    and status = 'draft_ready';

  return found;
end;
$$;

revoke all on function public.mark_client_message_event_sent(uuid, uuid) from public, anon;
grant execute on function public.mark_client_message_event_sent(uuid, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. RPC: get_pending_whatsapp_draft_tasks (branch scoped + Law 6 money blind)
-- -----------------------------------------------------------------------------
create or replace function public.get_pending_whatsapp_draft_tasks()
returns table (
  id uuid,
  client_uuid uuid,
  booking_id uuid,
  booking_no text,
  event_type text,
  recipient_name text,
  recipient_phone text,
  due_at timestamptz,
  status text,
  payload jsonb
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_role text;
  v_branch uuid;
  v_is_global boolean;
  v_can_view_money boolean;
begin
  select u.primary_role::text, u.branch_id
  into v_role, v_branch
  from public.users u
  where u.id = auth.uid()
    and u.is_active
    and u.deactivated_at is null;

  if coalesce(v_role, '') not in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician', 'Driver', 'Accounts') then
    raise exception 'Permission denied: only active staff may view WhatsApp draft tasks'
      using errcode = '42501';
  end if;

  v_is_global := v_role in ('Owner', 'Admin');
  v_can_view_money := v_role in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts');

  return query
  select
    e.id,
    e.client_uuid,
    e.booking_id,
    b.booking_no,
    e.event_type,
    e.recipient_name,
    e.recipient_phone,
    e.due_at,
    e.status,
    case
      when v_can_view_money then e.payload
      else coalesce(e.payload, '{}'::jsonb) - 'approved_amount' - 'outstanding_amount'
    end as payload
  from public.client_message_events e
  join public.bookings b on b.id = e.booking_id
  where e.channel = 'whatsapp_draft'
    and e.status = 'draft_ready'
    and (v_is_global or (v_branch is not null and b.branch_id = v_branch))
    and (v_can_view_money or e.event_type <> 'damage_charge')

  union all

  select
    pr.id,
    pr.client_uuid,
    pr.booking_id,
    b.booking_no,
    'payment_reminder'::text as event_type,
    pr.recipient_name,
    pr.recipient_phone,
    pr.due_at,
    pr.status,
    jsonb_build_object('outstanding_amount', pr.outstanding_amount, 'sequence', pr.sequence) as payload
  from public.payment_reminders pr
  join public.bookings b on b.id = pr.booking_id
  where v_can_view_money
    and pr.channel = 'whatsapp_draft'
    and pr.status = 'draft_ready'
    and (v_is_global or (v_branch is not null and b.branch_id = v_branch))

  order by due_at desc;
end;
$$;

revoke all on function public.get_pending_whatsapp_draft_tasks() from public, anon;
grant execute on function public.get_pending_whatsapp_draft_tasks() to authenticated;

-- -----------------------------------------------------------------------------
-- 6. RPCs: pause / resume client payment reminders (money-visible staff only)
-- -----------------------------------------------------------------------------
create or replace function public.pause_client_payment_reminders(
  p_client_uuid uuid,
  p_client_id uuid,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff_id uuid;
  v_role text;
begin
  select u.id, u.primary_role::text
  into v_staff_id, v_role
  from public.users u
  where u.id = auth.uid()
    and u.is_active
    and u.deactivated_at is null;

  if v_staff_id is null or coalesce(v_role, '') not in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts') then
    raise exception 'Permission denied: only authorized staff may pause client payment reminders'
      using errcode = '42501';
  end if;

  if p_reason is null or trim(p_reason) = '' then
    raise exception 'A reason is required to pause payment reminders'
      using errcode = '22000';
  end if;

  update public.clients
  set reminders_paused = true,
      reminders_paused_reason = trim(p_reason),
      reminders_paused_by = v_staff_id,
      reminders_paused_at = now(),
      updated_at = now()
  where id = p_client_id;

  if not found then
    raise exception 'Client not found' using errcode = 'P0002';
  end if;

  update public.payment_reminders
  set status = 'cancelled',
      error_message = 'Reminders paused by staff: ' || trim(p_reason),
      updated_at = now()
  where client_id = p_client_id
    and status in ('pending', 'draft_ready');

  return true;
end;
$$;

revoke all on function public.pause_client_payment_reminders(uuid, uuid, text) from public, anon;
grant execute on function public.pause_client_payment_reminders(uuid, uuid, text) to authenticated;

create or replace function public.resume_client_payment_reminders(
  p_client_uuid uuid,
  p_client_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff_id uuid;
  v_role text;
  r record;
  v_client record;
  v_channel text;
  v_next_seq int;
begin
  select u.id, u.primary_role::text
  into v_staff_id, v_role
  from public.users u
  where u.id = auth.uid()
    and u.is_active
    and u.deactivated_at is null;

  if v_staff_id is null or coalesce(v_role, '') not in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts') then
    raise exception 'Permission denied: only authorized staff may resume client payment reminders'
      using errcode = '42501';
  end if;

  select id, name, email, phone
  into v_client
  from public.clients
  where id = p_client_id;

  if not found then
    raise exception 'Client not found' using errcode = 'P0002';
  end if;

  update public.clients
  set reminders_paused = false,
      reminders_paused_reason = null,
      reminders_paused_by = null,
      reminders_paused_at = null,
      updated_at = now()
  where id = p_client_id;

  if v_client.email is not null and trim(v_client.email) <> '' then
    v_channel := 'email';
  else
    v_channel := 'whatsapp_draft';
  end if;

  for r in
    select b.id as booking_id, b.booking_no, coalesce(sum(i.outstanding_amount), 0) as balance
    from public.bookings b
    join public.invoices i on i.booking_id = b.id
    where b.client_id = p_client_id
      and b.stage in ('Returned', 'Closed')
      and b.cancelled_at is null
      and i.status not in ('Void')
    group by b.id, b.booking_no
    having coalesce(sum(i.outstanding_amount), 0) > 0
  loop
    select coalesce(max(sequence), -1) + 1
    into v_next_seq
    from public.payment_reminders
    where booking_id = r.booking_id;

    insert into public.payment_reminders (
      client_uuid, booking_id, client_id, sequence, channel, status, due_at,
      recipient_name, recipient_email, recipient_phone, outstanding_amount
    ) values (
      gen_random_uuid(), r.booking_id, p_client_id, v_next_seq, v_channel, 'pending',
      now(),
      v_client.name, v_client.email, v_client.phone, r.balance
    )
    on conflict (booking_id, sequence)
    do nothing;
  end loop;

  return true;
end;
$$;

revoke all on function public.resume_client_payment_reminders(uuid, uuid) from public, anon;
grant execute on function public.resume_client_payment_reminders(uuid, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 7. RLS policies: branch scope, Law 6 isolation, active staff, portal client
-- -----------------------------------------------------------------------------
-- RULING 2026-12-21 (O-69, answered "Allow amounts"): a portal client reads its own reminder and charge
-- rows, amounts included, through the definer views at the end of this section. This supersedes R-1219.12
-- (19 Dec, "Hide amounts from clients"). Staff visibility is unchanged.
-- Why views and not base-table branches: clients and staff share the authenticated role, so a base-table
-- client branch exposes every column (error_message, email_log_id, finding_id, recipient fields) and, because
-- auth_client_id() matches any users row by email, a staff account whose email equals a client's would read
-- money. The views pin the column list and require auth_user_role() = 'Client'. Base-table client branches
-- are removed.
drop policy if exists client_message_events_select on public.client_message_events;
create policy client_message_events_select on public.client_message_events
  for select
  to authenticated
  using (
    (
      exists (
        select 1 from public.users u
        where u.id = (select public.auth_user_id())
          and u.is_active
          and u.deactivated_at is null
      )
      and case
        when (select public.auth_user_role()) in ('Owner', 'Admin') then true
        when (select public.auth_user_role()) in ('Manager', 'Coordinator', 'Accounts') then
          (select public.auth_user_branch_id()) is not null
          and exists (
            select 1 from public.bookings b
            where b.id = client_message_events.booking_id
              and b.branch_id = (select public.auth_user_branch_id())
          )
        when (select public.auth_user_role()) in ('Warehouse', 'Technician', 'Driver') then
          client_message_events.event_type <> 'damage_charge'
          and (select public.auth_user_branch_id()) is not null
          and exists (
            select 1 from public.bookings b
            where b.id = client_message_events.booking_id
              and b.branch_id = (select public.auth_user_branch_id())
          )
        else false
      end
    )
  );

drop policy if exists client_message_events_staff_insert on public.client_message_events;
create policy client_message_events_staff_insert on public.client_message_events
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.users u
      where u.id = (select public.auth_user_id())
        and u.is_active
        and u.deactivated_at is null
    )
    and (
      (select public.auth_user_role()) in ('Owner', 'Admin')
      or (
        (select public.auth_user_role()) in ('Manager', 'Coordinator', 'Accounts')
        and (select public.auth_user_branch_id()) is not null
        and exists (
          select 1 from public.bookings b
          where b.id = client_message_events.booking_id
            and b.branch_id = (select public.auth_user_branch_id())
        )
      )
    )
  );

drop policy if exists client_message_events_staff_update on public.client_message_events;
create policy client_message_events_staff_update on public.client_message_events
  for update
  to authenticated
  using (
    exists (
      select 1 from public.users u
      where u.id = (select public.auth_user_id())
        and u.is_active
        and u.deactivated_at is null
    )
    and (
      (select public.auth_user_role()) in ('Owner', 'Admin')
      or (
        (select public.auth_user_role()) in ('Manager', 'Coordinator', 'Accounts')
        and (select public.auth_user_branch_id()) is not null
        and exists (
          select 1 from public.bookings b
          where b.id = client_message_events.booking_id
            and b.branch_id = (select public.auth_user_branch_id())
        )
      )
    )
  )
  with check (
    exists (
      select 1 from public.users u
      where u.id = (select public.auth_user_id())
        and u.is_active
        and u.deactivated_at is null
    )
    and (
      (select public.auth_user_role()) in ('Owner', 'Admin')
      or (
        (select public.auth_user_role()) in ('Manager', 'Coordinator', 'Accounts')
        and (select public.auth_user_branch_id()) is not null
        and exists (
          select 1 from public.bookings b
          where b.id = client_message_events.booking_id
            and b.branch_id = (select public.auth_user_branch_id())
        )
      )
    )
  );

drop policy if exists client_message_events_staff_delete on public.client_message_events;
drop policy if exists client_message_events_delete on public.client_message_events;
create policy client_message_events_delete on public.client_message_events
  for delete
  to authenticated
  using (
    exists (
      select 1 from public.users u
      where u.id = (select public.auth_user_id())
        and u.is_active
        and u.deactivated_at is null
    )
    and (select public.auth_user_role()) in ('Owner', 'Admin')
  );

drop policy if exists payment_reminders_select on public.payment_reminders;
create policy payment_reminders_select on public.payment_reminders
  for select
  to authenticated
  using (
    (
      exists (
        select 1 from public.users u
        where u.id = (select public.auth_user_id())
          and u.is_active
          and u.deactivated_at is null
      )
      and (
        (select public.auth_user_role()) in ('Owner', 'Admin')
        or (
          (select public.auth_user_role()) in ('Manager', 'Coordinator', 'Accounts')
          and (select public.auth_user_branch_id()) is not null
          and exists (
            select 1 from public.bookings b
            where b.id = payment_reminders.booking_id
              and b.branch_id = (select public.auth_user_branch_id())
          )
        )
      )
    )
  );

-- Client own rows: definer views, row-scoped to the caller's own bookings, role-gated to Client, with an explicit
-- column list. Amounts are included (O-69, 21 Dec 2026). Staff, and any non-Client role, read zero rows here.
create or replace view public.client_message_events_client_v as
select
  e.id,
  e.client_uuid,
  e.booking_id,
  e.event_type,
  e.channel,
  e.status,
  e.due_at,
  e.sent_at,
  e.created_at,
  e.payload
from public.client_message_events e
join public.bookings b on b.id = e.booking_id
where b.client_id = (select public.auth_client_id())
  and (select public.auth_user_role()) = 'Client';

create or replace view public.payment_reminders_client_v as
select
  r.id,
  r.client_uuid,
  r.booking_id,
  r.client_id,
  r.sequence,
  r.channel,
  r.status,
  r.due_at,
  r.sent_at,
  r.created_at,
  r.outstanding_amount
from public.payment_reminders r
where r.client_id = (select public.auth_client_id())
  and (select public.auth_user_role()) = 'Client';

-- A new view takes default write grants; the view-write gate (0095, 0292) needs them revoked from every API role.
revoke all on public.client_message_events_client_v from public, anon, authenticated;
revoke all on public.payment_reminders_client_v from public, anon, authenticated;
grant select on public.client_message_events_client_v to authenticated;
grant select on public.payment_reminders_client_v to authenticated;

comment on view public.client_message_events_client_v is
  'Own client message rows with an explicit column list; amounts included (0319, O-69 21 Dec 2026).';
comment on view public.payment_reminders_client_v is
  'Own payment reminder rows with an explicit column list; amounts included (0319, O-69 21 Dec 2026).';

drop policy if exists payment_reminders_staff_insert on public.payment_reminders;
create policy payment_reminders_staff_insert on public.payment_reminders
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.users u
      where u.id = (select public.auth_user_id())
        and u.is_active
        and u.deactivated_at is null
    )
    and (
      (select public.auth_user_role()) in ('Owner', 'Admin')
      or (
        (select public.auth_user_role()) in ('Manager', 'Coordinator', 'Accounts')
        and (select public.auth_user_branch_id()) is not null
        and exists (
          select 1 from public.bookings b
          where b.id = payment_reminders.booking_id
            and b.branch_id = (select public.auth_user_branch_id())
        )
      )
    )
  );

drop policy if exists payment_reminders_staff_update on public.payment_reminders;
create policy payment_reminders_staff_update on public.payment_reminders
  for update
  to authenticated
  using (
    exists (
      select 1 from public.users u
      where u.id = (select public.auth_user_id())
        and u.is_active
        and u.deactivated_at is null
    )
    and (
      (select public.auth_user_role()) in ('Owner', 'Admin')
      or (
        (select public.auth_user_role()) in ('Manager', 'Coordinator', 'Accounts')
        and (select public.auth_user_branch_id()) is not null
        and exists (
          select 1 from public.bookings b
          where b.id = payment_reminders.booking_id
            and b.branch_id = (select public.auth_user_branch_id())
        )
      )
    )
  )
  with check (
    exists (
      select 1 from public.users u
      where u.id = (select public.auth_user_id())
        and u.is_active
        and u.deactivated_at is null
    )
    and (
      (select public.auth_user_role()) in ('Owner', 'Admin')
      or (
        (select public.auth_user_role()) in ('Manager', 'Coordinator', 'Accounts')
        and (select public.auth_user_branch_id()) is not null
        and exists (
          select 1 from public.bookings b
          where b.id = payment_reminders.booking_id
            and b.branch_id = (select public.auth_user_branch_id())
        )
      )
    )
  );

drop policy if exists payment_reminders_staff_delete on public.payment_reminders;
create policy payment_reminders_staff_delete on public.payment_reminders
  for delete
  to authenticated
  using (
    exists (
      select 1 from public.users u
      where u.id = (select public.auth_user_id())
        and u.is_active
        and u.deactivated_at is null
    )
    and (select public.auth_user_role()) in ('Owner', 'Admin')
  );

commit;

-- RULING 2026-12-20: revert block for 0319 (batch revert-b). Restores the pre-0319 bodies from 0218/0219, their grants, the 0305 service_role-only grant on process_due_client_message_events, and the 0218/0219 policies. Runs as one unit.
-- REVERT BEGIN
-- begin;
-- drop view if exists public.payment_reminders_client_v;
-- drop view if exists public.client_message_events_client_v;
-- create or replace function public.trg_booking_client_message_events_fn()
-- returns trigger
-- language plpgsql
-- security definer
-- set search_path = public, pg_temp
-- as $$
-- declare
--   v_client record;
--   v_channel text;
-- begin
--   select id, name, email, phone
--   into v_client
--   from public.clients
--   where id = NEW.client_id;
--
--   if v_client.id is not null and v_client.email is not null and trim(v_client.email) <> '' then
--     v_channel := 'email';
--   else
--     v_channel := 'whatsapp_draft';
--   end if;
--
--   -- 1. When booking is Booked or Packed and not cancelled
--   if NEW.stage in ('Booked', 'Packed') and NEW.cancelled_at is null then
--     -- Pickup reminder: 2 hours before pickup (W37)
--     if NEW.pickup_at is not null then
--       insert into public.client_message_events (
--         client_uuid, booking_id, event_type, channel, status, due_at,
--         recipient_name, recipient_email, recipient_phone, payload
--       ) values (
--         gen_random_uuid(), NEW.id, 'pickup_reminder', v_channel, 'pending',
--         NEW.pickup_at - interval '2 hours',
--         v_client.name, v_client.email, v_client.phone,
--         jsonb_build_object('booking_no', NEW.booking_no, 'pickup_at', NEW.pickup_at, 'return_at', NEW.return_at)
--       )
--       on conflict (booking_id, event_type, coalesce(finding_id, '00000000-0000-0000-0000-000000000000'::uuid))
--       do update set
--         due_at = excluded.due_at,
--         channel = excluded.channel,
--         recipient_name = excluded.recipient_name,
--         recipient_email = excluded.recipient_email,
--         recipient_phone = excluded.recipient_phone,
--         updated_at = now()
--       where client_message_events.status = 'pending';
--     end if;
--
--     -- Return reminder: 2 hours before return (W37)
--     if NEW.return_at is not null then
--       insert into public.client_message_events (
--         client_uuid, booking_id, event_type, channel, status, due_at,
--         recipient_name, recipient_email, recipient_phone, payload
--       ) values (
--         gen_random_uuid(), NEW.id, 'return_reminder', v_channel, 'pending',
--         NEW.return_at - interval '2 hours',
--         v_client.name, v_client.email, v_client.phone,
--         jsonb_build_object('booking_no', NEW.booking_no, 'return_at', NEW.return_at)
--       )
--       on conflict (booking_id, event_type, coalesce(finding_id, '00000000-0000-0000-0000-000000000000'::uuid))
--       do update set
--         due_at = excluded.due_at,
--         channel = excluded.channel,
--         recipient_name = excluded.recipient_name,
--         recipient_email = excluded.recipient_email,
--         recipient_phone = excluded.recipient_phone,
--         updated_at = now()
--       where client_message_events.status = 'pending';
--
--       -- Late return: 30 minutes after return_at (W38, free grace period ends)
--       insert into public.client_message_events (
--         client_uuid, booking_id, event_type, channel, status, due_at,
--         recipient_name, recipient_email, recipient_phone, payload
--       ) values (
--         gen_random_uuid(), NEW.id, 'late_return', v_channel, 'pending',
--         NEW.return_at + interval '30 minutes',
--         v_client.name, v_client.email, v_client.phone,
--         jsonb_build_object('booking_no', NEW.booking_no, 'return_at', NEW.return_at)
--       )
--       on conflict (booking_id, event_type, coalesce(finding_id, '00000000-0000-0000-0000-000000000000'::uuid))
--       do update set
--         due_at = excluded.due_at,
--         channel = excluded.channel,
--         recipient_name = excluded.recipient_name,
--         recipient_email = excluded.recipient_email,
--         recipient_phone = excluded.recipient_phone,
--         updated_at = now()
--       where client_message_events.status = 'pending';
--     end if;
--   end if;
--
--   -- 2. Handover completes -> stage becomes 'On Rent'
--   if NEW.stage = 'On Rent' and (TG_OP = 'INSERT' or OLD.stage is distinct from 'On Rent') then
--     insert into public.client_message_events (
--       client_uuid, booking_id, event_type, channel, status, due_at,
--       recipient_name, recipient_email, recipient_phone, payload
--     ) values (
--       gen_random_uuid(), NEW.id, 'pickup_receipt', v_channel, 'pending',
--       now(),
--       v_client.name, v_client.email, v_client.phone,
--       jsonb_build_object('booking_no', NEW.booking_no, 'pickup_at', NEW.pickup_at, 'return_at', NEW.return_at)
--     )
--     on conflict (booking_id, event_type, coalesce(finding_id, '00000000-0000-0000-0000-000000000000'::uuid))
--     do nothing;
--   end if;
--
--   -- 3. Return completes -> stage becomes 'Returned'
--   if NEW.stage = 'Returned' and (TG_OP = 'INSERT' or OLD.stage is distinct from 'Returned') then
--     insert into public.client_message_events (
--       client_uuid, booking_id, event_type, channel, status, due_at,
--       recipient_name, recipient_email, recipient_phone, payload
--     ) values (
--       gen_random_uuid(), NEW.id, 'return_receipt', v_channel, 'pending',
--       now(),
--       v_client.name, v_client.email, v_client.phone,
--       jsonb_build_object('booking_no', NEW.booking_no, 'returned_at', now())
--     )
--     on conflict (booking_id, event_type, coalesce(finding_id, '00000000-0000-0000-0000-000000000000'::uuid))
--     do nothing;
--
--     -- Cancel pending return_reminder and late_return
--     update public.client_message_events
--     set status = 'cancelled', updated_at = now()
--     where booking_id = NEW.id
--       and event_type in ('return_reminder', 'late_return')
--       and status = 'pending';
--   end if;
--
--   -- 4. Cancelled or Closed
--   if NEW.cancelled_at is not null or NEW.stage = 'Closed' then
--     update public.client_message_events
--     set status = 'cancelled', updated_at = now()
--     where booking_id = NEW.id
--       and status = 'pending';
--   end if;
--
--   return NEW;
-- end;
-- $$;
-- revoke all on function public.trg_booking_client_message_events_fn() from public, anon;
-- grant execute on function public.trg_booking_client_message_events_fn() to authenticated;
--
-- create or replace function public.process_due_client_message_events(
--   p_limit int default 50
-- )
-- returns table (
--   event_id uuid,
--   booking_id uuid,
--   event_type text,
--   channel text,
--   status text,
--   recipient_email text,
--   recipient_phone text
-- )
-- language plpgsql
-- security definer
-- set search_path = public, pg_temp
-- as $$
-- declare
--   r record;
--   v_email_log_id uuid;
-- begin
--   for r in
--     select e.*, b.booking_no
--     from public.client_message_events e
--     join public.bookings b on b.id = e.booking_id
--     where e.status = 'pending'
--       and e.due_at <= now()
--     order by e.due_at asc
--     limit p_limit
--     for update skip locked
--   loop
--     if r.channel = 'whatsapp_draft' then
--       update public.client_message_events
--       set status = 'draft_ready',
--           sent_at = now(),
--           updated_at = now()
--       where id = r.id;
--
--       perform public.notify_staff(
--         'general',
--         'WhatsApp Draft Ready: ' || r.event_type,
--         'Client ' || coalesce(r.recipient_name, 'Client') || ' for booking ' || r.booking_no || ' has no email. WhatsApp draft ready to send.',
--         'Client ' || coalesce(r.recipient_name, 'Client') || ' for booking ' || r.booking_no || ' has no email. WhatsApp draft ready to send.',
--         '/rentals/' || r.booking_id,
--         'booking',
--         r.booking_no
--       );
--
--       event_id := r.id;
--       booking_id := r.booking_id;
--       event_type := r.event_type;
--       channel := r.channel;
--       status := 'draft_ready';
--       recipient_email := r.recipient_email;
--       recipient_phone := r.recipient_phone;
--       return next;
--
--     elsif r.channel = 'email' then
--       -- Record send into email_log (strictly NO email body stored per S13 / W21)
--       insert into public.email_log (
--         template_id,
--         recipient_email,
--         entity_type,
--         entity_id,
--         language,
--         status,
--         metadata,
--         sent_at
--       ) values (
--         r.event_type,
--         r.recipient_email,
--         'booking',
--         r.booking_id::text,
--         'en',
--         'mock_sent',
--         jsonb_build_object('source', 'automatic_client_emails', 'booking_no', r.booking_no, 'event_id', r.id),
--         now()
--       )
--       returning id into v_email_log_id;
--
--       update public.client_message_events
--       set status = 'sent',
--           sent_at = now(),
--           email_log_id = v_email_log_id,
--           updated_at = now()
--       where id = r.id;
--
--       event_id := r.id;
--       booking_id := r.booking_id;
--       event_type := r.event_type;
--       channel := r.channel;
--       status := 'sent';
--       recipient_email := r.recipient_email;
--       recipient_phone := r.recipient_phone;
--       return next;
--     end if;
--   end loop;
-- end;
-- $$;
-- revoke execute on function public.process_due_client_message_events(integer) from public, anon, authenticated;
-- grant execute on function public.process_due_client_message_events(integer) to service_role;
--
-- revoke all on function public.trg_client_message_events_prevent_delete_fn() from public, anon;
-- grant execute on function public.trg_client_message_events_prevent_delete_fn() to authenticated;
-- revoke all on function public.trg_client_message_events_update_guard_fn() from public, anon;
-- grant execute on function public.trg_client_message_events_update_guard_fn() to authenticated;
-- revoke all on function public.trg_damage_finding_client_message_events_fn() from public, anon;
-- grant execute on function public.trg_damage_finding_client_message_events_fn() to authenticated;
-- revoke all on function public.trg_payment_reminders_prevent_delete_fn() from public, anon;
-- grant execute on function public.trg_payment_reminders_prevent_delete_fn() to authenticated;
-- revoke all on function public.trg_payment_reminders_update_guard_fn() from public, anon;
-- grant execute on function public.trg_payment_reminders_update_guard_fn() to authenticated;
-- revoke all on function public.trg_invoice_payment_reminder_settled_fn() from public, anon;
-- grant execute on function public.trg_invoice_payment_reminder_settled_fn() to authenticated;
-- revoke all on function public.trg_booking_payment_reminder_completion_fn() from public, anon;
-- grant execute on function public.trg_booking_payment_reminder_completion_fn() to authenticated;
--
-- create or replace function public.mark_client_message_event_sent(
--   p_client_uuid uuid,
--   p_event_id uuid
-- )
-- returns boolean
-- language plpgsql
-- security definer
-- set search_path = public, pg_temp
-- as $$
-- declare
--   v_updated boolean := false;
-- begin
--   if not public.auth_is_staff() then
--     raise exception 'Permission denied: only staff may mark client message events sent'
--       using errcode = '42501';
--   end if;
--
--   update public.client_message_events
--   set status = 'sent',
--       sent_at = coalesce(sent_at, now()),
--       updated_at = now()
--   where id = p_event_id
--     and status in ('draft_ready', 'pending');
--
--   if found then
--     v_updated := true;
--   end if;
--
--   return v_updated;
-- end;
-- $$;
-- revoke all on function public.mark_client_message_event_sent(uuid, uuid) from public, anon;
-- grant execute on function public.mark_client_message_event_sent(uuid, uuid) to authenticated;
--
-- create or replace function public.get_pending_whatsapp_draft_tasks()
-- returns table (
--   id uuid,
--   client_uuid uuid,
--   booking_id uuid,
--   booking_no text,
--   event_type text,
--   recipient_name text,
--   recipient_phone text,
--   due_at timestamptz,
--   status text,
--   payload jsonb
-- )
-- language plpgsql
-- security definer
-- set search_path = public, pg_temp
-- as $$
-- #variable_conflict use_column
-- begin
--   if not public.auth_is_staff() then
--     raise exception 'Permission denied: only staff may view WhatsApp draft tasks'
--       using errcode = '42501';
--   end if;
--
--   return query
--   select
--     e.id,
--     e.client_uuid,
--     e.booking_id,
--     b.booking_no,
--     e.event_type,
--     e.recipient_name,
--     e.recipient_phone,
--     e.due_at,
--     e.status,
--     e.payload
--   from public.client_message_events e
--   join public.bookings b on b.id = e.booking_id
--   where e.channel = 'whatsapp_draft'
--     and e.status = 'draft_ready'
--
--   union all
--
--   select
--     pr.id,
--     pr.client_uuid,
--     pr.booking_id,
--     b.booking_no,
--     'payment_reminder'::text as event_type,
--     pr.recipient_name,
--     pr.recipient_phone,
--     pr.due_at,
--     pr.status,
--     jsonb_build_object('outstanding_amount', pr.outstanding_amount, 'sequence', pr.sequence) as payload
--   from public.payment_reminders pr
--   join public.bookings b on b.id = pr.booking_id
--   where pr.channel = 'whatsapp_draft'
--     and pr.status = 'draft_ready'
--
--   order by due_at desc;
-- end;
-- $$;
-- revoke all on function public.get_pending_whatsapp_draft_tasks() from public, anon;
-- grant execute on function public.get_pending_whatsapp_draft_tasks() to authenticated;
--
-- create or replace function public.pause_client_payment_reminders(
--   p_client_uuid uuid,
--   p_client_id uuid,
--   p_reason text
-- )
-- returns boolean
-- language plpgsql
-- security definer
-- set search_path = public, pg_temp
-- as $$
-- declare
--   v_staff_id uuid;
-- begin
--   if not public.auth_is_staff() then
--     raise exception 'Permission denied: only staff may pause client payment reminders'
--       using errcode = '42501';
--   end if;
--
--   if p_reason is null or trim(p_reason) = '' then
--     raise exception 'A reason is required to pause payment reminders'
--       using errcode = '22000';
--   end if;
--
--   v_staff_id := public.auth_user_id();
--
--   update public.clients
--   set reminders_paused = true,
--       reminders_paused_reason = trim(p_reason),
--       reminders_paused_by = v_staff_id,
--       reminders_paused_at = now(),
--       updated_at = now()
--   where id = p_client_id;
--
--   if not found then
--     raise exception 'Client not found' using errcode = 'P0002';
--   end if;
--
--   -- Cancel all pending or draft_ready payment reminders for this client
--   update public.payment_reminders
--   set status = 'cancelled',
--       error_message = 'Reminders paused by staff: ' || trim(p_reason),
--       updated_at = now()
--   where client_id = p_client_id
--     and status in ('pending', 'draft_ready');
--
--   return true;
-- end;
-- $$;
-- revoke all on function public.pause_client_payment_reminders(uuid, uuid, text) from public, anon;
-- grant execute on function public.pause_client_payment_reminders(uuid, uuid, text) to authenticated;
--
-- create or replace function public.resume_client_payment_reminders(
--   p_client_uuid uuid,
--   p_client_id uuid
-- )
-- returns boolean
-- language plpgsql
-- security definer
-- set search_path = public, pg_temp
-- as $$
-- declare
--   r record;
--   v_client record;
--   v_channel text;
--   v_next_seq int;
-- begin
--   if not public.auth_is_staff() then
--     raise exception 'Permission denied: only staff may resume client payment reminders'
--       using errcode = '42501';
--   end if;
--
--   select id, name, email, phone
--   into v_client
--   from public.clients
--   where id = p_client_id;
--
--   if not found then
--     raise exception 'Client not found' using errcode = 'P0002';
--   end if;
--
--   update public.clients
--   set reminders_paused = false,
--       reminders_paused_reason = null,
--       reminders_paused_by = null,
--       reminders_paused_at = null,
--       updated_at = now()
--   where id = p_client_id;
--
--   if v_client.email is not null and trim(v_client.email) <> '' then
--     v_channel := 'email';
--   else
--     v_channel := 'whatsapp_draft';
--   end if;
--
--   -- Re-schedule next reminder for any completed booking with positive balance
--   for r in
--     select b.id as booking_id, b.booking_no, coalesce(sum(i.outstanding_amount), 0) as balance
--     from public.bookings b
--     join public.invoices i on i.booking_id = b.id
--     where b.client_id = p_client_id
--       and b.stage in ('Returned', 'Closed')
--       and b.cancelled_at is null
--       and i.status not in ('Void')
--     group by b.id, b.booking_no
--     having coalesce(sum(i.outstanding_amount), 0) > 0
--   loop
--     select coalesce(max(sequence), -1) + 1
--     into v_next_seq
--     from public.payment_reminders
--     where booking_id = r.booking_id;
--
--     insert into public.payment_reminders (
--       client_uuid, booking_id, client_id, sequence, channel, status, due_at,
--       recipient_name, recipient_email, recipient_phone, outstanding_amount
--     ) values (
--       gen_random_uuid(), r.booking_id, p_client_id, v_next_seq, v_channel, 'pending',
--       now(),
--       v_client.name, v_client.email, v_client.phone, r.balance
--     )
--     on conflict (booking_id, sequence)
--     do nothing;
--   end loop;
--
--   return true;
-- end;
-- $$;
-- revoke all on function public.resume_client_payment_reminders(uuid, uuid) from public, anon;
-- grant execute on function public.resume_client_payment_reminders(uuid, uuid) to authenticated;
--
-- drop policy if exists client_message_events_select on public.client_message_events;
-- create policy client_message_events_select on public.client_message_events
--   for select
--   to authenticated
--   using (
--     public.auth_is_staff()
--     or exists (
--       select 1 from public.bookings b
--       join public.clients c on c.id = b.client_id
--       join public.users u on u.email = c.email
--       where b.id = client_message_events.booking_id
--         and u.id = public.auth_user_id()
--     )
--   );
--
-- drop policy if exists client_message_events_staff_insert on public.client_message_events;
-- create policy client_message_events_staff_insert on public.client_message_events
--   for insert
--   to authenticated
--   with check (public.auth_is_staff());
--
-- drop policy if exists client_message_events_staff_update on public.client_message_events;
-- create policy client_message_events_staff_update on public.client_message_events
--   for update
--   to authenticated
--   using (public.auth_is_staff())
--   with check (public.auth_is_staff());
--
-- drop policy if exists client_message_events_delete on public.client_message_events;
-- create policy client_message_events_delete on public.client_message_events
--   for delete
--   to authenticated
--   using (public.auth_is_staff());
--
-- drop policy if exists payment_reminders_select on public.payment_reminders;
-- create policy payment_reminders_select on public.payment_reminders
--   for select
--   to authenticated
--   using (
--     public.auth_is_staff()
--     or exists (
--       select 1 from public.clients c
--       join public.users u on u.email = c.email
--       where c.id = payment_reminders.client_id
--         and u.id = public.auth_user_id()
--     )
--   );
--
-- drop policy if exists payment_reminders_staff_insert on public.payment_reminders;
-- create policy payment_reminders_staff_insert on public.payment_reminders
--   for insert
--   to authenticated
--   with check (public.auth_is_staff());
--
-- drop policy if exists payment_reminders_staff_update on public.payment_reminders;
-- create policy payment_reminders_staff_update on public.payment_reminders
--   for update
--   to authenticated
--   using (public.auth_is_staff())
--   with check (public.auth_is_staff());
--
-- drop policy if exists payment_reminders_staff_delete on public.payment_reminders;
-- create policy payment_reminders_staff_delete on public.payment_reminders
--   for delete
--   to authenticated
--   using (public.auth_is_staff());
--
-- commit;
-- REVERT END
