-- REVIEW DRAFT ONLY. Not in supabase/migrations; do not apply to hosted projects.
-- Generate the canonical migration with Supabase CLI in the approved Windows lane.
-- The dispatch RPC returns all matching recipients, endpoints and encryption keys.
revoke all on function public.get_push_notifications_for_event(text, jsonb) from public, anon, authenticated;
grant execute on function public.get_push_notifications_for_event(text, jsonb) to service_role;
