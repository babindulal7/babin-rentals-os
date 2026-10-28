-- =============================================================================
-- 0191_delivery_zones.sql — Delivery zones and fees (T4-07, Rulings W48, W85, L6)
--
-- Starting Kathmandu zones (L6 researched):
--   1. inside_ring_road: Inside Ring Road (Rs 3,500)
--   2. outside_ring_road: Outside Ring Road, inside the valley (Rs 3,500)
--   3. far_valley: Far valley (Bhaktapur town, Godawari, valley edges) (Rs 3,500)
--   4. outside_valley: Outside the valley (quoted per trip) (Custom)
--
-- Law 3: Archive, never delete.
-- Law 5: Integer paisa only (fee_paisa >= 0).
-- Law 6: Money-blind roles (Warehouse, Technician, Driver, Client) read NULL
--        for fee_paisa on the view.
-- RLS: Read by staff; updates restricted to Owner, Admin, Manager.
-- =============================================================================

begin;

create table if not exists public.delivery_zones (
  id               uuid         not null default gen_random_uuid() primary key,
  code             text         not null unique,
  name             text         not null,
  description      text         not null default '',
  fee_paisa        integer      not null default 350000 check (fee_paisa >= 0),
  is_custom_quote  boolean      not null default false,
  display_order    integer      not null default 0,
  is_active        boolean      not null default true,
  updated_by       uuid         references public.users(id),
  updated_at       timestamptz  not null default now(),
  created_at       timestamptz  not null default now()
);

-- Seed initial Kathmandu delivery zones (O-15, L6)
insert into public.delivery_zones (code, name, description, fee_paisa, is_custom_quote, display_order, is_active)
values
  ('inside_ring_road', 'Inside Ring Road', 'Core Kathmandu & Lalitpur inside the ring road', 350000, false, 1, true),
  ('outside_ring_road', 'Outside Ring Road, inside the valley', 'Kathmandu valley outside the ring road (e.g. Kirtipur, Budhanilkantha, Dhapakhel)', 350000, false, 2, true),
  ('far_valley', 'Far valley (Bhaktapur town, Godawari, valley edges)', 'Valley perimeter and outer towns (Bhaktapur, Godawari, Lele, Sankhu)', 350000, false, 3, true),
  ('outside_valley', 'Outside the valley (quoted per trip)', 'Long distance shoots outside Kathmandu valley (custom transport quote)', 0, true, 4, true)
on conflict (code) do nothing;

-- Law 3: Hard delete forbidden
create or replace function public.trg_delivery_zones_prevent_delete_fn()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  raise exception 'HARD DELETE FORBIDDEN (Law 3): delivery zones cannot be deleted; deactivate via is_active = false.'
    using errcode = '55000';
end;
$$;

drop trigger if exists trg_delivery_zones_prevent_delete on public.delivery_zones;
create trigger trg_delivery_zones_prevent_delete
  before delete on public.delivery_zones
  for each row execute function public.trg_delivery_zones_prevent_delete_fn();

revoke all on function public.trg_delivery_zones_prevent_delete_fn() from public, anon;
grant execute on function public.trg_delivery_zones_prevent_delete_fn() to authenticated;

-- Row Level Security
alter table public.delivery_zones enable row level security;

-- Authenticated staff can read delivery zones
create policy delivery_zones_read_policy on public.delivery_zones
  for select
  to authenticated
  using (public.auth_is_staff());

-- Delete policy so delete trigger executes and enforces Law 3
create policy delivery_zones_delete_policy on public.delivery_zones
  for delete
  to authenticated
  using (public.auth_is_staff());

-- Direct modifications disallowed; writes go through secure update RPC
revoke insert, update on public.delivery_zones from public, anon, authenticated;
grant select, delete on public.delivery_zones to authenticated;

-- Law 6: View masking money for money-blind roles
create or replace view public.delivery_zones_v with (security_barrier = true) as
select
  z.id,
  z.code,
  z.name,
  z.description,
  case
    when public.auth_can_view_money() then z.fee_paisa
    else null
  end as fee_paisa,
  z.is_custom_quote,
  z.display_order,
  z.is_active,
  z.updated_at,
  z.created_at
from public.delivery_zones z
where z.is_active = true
order by z.display_order asc, z.created_at asc;

revoke all on public.delivery_zones_v from public, anon;
grant select on public.delivery_zones_v to authenticated;

-- RPC to update a delivery zone's fee or active status (Owner, Admin, Manager only)
create or replace function public.update_delivery_zone(
  p_code text,
  p_fee_paisa integer,
  p_is_active boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_zone record;
  v_old_fee integer;
begin
  select primary_role::text into v_role from public.users where id = v_actor and is_active;

  if v_role is null or v_role not in ('Owner', 'Admin', 'Manager') then
    raise exception 'PERMISSION DENIED: Only Owner, Admin, or Manager may edit delivery zones.'
      using errcode = '42501';
  end if;

  if p_fee_paisa is not null and p_fee_paisa < 0 then
    raise exception 'INVALID AMOUNT: Delivery fee cannot be negative.'
      using errcode = '22003';
  end if;

  select * into v_zone from public.delivery_zones where code = p_code;
  if not found then
    raise exception 'ZONE NOT FOUND: No delivery zone exists for code %', p_code
      using errcode = 'P0002';
  end if;

  v_old_fee := v_zone.fee_paisa;

  update public.delivery_zones
  set
    fee_paisa = coalesce(p_fee_paisa, fee_paisa),
    is_active = coalesce(p_is_active, is_active),
    updated_by = v_actor,
    updated_at = now()
  where code = p_code
  returning * into v_zone;

  -- Audit event (Law 8 / Law 3)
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
    actor_role,
    old_values,
    new_values
  ) values (
    gen_random_uuid(),
    'money movement'::audit_event_class,
    'Administration'::audit_category,
    'Settings'::audit_module,
    'Update'::audit_action,
    'Informational'::audit_severity,
    'Success'::audit_status,
    'delivery_zones',
    v_zone.id,
    v_actor,
    v_role::system_role,
    jsonb_build_object('code', p_code, 'fee_paisa', v_old_fee),
    jsonb_build_object('code', p_code, 'fee_paisa', v_zone.fee_paisa, 'is_active', v_zone.is_active)
  );

  return jsonb_build_object(
    'id', v_zone.id,
    'code', v_zone.code,
    'name', v_zone.name,
    'fee_paisa', v_zone.fee_paisa,
    'is_custom_quote', v_zone.is_custom_quote,
    'is_active', v_zone.is_active,
    'updated_at', v_zone.updated_at
  );
end;
$$;

revoke all on function public.update_delivery_zone(text, integer, boolean) from public, anon;
grant execute on function public.update_delivery_zone(text, integer, boolean) to authenticated;

commit;
