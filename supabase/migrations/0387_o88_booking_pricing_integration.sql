-- 0387_o88_booking_pricing_integration.sql - 25 Dec 2026
-- UAT-02 Phase E (O-88 / R-1225.12): Server-Authoritative Pricing Integration
-- into booking creation (`create_booking`), extension (`extend_booking`), and
-- amendment (`change_booking` / `booking_lines` updates).
--
-- Security invariants:
-- - Money-blind callers (`not auth_can_view_money()`) cannot supply `price_breakdown`.
-- - Product lines (`product_id is not null`) resolve `pricing_structures` /
--   `pricing_rulesets` from catalog tables; un-structured products cannot accept
--   arbitrary client `price_breakdown.base`.
-- - `is_included` / `parent_line_id` require a valid active `Bundle` parent on the
--   same `booking_id` (or `bundle_id` on the line).
-- - Authenticated `UPDATE` on `booking_lines` rejects manipulated `line_total` and
--   recomputes consumables without multiplying by `days`.
--
-- Revert: supabase/rollbacks/0387_revert.sql.
-- NOT APPLIED to staging or live Supabase (N-5).

begin;

create or replace function public.resolve_product_o88_breakdown(
  p_product_id  uuid,
  p_client_bd   jsonb
)
returns jsonb
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_struct_id   uuid;
  v_ruleset_id  uuid;
  v_extra_day   numeric;
  v_tiles       jsonb;
  v_rules       jsonb := '[]'::jsonb;
  v_base        jsonb;
  v_pickup_day  text;
begin
  if p_product_id is null then
    return p_client_bd;
  end if;

  select p.pricing_structure_id, p.pricing_ruleset_id
    into v_struct_id, v_ruleset_id
    from public.products p
   where p.id = p_product_id;

  if v_struct_id is null then
    if p_client_bd is not null and jsonb_typeof(p_client_bd) = 'object' then
      return nullif(p_client_bd - 'base' - 'rules' - 'unitTotalPaisa' - 'chargedDays', '{}'::jsonb);
    end if;
    return null;
  end if;

  select ps.extra_day_amount
    into v_extra_day
    from public.pricing_structures ps
   where ps.id = v_struct_id and ps.retired_at is null;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'days', t.duration_days,
        'pricePaisa', round(t.amount * 100)::bigint
      ) order by t.duration_days asc
    ),
    '[]'::jsonb
  )
    into v_tiles
    from public.pricing_structure_tiles t
   where t.structure_id = v_struct_id and t.retired_at is null;

  v_base := jsonb_build_object(
    'method', 'structure',
    'structure', jsonb_build_object(
      'tiles', v_tiles,
      'extraDayPaisa', coalesce(round(v_extra_day * 100)::bigint, 0)
    )
  );

  if v_ruleset_id is not null then
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'kind', r.kind,
          'action', r.charge_action,
          'pickupAfter', to_char(r.pickup_after, 'HH24:MI'),
          'returnBefore', to_char(r.return_before, 'HH24:MI'),
          'percent', r.percent,
          'weekdays', to_jsonb(r.weekdays),
          'from', r.valid_from::text,
          'to', r.valid_to::text,
          'applyWhen', r.apply_when,
          'stack', r.stack
        ) order by r.sort_order asc
      ),
      '[]'::jsonb
    )
      into v_rules
      from public.pricing_rules r
     where r.ruleset_id = v_ruleset_id and r.retired_at is null;
  end if;

  v_pickup_day := coalesce(p_client_bd ->> 'pickupDay', current_date::text);
  return jsonb_build_object(
    'base', v_base,
    'rules', v_rules,
    'pickupDay', v_pickup_day
  )
  || case when p_client_bd ? 'pickupTime' then jsonb_build_object('pickupTime', p_client_bd ->> 'pickupTime') else '{}'::jsonb end
  || case when p_client_bd ? 'returnTime' then jsonb_build_object('returnTime', p_client_bd ->> 'returnTime') else '{}'::jsonb end;
end;
$$;

revoke all on function public.resolve_product_o88_breakdown(uuid, jsonb) from public, anon;
grant execute on function public.resolve_product_o88_breakdown(uuid, jsonb) to authenticated, service_role;

create or replace function public.compute_authoritative_line_total(
  p_rate          numeric,
  p_qty           integer,
  p_days          integer,
  p_discount      numeric,
  p_is_consumable boolean,
  p_is_included   boolean,
  p_breakdown     jsonb
)
returns numeric
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_qty        integer := greatest(1, coalesce(p_qty, 1));
  v_days       integer := greatest(1, coalesce(p_days, 1));
  v_discount   numeric := coalesce(p_discount, 0);
  v_quote      jsonb;
  v_unit_rs    numeric;
begin
  if coalesce(p_is_included, false) then
    return 0;
  end if;

  if p_breakdown is not null and jsonb_typeof(p_breakdown) = 'object' and p_breakdown ? 'base' then
    v_quote := public.pricing_quote_unit_price(
      p_breakdown -> 'base',
      coalesce(p_breakdown -> 'rules', '[]'::jsonb),
      (p_breakdown ->> 'pickupDay')::date,
      v_days,
      p_breakdown ->> 'pickupTime',
      p_breakdown ->> 'returnTime'
    );
    v_unit_rs := round(((v_quote ->> 'unitTotalPaisa')::numeric / 100.0), 2);
    return greatest(0, round(v_unit_rs * v_qty, 2) - v_discount);
  end if;

  if coalesce(p_is_consumable, false) then
    return greatest(0, round(v_qty * coalesce(p_rate, 0), 2) - v_discount);
  end if;

  return greatest(0, round(v_qty * v_days * coalesce(p_rate, 0), 2) - v_discount);
end;
$$;

revoke all on function public.compute_authoritative_line_total(numeric, integer, integer, numeric, boolean, boolean, jsonb) from public, anon;
grant execute on function public.compute_authoritative_line_total(numeric, integer, integer, numeric, boolean, boolean, jsonb) to authenticated, service_role;

create or replace function public.enforce_booking_line_o88_insert()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_is_included   boolean := coalesce(NEW.is_included, false) or NEW.parent_line_id is not null;
  v_is_consumable boolean := false;
  v_computed      numeric;
  v_naive_total   numeric;
  v_quote         jsonb;
begin
  if current_user not in ('authenticated', 'anon') and public.auth_user_id() is null then
    return NEW;
  end if;

  -- Validate included/parent_line_id integrity (no free-line spoofing)
  if NEW.parent_line_id is not null then
    if not exists (
      select 1 from public.booking_lines pl
       where pl.id = NEW.parent_line_id
         and pl.booking_id = NEW.booking_id
         and pl.line_type = 'Bundle'
         and pl.voided_at is null
    ) then
      raise exception 'GATE:gate.pricing.invalid_included_line|Included line parent must be an active Bundle line on the same booking.'
        using errcode = '22023';
    end if;
  elsif coalesce(NEW.is_included, false) and NEW.bundle_id is null and NEW.line_type <> 'Bundle' then
    if not exists (
      select 1 from public.booking_lines pl
       where pl.booking_id = NEW.booking_id
         and pl.line_type = 'Bundle'
         and pl.voided_at is null
    ) then
      raise exception 'GATE:gate.pricing.invalid_included_line|is_included requires a valid parent Bundle line.'
        using errcode = '22023';
    end if;
  end if;

  -- Money-blind callers cannot supply O-88 pricing payloads (preserve non-O88 system metadata like is_consumable)
  if not coalesce(public.auth_can_view_money(), false) and NEW.price_breakdown is not null and jsonb_typeof(NEW.price_breakdown) = 'object' then
    NEW.price_breakdown := nullif(NEW.price_breakdown - 'base' - 'rules' - 'unitTotalPaisa' - 'chargedDays', '{}'::jsonb);
  end if;

  if NEW.product_id is not null then
    select (p.tracking_mode = 'Consumable') into v_is_consumable
      from public.products p where p.id = NEW.product_id;
    v_is_consumable := coalesce(v_is_consumable, false);

    if not coalesce(NEW.rate_overridden, false) then
      NEW.price_breakdown := public.resolve_product_o88_breakdown(NEW.product_id, NEW.price_breakdown);
    else
      NEW.price_breakdown := null;
    end if;
  end if;

  v_computed := public.compute_authoritative_line_total(
    NEW.rate,
    NEW.qty,
    NEW.days,
    NEW.discount_amount,
    v_is_consumable,
    v_is_included,
    NEW.price_breakdown
  );

  v_naive_total := greatest(0,
    round(
      greatest(1, coalesce(NEW.qty, 1))
      * (case when v_is_consumable then 1 else greatest(1, coalesce(NEW.days, 1)) end)
      * coalesce(NEW.rate, 0),
      2
    ) - coalesce(NEW.discount_amount, 0)
  );

  if not v_is_included
     and NEW.line_total is not null
     and abs(NEW.line_total - v_computed) > 0.01
     and not (
       NEW.price_breakdown is not null
       and jsonb_typeof(NEW.price_breakdown) = 'object'
       and NEW.price_breakdown ? 'base'
       and abs(NEW.line_total - v_naive_total) <= 0.01
     ) then
    raise exception 'GATE:gate.pricing.manipulated_total|Client-supplied line total (%) does not match server-calculated total (%).',
      NEW.line_total, v_computed
      using errcode = '22023';
  end if;

  NEW.line_total := v_computed;

  if not v_is_included
     and NEW.price_breakdown is not null
     and jsonb_typeof(NEW.price_breakdown) = 'object'
     and NEW.price_breakdown ? 'base' then
    v_quote := public.pricing_quote_unit_price(
      NEW.price_breakdown -> 'base',
      coalesce(NEW.price_breakdown -> 'rules', '[]'::jsonb),
      (NEW.price_breakdown ->> 'pickupDay')::date,
      greatest(1, coalesce(NEW.days, 1)),
      NEW.price_breakdown ->> 'pickupTime',
      NEW.price_breakdown ->> 'returnTime'
    );
    NEW.price_breakdown := NEW.price_breakdown || jsonb_build_object(
      'unitTotalPaisa', (v_quote -> 'unitTotalPaisa'),
      'chargedDays', (v_quote -> 'chargedDays')
    );
  end if;

  return NEW;
end;
$$;

revoke all on function public.enforce_booking_line_o88_insert() from public, anon, authenticated;

drop trigger if exists trg_zz_booking_line_o88_authoritative on public.booking_lines;
create trigger trg_zz_booking_line_o88_authoritative
  before insert on public.booking_lines
  for each row execute function public.enforce_booking_line_o88_insert();

create or replace function public.booking_line_total_follows_edits()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_is_authenticated boolean := (current_user in ('authenticated', 'anon') or public.auth_user_id() is not null);
  v_is_consumable    boolean := false;
  v_is_included      boolean := coalesce(new.is_included, false) or new.parent_line_id is not null;
  v_computed         numeric;
  v_quote            jsonb;
begin
  if not v_is_authenticated then
    if old.line_total is null or new.line_total is distinct from old.line_total then
      return new;
    end if;
  else
    if new.parent_line_id is not null then
      if not exists (
        select 1 from public.booking_lines pl
         where pl.id = new.parent_line_id
           and pl.booking_id = new.booking_id
           and pl.line_type = 'Bundle'
           and pl.voided_at is null
      ) then
        raise exception 'GATE:gate.pricing.invalid_included_line|Included line parent must be an active Bundle line on the same booking.'
          using errcode = '22023';
      end if;
    elsif coalesce(new.is_included, false) and new.bundle_id is null and new.line_type <> 'Bundle' then
      if not exists (
        select 1 from public.booking_lines pl
         where pl.booking_id = new.booking_id
           and pl.line_type = 'Bundle'
           and pl.voided_at is null
      ) then
        raise exception 'GATE:gate.pricing.invalid_included_line|is_included requires a valid parent Bundle line.'
          using errcode = '22023';
      end if;
    end if;

    if not coalesce(public.auth_can_view_money(), false) and new.price_breakdown is not null and jsonb_typeof(new.price_breakdown) = 'object' then
      new.price_breakdown := nullif(new.price_breakdown - 'base' - 'rules' - 'unitTotalPaisa' - 'chargedDays', '{}'::jsonb);
    end if;
  end if;

  if new.product_id is not null then
    select (p.tracking_mode = 'Consumable') into v_is_consumable
      from public.products p where p.id = new.product_id;
    v_is_consumable := coalesce(v_is_consumable, false);
  end if;

  if v_is_authenticated and new.line_total is distinct from old.line_total then
    v_computed := public.compute_authoritative_line_total(
      new.rate,
      new.qty,
      new.days,
      new.discount_amount,
      v_is_consumable,
      v_is_included,
      new.price_breakdown
    );
    if abs(new.line_total - v_computed) > 0.01 then
      raise exception 'GATE:gate.pricing.manipulated_total|Client-supplied line total (%) does not match server-calculated total (%).',
        new.line_total, v_computed
        using errcode = '22023';
    end if;
    new.line_total := v_computed;
    return new;
  end if;

  if new.qty is not distinct from old.qty
     and new.days is not distinct from old.days
     and new.rate is not distinct from old.rate
     and new.discount_amount is not distinct from old.discount_amount
     and new.is_included is not distinct from old.is_included
     and new.parent_line_id is not distinct from old.parent_line_id
     and new.price_breakdown is not distinct from old.price_breakdown then
    return new;
  end if;

  if v_is_included then
    new.line_total := 0;
    return new;
  end if;

  -- O-88 structured pricing: recompute via pricing_quote_unit_price when price_breakdown carries 'base'
  if new.price_breakdown is not null
     and jsonb_typeof(new.price_breakdown) = 'object'
     and new.price_breakdown ? 'base'
     and new.rate is not distinct from old.rate then
    new.line_total := public.compute_authoritative_line_total(
      new.rate,
      new.qty,
      new.days,
      new.discount_amount,
      v_is_consumable,
      v_is_included,
      new.price_breakdown
    );
    v_quote := public.pricing_quote_unit_price(
      new.price_breakdown -> 'base',
      coalesce(new.price_breakdown -> 'rules', '[]'::jsonb),
      (new.price_breakdown ->> 'pickupDay')::date,
      greatest(1, coalesce(new.days, 1)),
      new.price_breakdown ->> 'pickupTime',
      new.price_breakdown ->> 'returnTime'
    );
    new.price_breakdown := new.price_breakdown || jsonb_build_object(
      'unitTotalPaisa', (v_quote -> 'unitTotalPaisa'),
      'chargedDays', (v_quote -> 'chargedDays')
    );
    return new;
  end if;

  if old.price_breakdown is not null
     and new.days is not distinct from old.days
     and new.rate is not distinct from old.rate
     and new.discount_amount is not distinct from old.discount_amount then
    new.line_total := round(old.line_total * greatest(1, coalesce(new.qty, 1)) / greatest(1, coalesce(old.qty, 1)), 2);
  else
    new.line_total := greatest(0,
      greatest(1, coalesce(new.qty, 1))
      * (case when v_is_consumable then 1 else greatest(1, coalesce(new.days, 1)) end)
      * coalesce(new.rate, 0)
      - coalesce(new.discount_amount, 0));
    new.price_breakdown := null;
  end if;
  return new;
end;
$$;

revoke all on function public.booking_line_total_follows_edits() from public, anon, authenticated;

commit;
