-- Keep mail receipts server-written and apply PERMISSIONS.md §9 at the read boundary.
begin;

revoke all on public.email_log from public, anon, authenticated;
drop policy if exists email_log_select on public.email_log;
drop policy if exists email_log_insert on public.email_log;
drop policy if exists email_log_update on public.email_log;
drop policy if exists email_log_delete on public.email_log;

-- The view owner reads the private base table. Keep the existing column and
-- filter contract for callers, including the explicit recipient's own receipt.
create or replace view public.email_log_v with (security_barrier = true) as
select
  l.id,
  l.client_uuid,
  l.template_id,
  l.recipient_email,
  l.recipient_user_id,
  l.entity_type,
  l.entity_id,
  l.language,
  l.status,
  l.error_message,
  l.metadata,
  l.sent_at,
  l.created_at
from public.email_log l
where case
  when l.recipient_user_id = (select public.auth_user_id()) then not exists (
    -- A retained Auth session must not restore an offboarded staff member's
    -- access. Clients with a real recipient ID need no public.users row.
    select 1
    from public.users u
    where u.id = l.recipient_user_id and (not u.is_active or u.deactivated_at is not null)
  )
  when (select public.auth_user_role()) in ('Owner', 'Admin') then true
  when (select public.auth_user_role()) not in ('Manager', 'Accounts')
    or (select public.auth_user_branch_id()) is null then false
  when l.entity_type = 'booking' and l.recipient_user_id is null then (
    -- Historical receipts can carry a booking number or UUID. Require a
    -- single resolution even when a legacy number looks like another UUID.
    select count(*) = 1 and bool_and(b.branch_id = (select public.auth_user_branch_id()))
    from public.bookings b
    where b.booking_no = l.entity_id
       or b.id = case when l.entity_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                      then l.entity_id::uuid end
  )
  when l.entity_type is null and l.entity_id is null then exists (
    select 1
    from public.users u
    where u.id = l.recipient_user_id and u.branch_id = (select public.auth_user_branch_id())
  )
  else false
end;

revoke all on public.email_log_v from public, anon, authenticated;
grant select on public.email_log_v to authenticated;

comment on view public.email_log_v is
  'Delivery audit receipts. Owner and Admin may see all rows; Manager and Accounts may see unambiguously linked own-branch rows; explicit recipients may see their own receipts while eligible. No email body is stored.';

commit;
