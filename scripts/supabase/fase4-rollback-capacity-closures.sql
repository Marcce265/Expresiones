-- Restores the capacity projection from 202612010002_storefront_snapshot.sql.
create or replace function storefront_private.capacity_projection(capacity jsonb)
returns jsonb language sql stable set search_path = ''
as $$
  with days as (
    select ((now() at time zone 'America/Lima')::date + offset_days) as day
    from generate_series(0, case when capacity ->> 'horizonDays' ~ '^[0-9]{1,3}$'
      then least((capacity ->> 'horizonDays')::integer, 365) else 120 end) offset_days
  ), daily as (
    select day::text as date_key,
      capacity -> 'overridesByDate' -> day::text as override,
      capacity -> 'reservedPointsByDate' ->> day::text as reserved,
      capacity -> 'weeklyCapacityPoints' ->> extract(isodow from day)::integer::text as weekly
    from days
  )
  select storefront_private.pick_fields(capacity, array[
    'timezone','horizonDays','deliveryWeekdays','pickupTimeSlots','pickupTimeSlotsByWeekday','weeklyCapacityPoints'
  ]) || jsonb_build_object('availablePointsByDate', coalesce((
    select jsonb_object_agg(date_key, case when override -> 'isClosed' = 'true'::jsonb then 0 else greatest(0,
      coalesce(case when override ->> 'capacityPoints' ~ '^[0-9]{1,9}$' then (override ->> 'capacityPoints')::integer end,
        case when weekly ~ '^[0-9]{1,9}$' then weekly::integer end, 0)
      - coalesce(case when reserved ~ '^[0-9]{1,9}$' then reserved::integer end, 0)) end)
    from daily where override is not null or reserved is not null
  ), '{}'::jsonb));
$$;
