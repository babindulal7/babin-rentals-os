-- The digest aggregates operational data by recipient for the scheduled Edge
-- function. Keep this security-definer query behind the server boundary.
begin;

revoke execute on function public.get_morning_digest(uuid, date)
  from public, anon, authenticated;
grant execute on function public.get_morning_digest(uuid, date) to service_role;

commit;
