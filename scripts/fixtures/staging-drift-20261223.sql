-- What the staging database held on 23 Dec 2026 that this folder does not build. Structure only, read from its
-- catalogue. Used by scripts/test-server-drift-repair.mjs. Never run this on a hosted database.

drop function public.record_sign_in_event(text, text, text, text, jsonb);
drop function public.record_sign_in_event(text, text, text);
create function public.record_sign_in_event(p_ip_address text default null, p_user_agent text default null, p_fingerprint text default null)
returns jsonb language plpgsql security definer set search_path = public, auth, pg_temp as $staging$
declare
  v_uid uuid;
  v_aal text;
  v_is_new boolean := false;
  v_event_id uuid;
begin
  v_uid := public.auth_user_id();
  if v_uid is null then
    raise exception 'GATE:gate.auth.unauthenticated|Authentication required.' using errcode = '42501';
  end if;
  v_aal := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal', 'aal1');
  if p_fingerprint is not null then
    if not exists (select 1 from public.sign_in_events where user_id = v_uid and device_fingerprint = p_fingerprint) then
      v_is_new := true;
    end if;
  end if;
  insert into public.sign_in_events (user_id, ip_address, user_agent, device_fingerprint, is_new_device, aal)
  values (v_uid, p_ip_address, p_user_agent, p_fingerprint, v_is_new, v_aal) returning id into v_event_id;
  return jsonb_build_object('event_id', v_event_id, 'is_new_device', v_is_new, 'aal', v_aal);
end;
$staging$;
revoke all on function public.record_sign_in_event(text, text, text) from public, anon;
grant execute on function public.record_sign_in_event(text, text, text) to authenticated, service_role;

alter table public.payment_intents
  add column refund_requested_at timestamptz, add column refund_amount_paisa bigint, add column refund_reference text,
  add column refund_status text default 'none', add column reconciled_at timestamptz, add column reconciled_by uuid;
alter table public.products add column family_id uuid, add column family_option_name text;

create function public.request_payment_refund(p_payment_intent_id uuid, p_reason text default null, p_amount_paisa bigint default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $staging$
declare
  v_intent record;
  v_refund_amount bigint;
  v_user_role text;
begin
  v_user_role := public.auth_user_role();
  if v_user_role not in ('Owner', 'Admin', 'Coordinator', 'Accounts') then
    raise exception 'GATE:gate.roles.unauthorized|Only money roles may initiate refunds.' using errcode = '42501';
  end if;
  select * into v_intent from public.payment_intents where id = p_payment_intent_id for update;
  if not found then
    raise exception 'GATE:gate.payments.not_found|Payment intent not found.';
  end if;
  v_refund_amount := coalesce(p_amount_paisa, v_intent.amount_paisa);
  update public.payment_intents
     set refund_status = 'requested', refund_requested_at = now(), refund_amount_paisa = v_refund_amount, refund_reason = p_reason
   where id = p_payment_intent_id;
  return jsonb_build_object('payment_intent_id', p_payment_intent_id, 'refund_status', 'requested', 'refund_amount_paisa', v_refund_amount);
end;
$staging$;

create function public.complete_payment_refund(p_payment_intent_id uuid, p_reference text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $staging$
declare
  v_user_role text;
begin
  v_user_role := public.auth_user_role();
  if v_user_role not in ('Owner', 'Admin', 'Accounts') then
    raise exception 'GATE:gate.roles.unauthorized|Only Owner, Admin, or Accounts can complete refunds.' using errcode = '42501';
  end if;
  update public.payment_intents
     set refund_status = 'completed', refunded_at = now(), refund_reference = p_reference
   where id = p_payment_intent_id;
  return jsonb_build_object('payment_intent_id', p_payment_intent_id, 'refund_status', 'completed', 'refunded_at', now());
end;
$staging$;
revoke all on function public.request_payment_refund(uuid, text, bigint), public.complete_payment_refund(uuid, text) from public, anon;
grant execute on function public.request_payment_refund(uuid, text, bigint), public.complete_payment_refund(uuid, text) to authenticated, service_role;

create table public.online_booking_away_mode (
  id integer primary key default 1 check (id = 1), is_away boolean not null default false, message text,
  updated_at timestamptz not null default now(), updated_by uuid references public.users(id)
);
insert into public.online_booking_away_mode default values;
alter table public.online_booking_away_mode enable row level security;
create policy public_read_away_mode on public.online_booking_away_mode for select to anon, authenticated using (true);
create policy staff_manage_away_mode on public.online_booking_away_mode for update to authenticated
  using (auth_user_role() = any (array['Owner'::system_role, 'Admin'::system_role, 'Coordinator'::system_role]))
  with check (auth_user_role() = any (array['Owner'::system_role, 'Admin'::system_role, 'Coordinator'::system_role]));
grant select on public.online_booking_away_mode to anon;
grant select, insert, update, delete on public.online_booking_away_mode to authenticated;

create policy staff_mfa_factors_modify on public.staff_mfa_factors for all to authenticated
  using (user_id = auth_user_id() or auth_user_role() = any (array['Owner'::system_role, 'Admin'::system_role]))
  with check (user_id = auth_user_id() or auth_user_role() = any (array['Owner'::system_role, 'Admin'::system_role]));
create policy staff_view_own_sign_ins on public.sign_in_events for select to authenticated
  using (user_id = auth_user_id() or auth_user_role() = any (array['Owner'::system_role, 'Admin'::system_role]));
create policy public_view_product_families on public.product_families for select to anon, authenticated
  using (is_active = true or auth_is_staff());
create policy staff_manage_product_families on public.product_families for all to authenticated
  using (auth_user_role() = any (array['Owner'::system_role, 'Admin'::system_role, 'Coordinator'::system_role]))
  with check (auth_user_role() = any (array['Owner'::system_role, 'Admin'::system_role, 'Coordinator'::system_role]));
