-- =============================================================================
-- 0319_revert.sql — revert for 0319_client_message_events_hardening.sql
-- RULING 2026-12-19 (R-1219.16, O-61, batch 3). Claude writes the reverts; Babin reviews. Nothing applies without one.
-- Location: supabase/rollbacks/, as for 0298, 0300, 0301 and 0322. R-1219.16 names the migration files for these sections; Babin to confirm the location.
--
-- Restores the catalogue as 0318 left it for the client message and payment reminder objects 0319 changed:
-- the six functions (bodies from 0218 and 0219), the policies (from 0218 and 0219), the grant to authenticated
-- on the eight trigger functions 0319 revoked it from, and it drops the two client read views 0319 added
-- (payment_reminders_client_v, client_message_events_client_v; RULING 2026-12-21, O-69).
-- Deletes no rows (Law 3). The process_due_client_message_events grants, and the grants on the other
-- functions 0319 re-states, were already the same before 0319, so they need no line here.
-- =============================================================================
begin;

-- 0. The two client read views 0319 added (section 7). Nothing else depends on them.
drop view if exists public.payment_reminders_client_v;
drop view if exists public.client_message_events_client_v;

-- 1. Policies back to their 0218 and 0219 definitions. client_message_events_staff_delete did not exist before 0319.
drop policy if exists client_message_events_select on public.client_message_events;
create policy client_message_events_select on public.client_message_events
  for select
  to authenticated
  using (
    public.auth_is_staff()
    or exists (
      select 1 from public.bookings b
      join public.clients c on c.id = b.client_id
      join public.users u on u.email = c.email
      where b.id = client_message_events.booking_id
        and u.id = public.auth_user_id()
    )
  );

drop policy if exists client_message_events_staff_insert on public.client_message_events;
create policy client_message_events_staff_insert on public.client_message_events
  for insert
  to authenticated
  with check (public.auth_is_staff());

drop policy if exists client_message_events_staff_update on public.client_message_events;
create policy client_message_events_staff_update on public.client_message_events
  for update
  to authenticated
  using (public.auth_is_staff())
  with check (public.auth_is_staff());

drop policy if exists client_message_events_delete on public.client_message_events;
create policy client_message_events_delete on public.client_message_events
  for delete
  to authenticated
  using (public.auth_is_staff());

drop policy if exists payment_reminders_select on public.payment_reminders;
create policy payment_reminders_select on public.payment_reminders
  for select
  to authenticated
  using (
    public.auth_is_staff()
    or exists (
      select 1 from public.clients c
      join public.users u on u.email = c.email
      where c.id = payment_reminders.client_id
        and u.id = public.auth_user_id()
    )
  );

drop policy if exists payment_reminders_staff_insert on public.payment_reminders;
create policy payment_reminders_staff_insert on public.payment_reminders
  for insert
  to authenticated
  with check (public.auth_is_staff());

drop policy if exists payment_reminders_staff_update on public.payment_reminders;
create policy payment_reminders_staff_update on public.payment_reminders
  for update
  to authenticated
  using (public.auth_is_staff())
  with check (public.auth_is_staff());

drop policy if exists payment_reminders_staff_delete on public.payment_reminders;
create policy payment_reminders_staff_delete on public.payment_reminders
  for delete
  to authenticated
  using (public.auth_is_staff());

-- 2. Functions back to their pre-0319 bodies.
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

  -- 1. When booking is Booked or Packed and not cancelled
  if NEW.stage in ('Booked', 'Packed') and NEW.cancelled_at is null then
    -- Pickup reminder: 2 hours before pickup (W37)
    if NEW.pickup_at is not null then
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
        updated_at = now()
      where client_message_events.status = 'pending';
    end if;

    -- Return reminder: 2 hours before return (W37)
    if NEW.return_at is not null then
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
        updated_at = now()
      where client_message_events.status = 'pending';

      -- Late return: 30 minutes after return_at (W38, free grace period ends)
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
        updated_at = now()
      where client_message_events.status = 'pending';
    end if;
  end if;

  -- 2. Handover completes -> stage becomes 'On Rent'
  if NEW.stage = 'On Rent' and (TG_OP = 'INSERT' or OLD.stage is distinct from 'On Rent') then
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

    -- Cancel pending return_reminder and late_return
    update public.client_message_events
    set status = 'cancelled', updated_at = now()
    where booking_id = NEW.id
      and event_type in ('return_reminder', 'late_return')
      and status = 'pending';
  end if;

  -- 4. Cancelled or Closed
  if NEW.cancelled_at is not null or NEW.stage = 'Closed' then
    update public.client_message_events
    set status = 'cancelled', updated_at = now()
    where booking_id = NEW.id
      and status = 'pending';
  end if;

  return NEW;
end;
$$;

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
declare
  r record;
  v_email_log_id uuid;
begin
  for r in
    select e.*, b.booking_no
    from public.client_message_events e
    join public.bookings b on b.id = e.booking_id
    where e.status = 'pending'
      and e.due_at <= now()
    order by e.due_at asc
    limit p_limit
    for update skip locked
  loop
    if r.channel = 'whatsapp_draft' then
      update public.client_message_events
      set status = 'draft_ready',
          sent_at = now(),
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

    elsif r.channel = 'email' then
      -- Record send into email_log (strictly NO email body stored per S13 / W21)
      insert into public.email_log (
        template_id,
        recipient_email,
        entity_type,
        entity_id,
        language,
        status,
        metadata,
        sent_at
      ) values (
        r.event_type,
        r.recipient_email,
        'booking',
        r.booking_id::text,
        'en',
        'mock_sent',
        jsonb_build_object('source', 'automatic_client_emails', 'booking_no', r.booking_no, 'event_id', r.id),
        now()
      )
      returning id into v_email_log_id;

      update public.client_message_events
      set status = 'sent',
          sent_at = now(),
          email_log_id = v_email_log_id,
          updated_at = now()
      where id = r.id;

      event_id := r.id;
      booking_id := r.booking_id;
      event_type := r.event_type;
      channel := r.channel;
      status := 'sent';
      recipient_email := r.recipient_email;
      recipient_phone := r.recipient_phone;
      return next;
    end if;
  end loop;
end;
$$;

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
  v_updated boolean := false;
begin
  if not public.auth_is_staff() then
    raise exception 'Permission denied: only staff may mark client message events sent'
      using errcode = '42501';
  end if;

  update public.client_message_events
  set status = 'sent',
      sent_at = coalesce(sent_at, now()),
      updated_at = now()
  where id = p_event_id
    and status in ('draft_ready', 'pending');

  if found then
    v_updated := true;
  end if;

  return v_updated;
end;
$$;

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
begin
  if not public.auth_is_staff() then
    raise exception 'Permission denied: only staff may view WhatsApp draft tasks'
      using errcode = '42501';
  end if;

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
    e.payload
  from public.client_message_events e
  join public.bookings b on b.id = e.booking_id
  where e.channel = 'whatsapp_draft'
    and e.status = 'draft_ready'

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
  where pr.channel = 'whatsapp_draft'
    and pr.status = 'draft_ready'

  order by due_at desc;
end;
$$;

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
begin
  if not public.auth_is_staff() then
    raise exception 'Permission denied: only staff may pause client payment reminders'
      using errcode = '42501';
  end if;

  if p_reason is null or trim(p_reason) = '' then
    raise exception 'A reason is required to pause payment reminders'
      using errcode = '22000';
  end if;

  v_staff_id := public.auth_user_id();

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

  -- Cancel all pending or draft_ready payment reminders for this client
  update public.payment_reminders
  set status = 'cancelled',
      error_message = 'Reminders paused by staff: ' || trim(p_reason),
      updated_at = now()
  where client_id = p_client_id
    and status in ('pending', 'draft_ready');

  return true;
end;
$$;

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
  r record;
  v_client record;
  v_channel text;
  v_next_seq int;
begin
  if not public.auth_is_staff() then
    raise exception 'Permission denied: only staff may resume client payment reminders'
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

  -- Re-schedule next reminder for any completed booking with positive balance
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

-- 3. The trigger functions 0319 revoked from authenticated: restore the execute grant 0218 and 0219 gave.
revoke execute on function public.trg_client_message_events_prevent_delete_fn() from service_role;
grant execute on function public.trg_client_message_events_prevent_delete_fn() to authenticated;
grant execute on function public.trg_client_message_events_prevent_delete_fn() to service_role;
revoke execute on function public.trg_client_message_events_update_guard_fn() from service_role;
grant execute on function public.trg_client_message_events_update_guard_fn() to authenticated;
grant execute on function public.trg_client_message_events_update_guard_fn() to service_role;
revoke execute on function public.trg_booking_client_message_events_fn() from service_role;
grant execute on function public.trg_booking_client_message_events_fn() to authenticated;
grant execute on function public.trg_booking_client_message_events_fn() to service_role;
revoke execute on function public.trg_damage_finding_client_message_events_fn() from service_role;
grant execute on function public.trg_damage_finding_client_message_events_fn() to authenticated;
grant execute on function public.trg_damage_finding_client_message_events_fn() to service_role;
revoke execute on function public.trg_payment_reminders_prevent_delete_fn() from service_role;
grant execute on function public.trg_payment_reminders_prevent_delete_fn() to authenticated;
grant execute on function public.trg_payment_reminders_prevent_delete_fn() to service_role;
revoke execute on function public.trg_payment_reminders_update_guard_fn() from service_role;
grant execute on function public.trg_payment_reminders_update_guard_fn() to authenticated;
grant execute on function public.trg_payment_reminders_update_guard_fn() to service_role;
revoke execute on function public.trg_invoice_payment_reminder_settled_fn() from service_role;
grant execute on function public.trg_invoice_payment_reminder_settled_fn() to authenticated;
grant execute on function public.trg_invoice_payment_reminder_settled_fn() to service_role;
revoke execute on function public.trg_booking_payment_reminder_completion_fn() from service_role;
grant execute on function public.trg_booking_payment_reminder_completion_fn() to authenticated;
grant execute on function public.trg_booking_payment_reminder_completion_fn() to service_role;

commit;
