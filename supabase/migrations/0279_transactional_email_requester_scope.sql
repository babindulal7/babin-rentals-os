-- Enforce the PERMISSIONS.md §9 requester branch scope at the trusted lookup.
begin;

-- The existing renderer only reads rows. STABLE keeps its lookups on the same
-- statement snapshot as the recipient authorization below.
alter function public.build_email_payload(text, uuid, text) stable;

create function public.build_email_payload_for_sender(
  p_actor_id uuid,
  p_template_id text,
  p_recipient_user_id uuid,
  p_entity_id text
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_actor_role text;
  v_actor_branch uuid;
  v_target_id uuid;
  v_target_branch uuid;
  v_target_email text;
  v_payload jsonb;
begin
  -- The Edge handler supplies this actor from its verified Auth session.
  select u.primary_role::text, u.branch_id
    into v_actor_role, v_actor_branch
  from public.users u
  where u.id = p_actor_id and u.is_active and u.deactivated_at is null;

  if not found or v_actor_role not in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts') then
    raise exception 'Email target unavailable' using errcode = '42501';
  end if;

  if (p_recipient_user_id is null) = (p_entity_id is null) then
    raise exception 'Exactly one email target is required' using errcode = '22023';
  end if;

  begin
    if p_recipient_user_id is not null then
      select u.id, u.branch_id, u.email
        into strict v_target_id, v_target_branch, v_target_email
      from public.users u
      where u.id = p_recipient_user_id
        and u.is_active is true
        and u.deactivated_at is null;
    else
      select b.id, b.branch_id, c.email
        into strict v_target_id, v_target_branch, v_target_email
      from public.bookings b
      join public.clients c on c.id = b.client_id
      where b.id::text = p_entity_id or b.booking_no = p_entity_id;
    end if;
  exception when no_data_found or too_many_rows then
    raise exception 'Email target unavailable' using errcode = '42501';
  end;

  if nullif(btrim(v_target_email), '') is null
    or (v_actor_role not in ('Owner', 'Admin')
        and (v_actor_branch is null or v_target_branch is distinct from v_actor_branch)) then
    raise exception 'Email target unavailable' using errcode = '42501';
  end if;

  -- Authorize and render against the same unambiguous target and snapshot.
  v_payload := public.build_email_payload(p_template_id, p_recipient_user_id, p_entity_id);
  if v_payload->>'recipient_email' is distinct from v_target_email then
    raise exception 'Email target unavailable' using errcode = '42501';
  end if;

  -- Audit coordinates are resolved from the authorized database row.
  return v_payload || jsonb_build_object(
    'scope_booking_id', case when p_entity_id is not null then v_target_id end,
    'scope_recipient_user_id', case when p_recipient_user_id is not null then v_target_id end
  );
end;
$$;

revoke all on function public.build_email_payload_for_sender(uuid, text, uuid, text)
  from public, anon, authenticated;
grant execute on function public.build_email_payload_for_sender(uuid, text, uuid, text) to service_role;

commit;
