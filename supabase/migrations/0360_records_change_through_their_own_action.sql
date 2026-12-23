-- 0360_records_change_through_their_own_action.sql
-- AUD-008 (independent audit, 23 Dec 2026). Written and tested locally; NOT applied anywhere (N-5).
--
-- Reproduced on PostgreSQL 17 with real sign-ins: the app never makes these writes, but the API accepted them.
--   * a Technician released another client's reservation, and the same serial was then packed for two clients;
--   * a Coordinator deleted a Booqable hold and confirmed the camera it covered;
--   * Accounts or a Manager set an issued invoice's open balance to 0 and closed the unpaid rental;
--   * a Driver withdrew a Rs 90,000 damage charge, or recorded one already "Approved by the Owner";
--   * Warehouse closed a rental by typing actor_role = 'Owner';
--   * a Driver pointed a portal login at another client; Warehouse turned a Blocked flag into VIP;
--   * Warehouse read prices, supplier cost and PAN from other people's rental drafts (Law 6).
--
-- Every rule here refuses only a write a signed-in browser makes DIRECTLY (current_user authenticated, trigger depth 1).
-- The server functions, and the triggers they fire, are untouched. No role gains anything. No stored row changes.
-- Revert: supabase/rollbacks/0360_revert.sql.

begin;

create or replace function public.is_direct_browser_write()
 returns boolean language sql stable set search_path to 'public', 'pg_temp'
as $$ select current_user in ('authenticated', 'anon') and pg_trigger_depth() <= 1 $$;
revoke execute on function public.is_direct_browser_write() from public, anon;
grant execute on function public.is_direct_browser_write() to authenticated;

-- 1. The role and the person on a stage change are the signed-in ones, never typed.
create or replace function public.stamp_stage_transition_actor()
 returns trigger language plpgsql set search_path to 'public', 'pg_temp'
as $$
begin
  if public.is_direct_browser_write() then
    NEW.actor_id   := public.auth_user_id();
    NEW.actor_role := public.auth_user_role()::text;
  end if;
  return NEW;
end $$;
-- "a00" fires before every other BEFORE INSERT trigger on this table.
create trigger a00_stage_transition_actor before insert on public.booking_stage_transitions
  for each row execute function public.stamp_stage_transition_actor();

-- 2. Rows only a server action may change.
create or replace function public.refuse_direct_write()
 returns trigger language plpgsql set search_path to 'public', 'pg_temp'
as $$
begin
  if public.is_direct_browser_write() then
    raise exception 'GATE:gate.record.direct_write|% Nothing was saved.', TG_ARGV[0] using errcode = '42501';
  end if;
  return case when TG_OP = 'DELETE' then OLD else NEW end;
end $$;
create trigger a00_no_direct_write before insert or update or delete on public.inventory_reservations
  for each row execute function public.refuse_direct_write('A reservation changes only by confirming, editing, extending, cancelling or returning its rental.');
create trigger a00_no_direct_write before insert or update or delete on public.external_holds
  for each row execute function public.refuse_direct_write('A Booqable hold changes only through the Booqable sync.');
-- 0357 already stops more gear on a confirmed rental. This stops the rest: a line changed by someone outside the booking
-- desk, a confirmed line voided (Warehouse could) or repriced, and any delete. The desk may still edit a Quote.
-- The name sorts after trg_confirmed_line_stock and trg_guard_booking_lines_money_insert, so those messages come first.
-- The parent rental is locked before its stage is read, so a line cannot slip in while the rental is being confirmed and
-- end up with no stock held. Only the lock needs the definer's rights; it changes nothing.
create or replace function public.lock_rental_for_line(p_booking_id uuid)
 returns text language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
declare v_stage text;
begin
  if not coalesce(public.auth_is_staff(), false) then return null; end if;
  select stage::text into v_stage from bookings where id = p_booking_id and cancelled_at is null for share;
  return v_stage;
end $$;
revoke execute on function public.lock_rental_for_line(uuid) from public, anon;
grant execute on function public.lock_rental_for_line(uuid) to authenticated;

create or replace function public.guard_direct_rental_line_write()
 returns trigger language plpgsql set search_path to 'public', 'pg_temp'
as $$
declare v_stage text;
begin
  if not public.is_direct_browser_write() then
    return case when TG_OP = 'DELETE' then OLD else NEW end;
  end if;
  v_stage := public.lock_rental_for_line(case when TG_OP = 'INSERT' then NEW.booking_id else OLD.booking_id end);
  -- create_booking runs with the caller's own rights and has already checked the role; it marks itself (0119 reads the same mark).
  if TG_OP = 'INSERT' and current_setting('app.in_create_booking', true) = 'on' then return NEW; end if;
  -- The sub-rental form adds its line to a confirmed rental; its own trigger (0361) brings the Draft bill along.
  if TG_OP = 'INSERT' and NEW.line_type = 'Sub-rental' then return NEW; end if;
  if TG_OP = 'DELETE'
     or coalesce(public.auth_user_role()::text, '') not in ('Owner', 'Admin', 'Manager', 'Coordinator')
     or v_stage is distinct from 'Quote'
     or (TG_OP = 'UPDATE' and NEW.booking_id is distinct from OLD.booking_id) then
    raise exception 'GATE:gate.record.direct_write|A rental line changes only through Edit booking. Nothing was saved.' using errcode = '42501';
  end if;
  return NEW;
end $$;
create trigger trg_h_direct_rental_line_write before insert or update or delete on public.booking_lines
  for each row execute function public.guard_direct_rental_line_write();

-- 3. An invoice's open balance and its void follow the ledger; its client, rental and calculated totals follow the rental.
create or replace function public.guard_invoice_ledger_fields()
 returns trigger language plpgsql set search_path to 'public', 'pg_temp'
as $$
begin
  if public.is_direct_browser_write() and (
       (NEW.client_id, NEW.booking_id) is distinct from (OLD.client_id, OLD.booking_id)
    -- An issued bill's figures are already locked (Law 4); this covers a Draft's.
    or (OLD.status = 'Draft'
        and (NEW.subtotal, NEW.discount_amount, NEW.taxable_amount, NEW.vat_amount, NEW.total_amount)
            is distinct from (OLD.subtotal, OLD.discount_amount, OLD.taxable_amount, OLD.vat_amount, OLD.total_amount))
    or NEW.outstanding_amount is distinct from OLD.outstanding_amount
    or NEW.credit_amount      is distinct from OLD.credit_amount
    or NEW.voided_at          is distinct from OLD.voided_at
    or NEW.voided_by          is distinct from OLD.voided_by
    or NEW.void_reason        is distinct from OLD.void_reason
    or (NEW.status = 'Void' and OLD.status <> 'Void')) then
    raise exception 'GATE:gate.invoice.ledger_field|The amounts, client and rental on a bill follow the rental, the open balance follows payments, and a bill is voided only with Void invoice. Nothing was saved.'
      using errcode = '42501';
  end if;
  return NEW;
end $$;
create trigger a00_invoice_ledger_fields before update on public.invoices
  for each row execute function public.guard_invoice_ledger_fields();

-- 4. A damage charge starts undecided, and withdrawing one is a decision.
create or replace function public.guard_damage_finding_decision()
 returns trigger language plpgsql set search_path to 'public', 'pg_temp'
as $$
begin
  if not public.is_direct_browser_write() then return NEW; end if;
  if TG_OP = 'INSERT' then
    if NEW.approval_state <> 'Pending Approval' or NEW.approved_by is not null
       or NEW.approved_at is not null or NEW.voided_at is not null then
      raise exception 'GATE:gate.damage.starts_pending|A new damage charge waits for approval; it cannot arrive already decided. Nothing was saved.'
        using errcode = '42501';
    end if;
  elsif NEW.voided_at is distinct from OLD.voided_at
        and not coalesce(public.auth_can_approve_damage(OLD.estimated_cost), false) then
    raise exception 'GATE:gate.damage.void_rank|Only someone who may approve this damage charge can withdraw it. Nothing was saved.'
      using errcode = '42501';
  end if;
  return NEW;
end $$;
create trigger a00_damage_finding_decision before insert or update on public.damage_findings
  for each row execute function public.guard_damage_finding_decision();

-- 5. Resolving a case is case.resolve (R-25): Manager below Rs 25,000, Owner from there.
create or replace function public.guard_case_resolution()
 returns trigger language plpgsql set search_path to 'public', 'pg_temp'
as $$
declare
  v_ended constant text[] := array['Resolved', 'Closed', 'Cancelled'];
  v_decides boolean;
  -- Every amount counts towards the approval tier, before and after the change.
  v_new_most numeric := greatest(coalesce(NEW.assessed_amount, 0), coalesce(NEW.charged_to_client_amount, 0),
    coalesce(NEW.deposit_applied_amount, 0), coalesce(NEW.insurance_claimed_amount, 0), coalesce(NEW.warranty_covered_amount, 0),
    coalesce(NEW.recovered_from_partner_amount, 0), coalesce(NEW.absorbed_amount, 0));
  v_old_most numeric := 0;
begin
  if not public.is_direct_browser_write() then return NEW; end if;
  if TG_OP = 'UPDATE' then
    v_old_most := greatest(coalesce(OLD.assessed_amount, 0), coalesce(OLD.charged_to_client_amount, 0),
      coalesce(OLD.deposit_applied_amount, 0), coalesce(OLD.insurance_claimed_amount, 0), coalesce(OLD.warranty_covered_amount, 0),
      coalesce(OLD.recovered_from_partner_amount, 0), coalesce(OLD.absorbed_amount, 0));
  end if;
  if TG_OP = 'INSERT' then
    -- A new case may carry a proposed outcome (the app writes one for damage), never an amount.
    v_decides := NEW.status::text = any (v_ended) or NEW.settled_at is not null or v_new_most > 0;
  else
    v_decides := (NEW.status is distinct from OLD.status
                  and (NEW.status::text = any (v_ended) or OLD.status::text = any (v_ended)))
      or (NEW.disposition, NEW.settled_at, NEW.assessed_amount, NEW.charged_to_client_amount, NEW.deposit_applied_amount,
          NEW.insurance_claimed_amount, NEW.warranty_covered_amount, NEW.recovered_from_partner_amount, NEW.absorbed_amount)
         is distinct from
         (OLD.disposition, OLD.settled_at, OLD.assessed_amount, OLD.charged_to_client_amount, OLD.deposit_applied_amount,
          OLD.insurance_claimed_amount, OLD.warranty_covered_amount, OLD.recovered_from_partner_amount, OLD.absorbed_amount);
  end if;
  if v_decides and not coalesce(public.auth_can_approve_damage(greatest(v_new_most, v_old_most)), false) then
    raise exception 'GATE:gate.case.resolve_rank|Only a Manager, or the Owner from Rs 25,000, can resolve this case. Nothing was saved.'
      using errcode = '42501';
  end if;
  return NEW;
end $$;
create trigger a00_case_resolution before insert or update on public.cases
  for each row execute function public.guard_case_resolution();

-- 6. A client flag is lifted, never rewritten into another one.
create or replace function public.guard_client_flag_identity()
 returns trigger language plpgsql set search_path to 'public', 'pg_temp'
as $$
begin
  if public.is_direct_browser_write()
     and (NEW.client_id, NEW.flag_type, NEW.reason, NEW.created_by, NEW.created_at)
         is distinct from (OLD.client_id, OLD.flag_type, OLD.reason, OLD.created_by, OLD.created_at) then
    raise exception 'GATE:gate.client.flag_identity|A client flag can be lifted, not changed into another one. Nothing was saved.'
      using errcode = '42501';
  end if;
  return NEW;
end $$;
create trigger a00_client_flag_identity before update on public.client_flags
  for each row execute function public.guard_client_flag_identity();

-- 7. A portal login is linked to a client only by bind_online_account_to_client (Coordinator or above, with a reason).
create or replace function public.guard_portal_user_link()
 returns trigger language plpgsql set search_path to 'public', 'pg_temp'
as $$
begin
  if not public.is_direct_browser_write() then return NEW; end if;
  if coalesce(public.auth_user_role()::text, '') not in ('Owner', 'Admin', 'Manager', 'Coordinator') then
    raise exception 'GATE:gate.portal.link_role|Only a Coordinator or above can change a portal login. Nothing was saved.'
      using errcode = '42501';
  end if;
  if (TG_OP = 'INSERT' and NEW.auth_user_id is not null)
     or (TG_OP = 'UPDATE' and (NEW.client_id, NEW.auth_user_id, NEW.email, NEW.email_verified_at)
                              is distinct from (OLD.client_id, OLD.auth_user_id, OLD.email, OLD.email_verified_at)) then
    raise exception 'GATE:gate.portal.link_direct|A portal login is linked to a client only with Link account. Nothing was saved.'
      using errcode = '42501';
  end if;
  return NEW;
end $$;
create trigger a00_portal_user_link before insert or update on public.portal_users
  for each row execute function public.guard_portal_user_link();

-- 8. Law 6: two terms the money-blind roles could still set.
create trigger trg_products_deposit_money_guard before update of deposit_percent, deposit_fixed on public.products
  for each row execute function public.reject_money_blind_money_write('deposit_percent', 'deposit_fixed');

create or replace function public.guard_client_payment_terms()
 returns trigger language plpgsql set search_path to 'public', 'pg_temp'
as $$
begin
  if public.is_direct_browser_write() and not coalesce(public.auth_can_view_money(), false)
     and NEW.payment_terms is distinct from (case when TG_OP = 'UPDATE' then OLD.payment_terms else 'Immediate' end) then
    raise exception 'GATE:gate.client.payment_terms|Your role cannot set how long a client has to pay. Nothing was saved.'
      using errcode = '42501';
  end if;
  return NEW;
end $$;
create trigger trg_clients_payment_terms_guard before insert or update of payment_terms on public.clients
  for each row execute function public.guard_client_payment_terms();

-- 9. Law 6: a money-blind role sees only the drafts it typed itself, and only until someone else edits them: a Coordinator
--    may have added prices. updated_by is always the last editor (the update policy already requires it).
drop policy rental_drafts_select on public.rental_drafts;
create policy rental_drafts_select on public.rental_drafts for select using (
  auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator')
  or (auth_user_role() = 'Warehouse' and created_by = auth_user_id() and updated_by = auth_user_id())
);
alter policy rental_drafts_update on public.rental_drafts using (
  auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator')
  or (auth_user_role() = 'Warehouse' and created_by = auth_user_id() and updated_by = auth_user_id())
);

-- 10. Who signed: the session, not the payload.
create or replace function public.stamp_session_person()
 returns trigger language plpgsql set search_path to 'public', 'pg_temp'
as $$
begin
  if public.is_direct_browser_write() and public.auth_user_id() is not null then
    NEW := jsonb_populate_record(NEW, jsonb_build_object(TG_ARGV[0], public.auth_user_id()));
  end if;
  return NEW;
end $$;
create trigger a00_session_person before insert on public.bookings
  for each row execute function public.stamp_session_person('created_by');
create trigger a00_session_person before insert on public.daily_closings
  for each row execute function public.stamp_session_person('approved_by');
create trigger a00_session_person before insert on public.deposit_movements
  for each row execute function public.stamp_session_person('handled_by');

revoke execute on function public.stamp_stage_transition_actor(), public.refuse_direct_write(), public.guard_direct_rental_line_write(), public.guard_invoice_ledger_fields(),
  public.guard_damage_finding_decision(), public.guard_case_resolution(), public.guard_client_flag_identity(),
  public.guard_portal_user_link(), public.guard_client_payment_terms(), public.stamp_session_person() from public, anon, authenticated;

commit;
