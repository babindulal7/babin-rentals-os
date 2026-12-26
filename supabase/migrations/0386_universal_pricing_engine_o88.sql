-- 0386_universal_pricing_engine_o88.sql - 25 Dec 2026
-- UAT-02 Phase D2 (O-88 / R-1225.12): Universal Server-Side Pricing Engine.
--
-- Ports `src/lib/pricingStructures.ts` (`structureTotal`, `quoteUnitPrice`) into
-- deterministic PostgreSQL functions using exact numeric intermediate math and
-- single whole-rupee half-up rounding at the end (`roundHalfUp(exact / 100) * 100`).
--
-- Money-blind hygiene (Law 6): `pricing_quote_booking_line` masks all money
-- fields (`null`) when `not auth_can_view_money()`.
--
-- Revert: supabase/rollbacks/0386_revert.sql.
-- NOT APPLIED to staging or live Supabase (N-5).

begin;

create or replace function public.pricing_structure_total(
  p_structure    jsonb,
  p_charged_days integer
)
returns bigint
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_tiles       jsonb;
  v_tile        record;
  v_last_days   integer := 0;
  v_last_price  bigint := 0;
  v_extra_day   bigint;
begin
  if p_charged_days is null or p_charged_days < 1 or p_structure is null then
    return 0;
  end if;

  v_tiles := p_structure -> 'tiles';
  if v_tiles is null or jsonb_typeof(v_tiles) <> 'array' or jsonb_array_length(v_tiles) = 0 then
    return 0;
  end if;

  for v_tile in
    select (elem ->> 'days')::integer as days,
           (elem ->> 'pricePaisa')::bigint as price_paisa
      from jsonb_array_elements(v_tiles) as elem
     order by (elem ->> 'days')::integer asc
  loop
    if v_tile.days >= p_charged_days then
      return v_tile.price_paisa;
    end if;
    v_last_days := v_tile.days;
    v_last_price := v_tile.price_paisa;
  end loop;

  v_extra_day := coalesce((p_structure ->> 'extraDayPaisa')::bigint, 0);
  return v_last_price + v_extra_day * (p_charged_days - v_last_days);
end;
$$;

revoke all on function public.pricing_structure_total(jsonb, integer) from public, anon;
grant execute on function public.pricing_structure_total(jsonb, integer) to authenticated;

create or replace function public.pricing_quote_unit_price(
  p_base        jsonb,
  p_rules       jsonb,
  p_pickup_day  date,
  p_days        integer,
  p_pickup_time text default null,
  p_return_time text default null
)
returns jsonb
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_days          integer := greatest(1, coalesce(p_days, 1));
  v_charged       date[];
  v_rule          jsonb;
  v_kind          text;
  v_action        text;
  v_pickup_after  text;
  v_return_before text;
  v_method        text;
  v_base_total    bigint := 0;
  v_len           integer;
  v_orig          numeric[];
  v_curr          numeric[];
  v_hit           boolean[];
  v_applies       boolean[];
  v_apply_when    text;
  v_stack         boolean;
  v_percent       numeric;
  v_from_day      date;
  v_to_day        date;
  v_weekdays      integer[];
  v_dow           integer;
  v_all_true      boolean;
  v_any_true      boolean;
  v_delta         numeric;
  v_exact         numeric := 0;
  v_unit_paisa    bigint;
  i               integer;
begin
  -- Build initial list of operational dates [pickup_day .. pickup_day + v_days - 1]
  select array_agg((p_pickup_day + g)::date order by g)
    into v_charged
    from generate_series(0, v_days - 1) as g;

  -- 1. Charge-period rules (skip_pickup_day / skip_return_day), never below 1 day
  if p_rules is not null and jsonb_typeof(p_rules) = 'array' then
    for v_rule in select * from jsonb_array_elements(p_rules) loop
      v_kind := v_rule ->> 'kind';
      if v_kind <> 'charge' then
        continue;
      end if;
      v_action := v_rule ->> 'action';
      if v_action = 'skip_pickup_day' then
        v_pickup_after := v_rule ->> 'pickupAfter';
        if v_pickup_after is not null then
          if p_pickup_time is null or p_pickup_time = '' or p_pickup_time < v_pickup_after then
            continue;
          end if;
        end if;
        if array_length(v_charged, 1) > 1 then
          v_charged := v_charged[2:array_length(v_charged, 1)];
        end if;
      elsif v_action = 'skip_return_day' then
        v_return_before := v_rule ->> 'returnBefore';
        if v_return_before is not null then
          if p_return_time is null or p_return_time = '' or p_return_time >= v_return_before then
            continue;
          end if;
        end if;
        if array_length(v_charged, 1) > 1 then
          v_charged := v_charged[1:array_length(v_charged, 1) - 1];
        end if;
      end if;
    end loop;
  end if;

  v_len := coalesce(array_length(v_charged, 1), 1);

  -- 2. Base total in paisa
  v_method := p_base ->> 'method';
  if v_method = 'flat' then
    v_base_total := (p_base ->> 'perDayPaisa')::bigint * v_len;
  elsif v_method = 'fixed' then
    v_base_total := (p_base ->> 'pricePaisa')::bigint;
  elsif v_method = 'structure' then
    v_base_total := public.pricing_structure_total(p_base -> 'structure', v_len);
  else
    raise exception 'GATE:gate.pricing.unknown_method|Unknown pricing method: %', coalesce(v_method, 'null');
  end if;

  v_orig := array_fill(v_base_total::numeric / v_len::numeric, array[v_len]);
  v_curr := v_orig;

  -- 3. Price rules, top to bottom
  if p_rules is not null and jsonb_typeof(p_rules) = 'array' then
    for v_rule in select * from jsonb_array_elements(p_rules) loop
      if (v_rule ->> 'kind') <> 'price' then
        continue;
      end if;
      v_percent := (v_rule ->> 'percent')::numeric;
      v_apply_when := coalesce(v_rule ->> 'applyWhen', 'overlaps');
      v_stack := coalesce((v_rule ->> 'stack')::boolean, false);
      v_from_day := nullif(v_rule ->> 'from', '')::date;
      v_to_day := nullif(v_rule ->> 'to', '')::date;

      if v_rule ? 'weekdays' and jsonb_typeof(v_rule -> 'weekdays') = 'array' and jsonb_array_length(v_rule -> 'weekdays') > 0 then
        select array_agg(elem::integer) into v_weekdays from jsonb_array_elements_text(v_rule -> 'weekdays') as elem;
      else
        v_weekdays := null;
      end if;

      v_hit := array_fill(false, array[v_len]);
      v_all_true := true;
      v_any_true := false;

      for i in 1..v_len loop
        v_dow := extract(dow from v_charged[i])::integer;
        if (v_weekdays is null or v_dow = any(v_weekdays))
           and (v_from_day is null or v_charged[i] >= v_from_day)
           and (v_to_day is null or v_charged[i] <= v_to_day) then
          v_hit[i] := true;
          v_any_true := true;
        else
          v_all_true := false;
        end if;
      end loop;

      if v_apply_when = 'fits_within' then
        v_applies := array_fill(v_all_true, array[v_len]);
      elsif v_apply_when = 'spans' then
        v_applies := array_fill(v_any_true, array[v_len]);
      else
        v_applies := v_hit;
      end if;

      for i in 1..v_len loop
        if not v_applies[i] then
          continue;
        end if;
        v_delta := (v_percent / 100.0) * (case when v_stack then v_curr[i] else v_orig[i] end);
        v_curr[i] := v_curr[i] + v_delta;
      end loop;
    end loop;
  end if;

  for i in 1..v_len loop
    v_exact := v_exact + v_curr[i];
  end loop;
  v_exact := greatest(0::numeric, v_exact);

  -- Whole-rupee half-up rounding at the end: roundHalfUp(exact / 100) * 100
  v_unit_paisa := floor((v_exact / 100.0) + 0.5)::bigint * 100;

  return jsonb_build_object(
    'originalDays', v_days,
    'chargedDays', v_len,
    'baseTotalPaisa', v_base_total,
    'unitTotalPaisa', v_unit_paisa
  );
end;
$$;

revoke all on function public.pricing_quote_unit_price(jsonb, jsonb, date, integer, text, text) from public, anon;
grant execute on function public.pricing_quote_unit_price(jsonb, jsonb, date, integer, text, text) to authenticated;

-- Money-blind safe wrapper for RPC callers (REG-UAT-17)
create or replace function public.pricing_quote_booking_line(
  p_base        jsonb,
  p_rules       jsonb,
  p_pickup_day  date,
  p_days        integer,
  p_quantity    integer default 1,
  p_pickup_time text default null,
  p_return_time text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_quote jsonb;
  v_qty   integer := greatest(1, coalesce(p_quantity, 1));
  v_unit  bigint;
begin
  if not coalesce(public.auth_is_staff(), false) then
    raise exception 'GATE:gate.pricing.staff_only|Staff session required.' using errcode = '42501';
  end if;

  v_quote := public.pricing_quote_unit_price(p_base, p_rules, p_pickup_day, p_days, p_pickup_time, p_return_time);
  if not coalesce(public.auth_can_view_money(), false) then
    return jsonb_build_object(
      'originalDays', (v_quote -> 'originalDays'),
      'chargedDays', (v_quote -> 'chargedDays'),
      'baseTotalPaisa', null,
      'unitTotalPaisa', null,
      'lineTotalPaisa', null
    );
  end if;

  v_unit := (v_quote ->> 'unitTotalPaisa')::bigint;
  return v_quote || jsonb_build_object('lineTotalPaisa', v_unit * v_qty);
end;
$$;

revoke all on function public.pricing_quote_booking_line(jsonb, jsonb, date, integer, integer, text, text) from public, anon;
grant execute on function public.pricing_quote_booking_line(jsonb, jsonb, date, integer, integer, text, text) to authenticated;

commit;
