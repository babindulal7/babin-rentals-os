-- 0355: permission switches, first slice of R-1220.1.
-- RULING 2026-12-22 (R-1222.18): the Owner may switch actions OFF for a role or a person, before the
-- 31 Dec trial. A switch only removes access; it never grants any (B-1). The Owner cannot be limited.
-- Enforced by triggers, so it also holds inside SECURITY DEFINER functions, which skip RLS.
-- Not applied to staging or live (N-5).

create table if not exists public.permission_switches (
  id uuid primary key default gen_random_uuid(),
  client_uuid uuid not null unique,
  action_key text not null check (action_key in
    ('booking.create','booking.cancel','booking.discount','payment.record','equipment.write','client.write')),
  target_role system_role,
  target_user_id uuid references public.users(id),
  is_off boolean not null,
  updated_by uuid not null references public.users(id),
  updated_at timestamptz not null default now(),
  constraint permission_switches_one_target check ((target_role is null) <> (target_user_id is null))
);
create unique index if not exists permission_switches_role_key
  on public.permission_switches (action_key, target_role) where target_role is not null;
create unique index if not exists permission_switches_user_key
  on public.permission_switches (action_key, target_user_id) where target_user_id is not null;

-- History is append-only (Law 3): every change is one row, never edited.
create table if not exists public.permission_switch_history (
  id uuid primary key default gen_random_uuid(),
  client_uuid uuid not null unique,
  action_key text not null,
  target_role system_role,
  target_user_id uuid references public.users(id),
  is_off boolean not null,
  changed_by uuid not null references public.users(id),
  changed_at timestamptz not null default now()
);

alter table public.permission_switches enable row level security;
alter table public.permission_switch_history enable row level security;
revoke all on public.permission_switches, public.permission_switch_history from public, anon, authenticated;
grant select on public.permission_switches, public.permission_switch_history to authenticated;

-- Staff read the switches that apply to them; the Owner reads all of them.
create policy permission_switches_select on public.permission_switches for select to authenticated
  using (auth_user_role() = 'Owner'
         or target_role = auth_user_role()
         or target_user_id = auth.uid());
create policy permission_switch_history_select on public.permission_switch_history for select to authenticated
  using (auth_user_role() = 'Owner');

create or replace function public.permission_actor_id()
returns uuid language sql stable set search_path = public, pg_temp
as $$ select coalesce(nullif(current_setting('app.current_user_id', true), '')::uuid, auth.uid()) $$;
revoke all on function public.permission_actor_id() from public, anon;
grant execute on function public.permission_actor_id() to authenticated, service_role;

create or replace function public.is_action_switched_off(p_action text)
returns boolean language sql stable security definer set search_path = public, pg_temp
as $$
  select auth_user_role() <> 'Owner' and exists (
    select 1 from permission_switches s
     where s.action_key = p_action and s.is_off
       and (s.target_role = auth_user_role() or s.target_user_id = permission_actor_id()))
$$;
revoke all on function public.is_action_switched_off(text) from public, anon;
grant execute on function public.is_action_switched_off(text) to authenticated, service_role;

create or replace function public.set_permission_switch(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_actor uuid := permission_actor_id();
  v_uuid uuid := (p_payload->>'client_uuid')::uuid;
  v_action text := p_payload->>'action_key';
  v_role system_role := nullif(p_payload->>'target_role','')::system_role;
  v_user uuid := nullif(p_payload->>'target_user_id','')::uuid;
  v_off boolean := (p_payload->>'is_off')::boolean;
  v_done permission_switch_history%rowtype;
begin
  if auth_user_role() is distinct from 'Owner'::system_role then
    raise exception 'Only the Owner can change permission switches' using errcode = '42501';
  end if;
  if v_uuid is null or v_action is null or v_off is null or (v_role is null) = (v_user is null) then
    raise exception 'A switch needs client_uuid, action_key, is_off and one role or one person' using errcode = '22023';
  end if;
  if v_role in ('Owner','Client')
     or exists (select 1 from users u where u.id = v_user and u.primary_role in ('Owner','Client')) then
    raise exception 'The Owner and client logins cannot be switched' using errcode = '22023';
  end if;

  select * into v_done from permission_switch_history where client_uuid = v_uuid;
  if found then
    if v_done.action_key <> v_action or v_done.is_off <> v_off
       or v_done.target_role is distinct from v_role or v_done.target_user_id is distinct from v_user then
      raise exception 'This client_uuid already recorded a different change' using errcode = '23505';
    end if;
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  if v_role is not null then
    insert into permission_switches (client_uuid, action_key, target_role, is_off, updated_by)
    values (v_uuid, v_action, v_role, v_off, v_actor)
    on conflict (action_key, target_role) where target_role is not null
    do update set is_off = excluded.is_off, updated_by = excluded.updated_by, updated_at = now();
  else
    insert into permission_switches (client_uuid, action_key, target_user_id, is_off, updated_by)
    values (v_uuid, v_action, v_user, v_off, v_actor)
    on conflict (action_key, target_user_id) where target_user_id is not null
    do update set is_off = excluded.is_off, updated_by = excluded.updated_by, updated_at = now();
  end if;

  insert into permission_switch_history (client_uuid, action_key, target_role, target_user_id, is_off, changed_by)
  values (v_uuid, v_action, v_role, v_user, v_off, v_actor);
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.set_permission_switch(jsonb) from public, anon;
grant execute on function public.set_permission_switch(jsonb) to authenticated;

-- One guard for every table. TG_ARGV[0] is the action. Service jobs and migrations have no actor.
create or replace function public.enforce_permission_switch()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if permission_actor_id() is not null and is_action_switched_off(tg_argv[0]) then
    raise exception 'This action is switched off for you: %', tg_argv[0] using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.enforce_permission_switch() from public, anon, authenticated;

create trigger trg_switch_booking_create before insert on public.bookings
  for each row execute function public.enforce_permission_switch('booking.create');
create trigger trg_switch_booking_cancel before update on public.bookings
  for each row when (old.cancelled_at is null and new.cancelled_at is not null)
  execute function public.enforce_permission_switch('booking.cancel');
create trigger trg_switch_discount before insert on public.booking_discounts
  for each row when (new.discount_source <> 'Membership')
  execute function public.enforce_permission_switch('booking.discount');
create trigger trg_switch_payment before insert on public.payments
  for each row when (new.payment_type <> 'Refund')
  execute function public.enforce_permission_switch('payment.record');
create trigger trg_switch_product_add before insert on public.products
  for each row execute function public.enforce_permission_switch('equipment.write');
create trigger trg_switch_product_edit before update on public.products
  for each row when ((old.name, old.asset_code, old.category_id, old.brand, old.model, old.daily_rate,
                      old.weekly_rate, old.monthly_rate, old.replacement_value, old.rental_enabled, old.show_online)
    is distinct from (new.name, new.asset_code, new.category_id, new.brand, new.model, new.daily_rate,
                      new.weekly_rate, new.monthly_rate, new.replacement_value, new.rental_enabled, new.show_online))
  execute function public.enforce_permission_switch('equipment.write');
create trigger trg_switch_unit_add before insert on public.product_units
  for each row execute function public.enforce_permission_switch('equipment.write');
create trigger trg_switch_unit_edit before update on public.product_units
  for each row when ((old.product_id, old.serial_no, old.asset_tag, old.barcode)
    is distinct from (new.product_id, new.serial_no, new.asset_tag, new.barcode))
  execute function public.enforce_permission_switch('equipment.write');
create trigger trg_switch_client_add before insert on public.clients
  for each row execute function public.enforce_permission_switch('client.write');
create trigger trg_switch_client_edit before update on public.clients
  for each row when ((old.name, old.type_parent, old.phone, old.email, old.pan_vat, old.address_line, old.city, old.notes, old.tags)
    is distinct from (new.name, new.type_parent, new.phone, new.email, new.pan_vat, new.address_line, new.city, new.notes, new.tags))
  execute function public.enforce_permission_switch('client.write');
