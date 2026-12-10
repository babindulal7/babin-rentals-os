-- ROLLBACK for the 10 Dec 2026 production apply (0270, 0271, 0274, 0275, 0276) on
-- sxguwvgoserhdolewibb. Captured read-only from production immediately BEFORE the apply.
--
-- Use only if the apply must be undone. Reverting section A re-opens the payment hole,
-- so revert section A only on Babin's explicit word.
--
-- Bodies that were byte-identical to the repo before the apply (line endings aside) are not
-- copied here; git holds them. To restore them, re-run their definitions from the repo:
--   * 0275's eight functions (create_calendar_feed_token, revoke_calendar_feed_token,
--     create_rider_link, revoke_rider_link, set_delivery_route_position, set_client_map_pin,
--     delivery_create_job, delivery_assign_driver): identical to the chain without 0275.
--   * sync_external_holds: identical in logic to 0261 (production differed in comments only).
--   * 16 of 0276's 17 policies: identical to the chain without 0276.

-- ── A. Function privileges exactly as they were (proacl) ─────────────────────────────
-- allocate_payment_intent(uuid,text,jsonb)            {postgres, authenticated, service_role}
-- build_email_payload(text,uuid,text)                 {postgres, authenticated, service_role}
-- create_booking_payment_link(text,uuid)              {postgres, authenticated, service_role}
-- create_payment_intent(text,uuid,uuid,text)          {postgres, authenticated, service_role}
-- process_client_unsubscribe(text)                    {postgres, authenticated, service_role}
-- process_due_payment_reminders(integer)              {postgres, authenticated, service_role}
-- record_email_send(text,text,uuid,text,text,text,text,text,jsonb) {postgres, authenticated, service_role}
-- sync_external_holds(jsonb)                          {PUBLIC, postgres, authenticated, service_role}
-- get_product_availability_with_holds(uuid,timestamptz,timestamptz) {PUBLIC, postgres, authenticated, service_role, anon}
-- get_unreconciled_online_payments(integer)           {PUBLIC, postgres, authenticated, service_role}
-- record_online_payment_refund(uuid,text,text,text,text) {PUBLIC, postgres, authenticated, service_role}
-- record_online_payment_refund(uuid,text,text,text)   {postgres, authenticated, service_role}
-- resolve_approval_target_role(text,uuid)             {PUBLIC, postgres, authenticated, service_role}
--
-- To restore (DANGEROUS: re-opens the holes):
-- grant execute on function public.allocate_payment_intent(uuid,text,jsonb) to authenticated;
-- grant execute on function public.build_email_payload(text,uuid,text) to authenticated;
-- grant execute on function public.create_booking_payment_link(text,uuid) to authenticated;
-- grant execute on function public.create_payment_intent(text,uuid,uuid,text) to authenticated;
-- grant execute on function public.process_client_unsubscribe(text) to authenticated;
-- grant execute on function public.process_due_payment_reminders(integer) to authenticated;
-- grant execute on function public.record_email_send(text,text,uuid,text,text,text,text,text,jsonb) to authenticated;
-- grant execute on function public.sync_external_holds(jsonb) to public;
-- grant execute on function public.get_product_availability_with_holds(uuid,timestamptz,timestamptz) to public, anon;
-- grant execute on function public.get_unreconciled_online_payments(integer) to public;
-- grant execute on function public.record_online_payment_refund(uuid,text,text,text,text) to public;
-- grant execute on function public.resolve_approval_target_role(text,uuid) to public;

-- ── B. process_due_payment_reminders: production body before 0270 ───────────────────
-- (0270 replaces it with a version that keeps email reminders pending instead of
-- writing 'mock_sent' rows.) Production body, verbatim except CRLF normalised:
create or replace function public.process_due_payment_reminders(p_limit int default 50)
returns table (reminder_id uuid, booking_id uuid, client_id uuid, sequence int, channel text,
               status text, recipient_email text, recipient_phone text)
language plpgsql security definer set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  r record;
  v_email_log_id uuid;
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
      and pr.due_at <= now()
    order by pr.due_at asc
    limit p_limit
    for update skip locked
  loop
    select coalesce(c.reminders_paused, false) into v_paused from public.clients c where c.id = r.client_id;
    if v_paused then
      update public.payment_reminders set status = 'cancelled',
        error_message = 'Reminders paused by staff for client', updated_at = now() where id = r.id;
      continue;
    end if;
    select coalesce(sum(inv.outstanding_amount), 0) into v_outstanding
      from public.invoices inv where inv.booking_id = r.booking_id and inv.status not in ('Void');
    if v_outstanding <= 0 then
      update public.payment_reminders set status = 'cancelled',
        error_message = 'Balance fully settled', updated_at = now() where id = r.id;
      continue;
    end if;
    if r.channel = 'whatsapp_draft' then
      update public.payment_reminders set status = 'draft_ready', sent_at = now(),
        outstanding_amount = v_outstanding, updated_at = now() where id = r.id;
      perform public.notify_staff('general', 'WhatsApp Draft Ready: payment_reminder',
        'Client ' || coalesce(r.recipient_name, 'Client') || ' for booking ' || r.booking_no || ' has no email. WhatsApp draft ready to send.',
        'Client ' || coalesce(r.recipient_name, 'Client') || ' for booking ' || r.booking_no || ' has no email. WhatsApp draft ready to send.',
        '/rentals/' || r.booking_id, 'booking', r.booking_no);
      reminder_id := r.id; booking_id := r.booking_id; client_id := r.client_id; sequence := r.sequence;
      channel := r.channel; status := 'draft_ready'; recipient_email := r.recipient_email; recipient_phone := r.recipient_phone;
      return next;
    elsif r.channel = 'email' then
      insert into public.email_log (template_id, recipient_email, entity_type, entity_id, language, status, metadata, sent_at)
      values ('payment_reminder', r.recipient_email, 'booking', r.booking_id::text, 'en', 'mock_sent',
        jsonb_build_object('source', 'automatic_payment_reminders', 'booking_no', r.booking_no,
          'reminder_id', r.id, 'sequence', r.sequence, 'outstanding_amount', v_outstanding), now())
      returning id into v_email_log_id;
      update public.payment_reminders set status = 'sent', sent_at = now(), email_log_id = v_email_log_id,
        outstanding_amount = v_outstanding, updated_at = now() where id = r.id;
      reminder_id := r.id; booking_id := r.booking_id; client_id := r.client_id; sequence := r.sequence;
      channel := r.channel; status := 'sent'; recipient_email := r.recipient_email; recipient_phone := r.recipient_phone;
      return next;
    end if;
    if v_outstanding > 0 and not v_paused then
      v_next_seq := r.sequence + 1;
      v_next_interval := interval '5 days';
      insert into public.payment_reminders (client_uuid, booking_id, client_id, sequence, channel, status, due_at,
        recipient_name, recipient_email, recipient_phone, outstanding_amount)
      values (gen_random_uuid(), r.booking_id, r.client_id, v_next_seq, r.channel, 'pending',
        r.due_at + v_next_interval, r.recipient_name, r.recipient_email, r.recipient_phone, v_outstanding)
      on conflict (booking_id, sequence) do nothing;
    end if;
  end loop;
end;
$$;

-- ── C. external_holds_staff_write: production text before 0276 (differs from repo) ──
alter policy external_holds_staff_write on public.external_holds
  using ((( select (u.primary_role)::text as primary_role from users u
            where ((u.id = auth.uid()) and u.is_active)) = any (array['Owner'::text, 'Admin'::text, 'Manager'::text, 'Coordinator'::text])))
  with check ((( select (u.primary_role)::text as primary_role from users u
            where ((u.id = auth.uid()) and u.is_active)) = any (array['Owner'::text, 'Admin'::text, 'Manager'::text, 'Coordinator'::text])));
