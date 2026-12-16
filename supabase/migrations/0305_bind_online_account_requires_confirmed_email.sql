-- 0305_bind_online_account_requires_confirmed_email.sql
-- bug-review 2026-12-15 #37: bind_online_account_to_client (0257) linked an
-- online account to a client and stamped portal_users.email_verified_at = now()
-- without checking that the account's email was ever confirmed
-- (auth.users.email_confirmed_at). With email confirmation off, or for an
-- account that never clicked its link, anyone could sign up with a client's
-- address and be bound to that client. It now refuses an auth user whose
-- email_confirmed_at is null. Everything else in the body is the 0257
-- definition, unchanged; grants are unchanged.
--
-- Do NOT apply to a live project without Babin's approval and a backup (N-5).
-- REVERT: re-apply 0257's create or replace function public.bind_online_account_to_client.

begin;

create or replace function public.bind_online_account_to_client(
  p_auth_uid uuid,
  p_client_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
  v_staff_id uuid;
  v_user_email text;
  v_portal_user_id uuid;
  v_client_name text;
begin
  v_role := public.auth_user_role();
  if v_role not in ('Owner', 'Admin', 'Manager', 'Coordinator') then
    raise exception 'access denied: Coordinator or above required' using errcode = '42501';
  end if;

  if p_reason is null or char_length(btrim(p_reason)) < 10 then
    raise exception 'reason must be at least 10 characters' using errcode = '23514';
  end if;

  select email into v_user_email from auth.users where id = p_auth_uid;
  if v_user_email is null then
    raise exception 'auth user not found' using errcode = 'P0002';
  end if;

  -- bug-review 2026-12-15 #37: the binding records email_verified_at = now()
  -- below, so the email must actually be confirmed. An account whose sign-up
  -- email was never confirmed (confirmation off, or not yet clicked) may be
  -- someone typing another person's address; it is refused, not bound.
  if not exists (
    select 1 from auth.users
     where id = p_auth_uid
       and email_confirmed_at is not null
  ) then
    raise exception 'GATE:gate.portal.email_unconfirmed|This online account has not confirmed its email address yet, so it cannot be linked to a client.'
      using errcode = '42501';
  end if;

  select name into v_client_name from public.clients where id = p_client_id;
  if v_client_name is null then
    raise exception 'client not found' using errcode = 'P0002';
  end if;

  v_staff_id := auth.uid();

  -- Upsert portal_users binding
  insert into public.portal_users (
    client_uuid,
    client_id,
    auth_user_id,
    email,
    email_verified_at,
    invited_by_staff_id,
    role
  )
  values (
    gen_random_uuid(),
    p_client_id,
    p_auth_uid,
    v_user_email,
    now(),
    v_staff_id,
    'Member'
  )
  on conflict (auth_user_id) where auth_user_id is not null
  do update set
    client_id = excluded.client_id
  returning id into v_portal_user_id;

  -- Resolve any pending portal link request
  update public.portal_link_requests
  set resolved_at = now(),
      portal_user_id = v_portal_user_id
  where auth_user_id = p_auth_uid
    and resolved_at is null;

  -- Link unassigned booking requests for this auth user to this client
  update public.booking_requests
  set client_id = p_client_id,
      portal_user_id = v_portal_user_id,
      updated_at = now()
  where requester_auth_uid = p_auth_uid
    and client_id is null;

  -- Audit event
  insert into public.audit_events (
    client_uuid,
    event_class,
    category,
    module,
    action,
    severity,
    status,
    table_name,
    record_id,
    actor_id,
    new_values
  )
  values (
    gen_random_uuid(),
    'session',
    'Users',
    'Clients',
    'Update',
    'Informational',
    'Success',
    'portal_users',
    v_portal_user_id,
    coalesce(v_staff_id, auth.uid()),
    jsonb_build_object(
      'auth_uid', p_auth_uid,
      'client_id', p_client_id,
      'client_name', v_client_name,
      'reason', btrim(p_reason)
    )
  );

  return jsonb_build_object(
    'success', true,
    'portal_user_id', v_portal_user_id,
    'client_id', p_client_id
  );
end;
$$;

commit;
