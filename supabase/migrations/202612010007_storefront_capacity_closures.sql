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
  ), parsed as (
    select date_key, coalesce(override -> 'isClosed' = 'true'::jsonb, false) as is_closed,
      case when override ->> 'capacityPoints' ~ '^[0-9]{1,9}$'
        then (override ->> 'capacityPoints')::integer end as override_points,
      case when weekly ~ '^[0-9]{1,9}$' then weekly::integer else 0 end as weekly_points,
      case when reserved ~ '^[0-9]{1,9}$' then reserved::integer else 0 end as reserved_points
    from daily
  )
  select storefront_private.pick_fields(capacity, array[
    'timezone','horizonDays','deliveryWeekdays','pickupTimeSlots','pickupTimeSlotsByWeekday','weeklyCapacityPoints'
  ]) || jsonb_build_object(
    'availablePointsByDate', coalesce(
      jsonb_object_agg(date_key, case when is_closed then 0 else
        greatest(0, coalesce(override_points, weekly_points) - reserved_points) end)
        filter (where is_closed or override_points is not null or weekly_points > 0 and reserved_points > 0),
      '{}'::jsonb
    ),
    -- Reservations can exhaust a workday without closing it for orders with zero workload.
    'closedDates', coalesce(
      jsonb_agg(date_key order by date_key) filter (where is_closed or override_points = 0),
      '[]'::jsonb
    )
  )
  from parsed;
$$;
