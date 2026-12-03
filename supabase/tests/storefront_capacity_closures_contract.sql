begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

create temp table capacity_test_days as
  select ((now() at time zone 'America/Lima')::date + offset_days) as day, offset_days
  from generate_series(0, 7) offset_days;

-- Build week and exceptions relative to Lima's current date so the published projection
-- always includes the same scenarios, even when CI runs at midnight or in another zone.
update public.availability set data = data || jsonb_build_object(
  'timezone', 'America/Lima',
  'horizonDays', 6,
  'weeklyCapacityPoints', (
    select jsonb_object_agg(extract(isodow from day)::integer::text,
      case when offset_days in (2, 3, 4) then 0 else 8 end)
    from capacity_test_days where offset_days < 7
  ),
  'reservedPointsByDate', (
    select jsonb_object_agg(day::text, 9) from capacity_test_days where offset_days in (0, 2, 3)
  ),
  'overridesByDate', (
    select jsonb_object_agg(day::text, case offset_days
      when 1 then '{"isClosed":true,"capacityPoints":5,"reason":"detalle interno"}'::jsonb
      when 2 then '{"capacityPoints":9}'::jsonb
      when 4 then '{"reason":"detalle interno"}'::jsonb
      when 5 then '{"capacityPoints":0}'::jsonb
      when 6 then '{"capacityPoints":17}'::jsonb
      when 7 then '{"isClosed":true}'::jsonb
    end)
    from capacity_test_days where offset_days in (1, 2, 4, 5, 6, 7)
  ),
  'updatedAt', 'dato interno'
) where id = 'public';

set local role anon;
create temp table public_capacity as
  select public.get_public_storefront_snapshot_v1() -> 'capacity' as data;
reset role;

select is((select data -> 'closedDates' from public_capacity),
  (select jsonb_agg(day::text order by day) from capacity_test_days where offset_days in (1, 5)),
  'solo publica cierres y jornadas con capacidad excepcional cero dentro de la ventana');

select is((select data -> 'availablePointsByDate' ->> day::text
  from public_capacity cross join capacity_test_days where offset_days = 0), '0',
  'conserva el neto cero de un día habitual con reservas completas');

select is((select data -> 'availablePointsByDate' ->> day::text
  from public_capacity cross join capacity_test_days where offset_days = 1), '0',
  'prioriza un cierre explícito aunque el override declare puntos brutos');

select is((select data -> 'availablePointsByDate' ->> day::text
  from public_capacity cross join capacity_test_days where offset_days = 2), '0',
  'conserva un día semanal cerrado abierto por excepción y agotado por reservas');

select ok((select not (data -> 'availablePointsByDate' ? day::text)
  from public_capacity cross join capacity_test_days where offset_days = 3),
  'la reserva de un día semanal cerrado conserva el fallback de cero');

select ok((select not (data -> 'availablePointsByDate' ? day::text)
  from public_capacity cross join capacity_test_days where offset_days = 4),
  'una nota interna no cambia el fallback de un día semanal cerrado');

select is((select data -> 'availablePointsByDate' ->> day::text
  from public_capacity cross join capacity_test_days where offset_days = 6), '17',
  'el último día de la ventana conserva su capacidad excepcional');

select ok((select not (data -> 'availablePointsByDate' ? day::text)
  from public_capacity cross join capacity_test_days where offset_days = 7),
  'una excepción fuera de la ventana no se publica');

select ok((select not (data ?| array['updatedAt','reservedPointsByDate','overridesByDate'])
  and data::text not like '%detalle interno%' from public_capacity),
  'mantiene privados los metadatos, las reservas y los motivos de excepciones');

select * from finish();
rollback;
