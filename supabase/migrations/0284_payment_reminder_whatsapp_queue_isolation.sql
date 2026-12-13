-- Follow-up to immutable 0270: isolate the WhatsApp-only legacy queue before LIMIT.
-- Candidate only. No provider calls, credential changes, or hosted application.
-- Email rows stay pending for a separately approved provider; existing pause and
-- invoice-settlement paths cancel them independently of this processor.
begin;

create or replace function public.process_due_payment_reminders(
  p_limit int default 50
)
returns table (
  reminder_id uuid,
  booking_id uuid,
  client_id uuid,
  sequence int,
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
  v_outstanding numeric(14,2);
  v_paused boolean;
  v_next_seq int;
  v_next_interval interval;
begin
  for r in
    select pr.*, b.booking_no
    from public.payment_reminders pr
    join public.bookings b on b.id = pr.booking_id
    where pr.status = 'pending'
      and pr.channel = 'whatsapp_draft'
      -- Do not let unsendable email reminders crowd out WhatsApp draft tasks.
      and pr.due_at <= now()
    order by pr.due_at asc
    limit p_limit
    for update skip locked
  loop
    -- 1. Check if client is paused
    select coalesce(c.reminders_paused, false)
    into v_paused
    from public.clients c
    where c.id = r.client_id;

    if v_paused then
      update public.payment_reminders
      set status = 'cancelled',
          error_message = 'Reminders paused by staff for client',
          updated_at = now()
      where id = r.id;
      continue;
    end if;

    -- 2. Check if balance is settled
    select coalesce(sum(inv.outstanding_amount), 0)
    into v_outstanding
    from public.invoices inv
    where inv.booking_id = r.booking_id
      and inv.status not in ('Void');

    if v_outstanding <= 0 then
      update public.payment_reminders
      set status = 'cancelled',
          error_message = 'Balance fully settled',
          updated_at = now()
      where id = r.id;
      continue;
    end if;

    -- 3. Dispatch
    if r.channel = 'whatsapp_draft' then
      update public.payment_reminders
      set status = 'draft_ready',
          sent_at = now(),
          outstanding_amount = v_outstanding,
          updated_at = now()
      where id = r.id;

      perform public.notify_staff(
        'general',
        'WhatsApp Draft Ready: payment_reminder',
        'Client ' || coalesce(r.recipient_name, 'Client') || ' for booking ' || r.booking_no || ' has no email. WhatsApp draft ready to send.',
        'Client ' || coalesce(r.recipient_name, 'Client') || ' for booking ' || r.booking_no || ' has no email. WhatsApp draft ready to send.',
        '/rentals/' || r.booking_id,
        'booking',
        r.booking_no
      );

      reminder_id := r.id;
      booking_id := r.booking_id;
      client_id := r.client_id;
      sequence := r.sequence;
      channel := r.channel;
      status := 'draft_ready';
      recipient_email := r.recipient_email;
      recipient_phone := r.recipient_phone;
      return next;

    elsif r.channel = 'email' then
      -- SECURITY: This SQL worker has no email provider. Leave the reminder
      -- pending until a separate, verified Resend outbox worker is approved.
      -- Never mint an email_log 'mock_sent' entry or mark it 'sent' here.
      -- Paused or settled reminders have already been cancelled above.
      continue;
    end if;

    -- 4. Schedule next reminder (W18: completion, day 5, day 10, then every 5 days)
    if v_outstanding > 0 and not v_paused then
      v_next_seq := r.sequence + 1;
      v_next_interval := interval '5 days';

      insert into public.payment_reminders (
        client_uuid, booking_id, client_id, sequence, channel, status, due_at,
        recipient_name, recipient_email, recipient_phone, outstanding_amount
      ) values (
        gen_random_uuid(), r.booking_id, r.client_id, v_next_seq, r.channel, 'pending',
        r.due_at + v_next_interval,
        r.recipient_name, r.recipient_email, r.recipient_phone, v_outstanding
      )
      on conflict (booking_id, sequence)
      do nothing;
    end if;
  end loop;
end;
$$;

revoke execute on function public.process_due_payment_reminders(integer) from public, anon, authenticated;
grant execute on function public.process_due_payment_reminders(integer) to service_role;

commit;
