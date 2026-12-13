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

-- ===== Section D: before O-34 revoke (10 Dec 2026, Babin approved "revoke now") =====
-- validate_mfa_provider_proof(text,text) proacl before: {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
-- Revert: grant execute on function public.validate_mfa_provider_proof(text, text) to authenticated;

-- ===== Section E: before the four low-risk pending migrations (10 Dec 2026, Babin approved "yes, after backup") =====
-- Apply order: 0273, then 20261124223021, 20261124223053, 20261124223115 (0273 is a prerequisite per its header).

-- E1. 0273: before = no trigger trg_sign_in_events_immutable. Production keeps trg_prevent_direct_sign_in_events_write (insert block) untouched.
-- Revert: drop trigger if exists trg_sign_in_events_immutable on public.sign_in_events;  (drop function is optional)

-- E2. 20261124223021: before = proconfig NULL (no pinned search_path) on the four functions; constraint booking_lines_subrental_return_by_required convalidated = false.
-- Revert: alter function public.generate_catalogue_slug() reset search_path;  (same for saved_view_query_touches_money(text), set_invoice_vat_treatment(), settings_is_money_key(text))
--         alter table public.booking_lines drop constraint if exists booking_lines_subrental_return_by_required;  -- NO: validating is safe (0 violating rows); re-create NOT VALID only if ever needed

-- E3. 20261124223053: before = idx_invoices_booking_id and idx_payments_booking_id present (duplicates of idx_invoices_booking / idx_payments_booking); the ten idx_be_* absent.
-- Revert: create index idx_invoices_booking_id on public.invoices using btree (booking_id);
--         create index idx_payments_booking_id on public.payments using btree (booking_id);
--         drop index if exists idx_be_booking_lines_bundle, idx_be_booking_lines_supplier, idx_be_bookings_authorized_contact, idx_be_bookings_contact,
--           idx_be_bookings_delivery_zone, idx_be_clients_assigned_staff, idx_be_invoices_branch, idx_be_payments_bank_account, idx_be_payments_branch, idx_be_product_units_storage_zone;

-- E4. 20261124223115: before = the eight policy texts below (qual / with_check). Revert = re-run each with these texts.
--   booking_request_lines_client_select  qual: (EXISTS (SELECT 1 FROM booking_requests r WHERE ((r.id = booking_request_lines.request_id) AND (r.requester_auth_uid = auth.uid()))))
--   booking_requests_client_select        qual: (requester_auth_uid = auth.uid())
--   calendar_feed_tokens_self_read        qual: (auth.uid() = user_id)
--   online_profiles_self                  qual: (auth_uid = auth.uid())   with_check: (auth_uid = auth.uid())
--   payment_intents_client_select         qual: ((requester_auth_uid = auth.uid()) OR (EXISTS (SELECT 1 FROM booking_requests br WHERE ((br.id = payment_intents.booking_request_id) AND (br.requester_auth_uid = auth.uid())))))
--   portal_link_requests_self_insert      with_check: (auth_user_id = auth.uid())
--   portal_link_requests_self_read        qual: (auth_user_id = auth.uid())
--   portal_users_self_read                qual: (auth_user_id = auth.uid())
-- E2 addendum: before 20261124223021, proconfig NULL on settings_location_overridable(text), trg_sync_booking_project_name(), set_invoice_vat_treatment(), generate_catalogue_slug(), saved_view_query_touches_money(text), settings_is_money_key(text).
--   Revert for each: alter function public.<name>(<args>) reset search_path;   (trg_prevent_sign_in_events_mutation keeps its 0273 setting)

-- ===== Section F: before 0277 production apply (10 Dec 2026, Babin approved "yes, apply 0277") =====
-- Production ACL and md5 (body, CR stripped) before the apply:
--   auth_is_aal2()                                  acl {=X/postgres,postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}   md5 67ca0e1522e49b17b4fb0895a95b3fe7
--   get_product_availability_with_holds(uuid,timestamptz,timestamptz)  acl {postgres,authenticated,service_role}   md5 dc9c8e3c3cb140b80095196042360069
--   get_unreconciled_online_payments(integer)       acl {postgres,authenticated,service_role}   md5 e8945812320dd74bc317f4c5eb7aaba9
--   log_sign_in_event(jsonb)                        acl {postgres,authenticated,service_role}   md5 9f2d35da545b09e828426d5f779f8f93
--   record_online_payment_refund(uuid,text,text,text,text)  acl {postgres,authenticated,service_role}   md5 6caf4061f58b7c700fb0748814b83b63  (NOT touched by this apply)
--   record_online_payment_refund(uuid,text,text,text)       acl {postgres,authenticated,service_role}   md5 afb73cd847e4f3da79d03cafffc66ba4  (NOT touched)
--   resolve_approval_target_role(text,uuid)         acl {postgres,authenticated,service_role}   md5 3215080a19d49a20c5630f497bce7d1c
-- Revert auth_is_aal2 only: grant execute on function public.auth_is_aal2() to anon;   (the PUBLIC entry was also removed; restore with: grant execute on function public.auth_is_aal2() to public;)
-- Nothing in the database or src/ calls auth_is_aal2 (checked 10 Dec 2026).
