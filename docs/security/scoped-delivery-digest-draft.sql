-- REVIEW DRAFT ONLY; not yet part of canonical migrations or dispatch.
-- Source scope: 0165 delivery_jobs_authenticated_read, 0246 get_day_route.
-- Deliberately narrower than the interactive route: no phone, address, costs,
-- vehicle, notes, recipient contacts, or unrelated operational sections.
create function public.get_scoped_delivery_digest(p_user_id uuid,p_target_date date)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_recipient record;
  v_start timestamptz;
  v_end timestamptz;
  v_jobs jsonb;
begin
  if current_setting('role',true) is distinct from 'service_role' then
    raise exception 'Digest access denied' using errcode='42501';
  end if;
  select u.id,u.primary_role::text as role,u.branch_id
    into v_recipient
    from public.users u
    where u.id=p_user_id and u.is_active
      and u.primary_role::text in ('Manager','Coordinator','Warehouse','Driver')
      and u.branch_id is not null;
  if not found then
    raise exception 'Digest access denied' using errcode='42501';
  end if;
  if p_target_date is null then
    raise exception 'Operational date required' using errcode='22023';
  end if;
  v_start := (p_target_date + time '06:00') at time zone 'Asia/Kathmandu';
  v_end := ((p_target_date + 1) + time '06:00') at time zone 'Asia/Kathmandu';
  select coalesce(jsonb_agg(jsonb_build_object(
    'job_id',dj.id,'booking_no',b.booking_no,'leg',dj.leg,
    'scheduled_at',dj.scheduled_at,'status',dj.status,'client_name',c.name
  ) order by dj.scheduled_at,dj.id),'[]'::jsonb)
  into v_jobs
  from public.delivery_jobs dj
  join public.bookings b on b.id=dj.booking_id and b.branch_id=dj.branch_id
  join public.clients c on c.id=b.client_id
  where dj.branch_id=v_recipient.branch_id
    and (v_recipient.role <> 'Driver' or dj.assigned_driver_id=v_recipient.id)
    and dj.status in ('Scheduled','Ready','In Transit')
    and b.cancelled_at is null and b.archived_at is null
    and b.stage::text not in ('Quote','Closed')
    and dj.scheduled_at >= v_start and dj.scheduled_at < v_end;
  return jsonb_build_object('target_date',p_target_date,'scope','delivery_only',
    'can_view_money',false,'jobs',v_jobs);
end;
$$;
revoke all on function public.get_scoped_delivery_digest(uuid,date) from public,anon,authenticated,service_role;
grant execute on function public.get_scoped_delivery_digest(uuid,date) to service_role;
