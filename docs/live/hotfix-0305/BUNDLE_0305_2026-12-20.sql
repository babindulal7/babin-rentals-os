-- HOTFIX BUNDLE 0305: process_due_client_message_events is service-only. Prepared 20 Dec 2026.
-- STANDALONE HOTFIX, NOT RUN. It is not in live batch 2 (docs/live/batch-2/). The batch-3 integration branch also carries 0305 (APPLY_PLAN_BATCH_2_2026-12-18.md section 3a); leave it out of that bundle.
-- Order: fresh backup, staging apply, staging post-check, live apply, live post-check. See README.md in this folder.
-- Babin applies (N-5). Take a fresh backup of each project before its apply.
-- RULING 2026-12-20: 0305 ships as this standalone hotfix, staging first then live, after a fresh backup; applying waits for Babin's backup and approval.
--
-- Revert, from the 0305 file's own header:
-- Revert = grant execute ... to authenticated (do not, without a staff guard).
--
-- The body below is supabase/migrations/0305_client_message_processor_service_only.sql, copied byte for byte.
-- The source file has no begin/commit and the body is two statements: run the body as one paste.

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

-- POST-CHECK (read-only). Run after the body on staging, then after the body on live.
-- Expected: authenticated_can_run = false, anon_can_run = false, service_role_can_run = true.
select
  has_function_privilege('authenticated', 'public.process_due_client_message_events(integer)', 'execute') as authenticated_can_run,
  has_function_privilege('anon', 'public.process_due_client_message_events(integer)', 'execute') as anon_can_run,
  has_function_privilege('service_role', 'public.process_due_client_message_events(integer)', 'execute') as service_role_can_run;
