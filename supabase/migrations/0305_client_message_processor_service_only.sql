-- 0305 — process_due_client_message_events is service-only (bug-review 2026-12-15 #1).
--
-- The public booking page signs up anyone who types an email, so the role
-- `authenticated` includes strangers. 0218 granted this SECURITY DEFINER
-- processor to `authenticated` with no role check: any signed-in visitor could
-- read the email and phone of every due client message, mark those events sent
-- or draft-ready (silently using up real pickup / return notices) and flood
-- staff with "WhatsApp Draft Ready" notifications.
--
-- Its twin, process_due_payment_reminders, was locked to service_role in
-- 0270 / 0284. This does the same here. The pg_cron job
-- ('automatic-client-emails', 0218 §10) runs as the database owner and keeps
-- working. No staff screen calls the processor (src/lib/queries helpers are
-- unused by any page), so no legitimate caller is cut off.
--
-- Revert = grant execute ... to authenticated (do not, without a staff guard).

revoke execute on function public.process_due_client_message_events(int) from public, anon, authenticated;
grant execute on function public.process_due_client_message_events(int) to service_role;
