-- REVIEW ONLY: authenticated request ceiling, to be integrated into the
-- service-only verified-actor submit transaction. Not a canonical migration.
-- Pending is the actual open request status in migration 0256.
-- Every path that creates or reopens a pending request must participate.
begin;
create function public.assert_online_request_capacity(p_verified_actor uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_open bigint;
begin
  if p_verified_actor is null then
    raise exception 'Verified actor required' using errcode = '42501';
  end if;
  -- Lock until the enclosing transaction commits. Do not call this via a
  -- separate RPC and then insert: that would release the lock too early.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('online-request:' || p_verified_actor::text, 0));
  select count(*) into v_open
    from public.booking_requests
    where requester_auth_uid = p_verified_actor and status = 'pending';
  if v_open >= 3 then
    raise exception 'Maximum open booking requests reached' using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function public.assert_online_request_capacity(uuid) from public, anon, authenticated, service_role;
grant execute on function public.assert_online_request_capacity(uuid) to service_role;
commit;
-- Required before promotion: authenticated actor obtained from verified JWT
-- and validated against auth.users / staff exclusion; check and insert in
-- the SAME transaction; test simultaneous fourth submissions, reopening,
-- rollback, idempotency, and final effective grants. Guest limits remain held.
