-- 0364_deposit_refund_waits_for_dues.sql - 23 Dec 2026
-- RULING 2026-12-23 (R-1223.4, O-114): a deposit is not refunded while the rental still owes money, unless the Owner writes why.
--
-- WRITTEN, NOT APPLIED (N-5). Tested locally: check:pglite, check:lifecycle, scripts/test-deposit-refund-dues.mjs.
-- Revert: supabase/rollbacks/0364_revert.sql.
--
-- PERMISSIONS §4.6 already said "deposit refund only when outstanding = 0"; nothing enforced it.
-- What is owed is what the close gate counts: the open balance of every bill that is not void. A cancelled rental's
-- Drafts are left out, as in a client's balance (0361).
-- The exception: release is Owner only already (0333), so the Owner states a reason of 10 characters or more in
-- applied_reason. The audit entry keeps the reason and how much was owed.
-- Not changed: using a deposit for damage, a missing item or a late return; a deposit never pays a bill by itself (Law 5).

begin;

-- Length of what a person can read: spaces, tabs, line breaks and the other blanks JavaScript trims do not count as text.
create or replace function public.written_length(p_text text)
 returns integer language sql immutable set search_path to 'public', 'pg_temp'
as $$
  select char_length(btrim(regexp_replace(coalesce(p_text, ''), '[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', ' ', 'g')))
$$;
revoke execute on function public.written_length(text) from public, anon;
grant execute on function public.written_length(text) to authenticated;

create or replace function public.rental_amount_owed(p_booking_id uuid)
 returns numeric language sql stable security definer set search_path to 'public', 'pg_temp'
as $$
  select coalesce(sum(i.outstanding_amount), 0)
    from invoices i join bookings b on b.id = i.booking_id
   where i.booking_id = p_booking_id and i.status <> 'Void' and i.voided_at is null
     and not (i.status = 'Draft' and b.cancelled_at is not null)
$$;
revoke execute on function public.rental_amount_owed(uuid) from public, anon, authenticated;

create or replace function public.deposit_refund_waits_for_dues()
 returns trigger language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
declare
  v_booking uuid;
  v_owed    numeric;
begin
  if NEW.movement_type <> 'Released' then return NEW; end if;
  select booking_id into v_booking from security_deposits where id = NEW.security_deposit_id;
  -- The rental first, as payments and Extend do, so a charge added at the same moment is counted.
  perform 1 from bookings where id = v_booking for no key update;
  v_owed := rental_amount_owed(v_booking);
  if v_owed > 0 and written_length(NEW.applied_reason) < 10 then
    raise exception 'GATE:gate.deposit.refund_owed|This rental still owes money. Take the payment first, or the Owner can refund with a written reason of at least 10 characters. Nothing was saved.'
      using errcode = '23514';
  end if;
  return NEW;
end $$;
revoke execute on function public.deposit_refund_waits_for_dues() from public, anon, authenticated;
-- After a00_* and before a01_lock_money_target, which locks the deposit.
create trigger a00_z_deposit_refund_dues before insert on public.deposit_movements
  for each row execute function public.deposit_refund_waits_for_dues();

create or replace function public.audit_deposit_movement()
 returns trigger language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
begin
  insert into audit_events (client_uuid, event_class, category, module, action, severity, table_name, record_id,
                            actor_id, actor_role, branch_id, reason, new_values)
  select gen_random_uuid(), 'money movement', 'Finance', 'Finance',
         (case NEW.movement_type when 'Received' then 'Payment' when 'Released' then 'Refund' else 'Update' end)::audit_action,
         'Informational', 'deposit_movements', NEW.id, NEW.handled_by, public.auth_user_role(), d.branch_id, NEW.applied_reason,
         to_jsonb(NEW) || jsonb_build_object('booking_id', d.booking_id, 'deposit_no', d.deposit_no)
           || case when NEW.movement_type = 'Released' then jsonb_build_object('owed_at_refund', public.rental_amount_owed(d.booking_id)) else '{}'::jsonb end
    from security_deposits d where d.id = NEW.security_deposit_id;
  return null;
end $$;

commit;
