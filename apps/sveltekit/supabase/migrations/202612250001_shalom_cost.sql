-- El transporte y embalaje de Shalom deja de estar escrito a mano en `price_quote`: se lee de
-- `availability.data.shalomCost` = {"price": 5, "bulkPrice": 7, "bulkFrom": 100}, que se cambia en Entregas.
-- Lo que falte o no sea válido usa el valor de siempre, así que aplicarla no cambia ningún total.
-- Mismas reglas que `src/lib/domain/shipping.ts`. Se puede ejecutar dos veces.
create or replace function app_private.shalom_cost_cents(p_units bigint)
returns bigint
language sql
stable
set search_path = ''
as $fn$
  with saved as (
    select (select a.data -> 'shalomCost' from public.availability a where a.id = 'public') as d
  ), numbers as (
    select
      case when jsonb_typeof(d -> 'price') = 'number' then (d ->> 'price')::numeric end as price,
      case when jsonb_typeof(d -> 'bulkPrice') = 'number' then (d ->> 'bulkPrice')::numeric end as bulk_price,
      case when jsonb_typeof(d -> 'bulkFrom') = 'number' then (d ->> 'bulkFrom')::numeric end as bulk_from
    from saved
  ), cost as (
    select
      case when price between 0 and 1000 then price else 5 end as price,
      case when bulk_price between 0 and 1000 then bulk_price else 7 end as bulk_price,
      case when bulk_from between 2 and 100000 and bulk_from = trunc(bulk_from) then bulk_from else 100 end as bulk_from
    from numbers
  )
  select case
    when p_units <= 0 then 0
    when p_units >= bulk_from then round(bulk_price * 100)
    else round(price * 100)
  end::bigint
  from cost;
$fn$;

revoke all on function app_private.shalom_cost_cents(bigint) from public, anon, authenticated;

do $mig$
declare
  d text := pg_get_functiondef('app_private.price_quote(jsonb, text)'::regprocedure);
  viejo constant text := 'v_shipping := case when v_units >= 100 then 700 else 500 end;';
begin
  if position('shalom_cost_cents' in d) > 0 then return; end if;
  if position(viejo in d) = 0 then
    raise exception 'No se encontró el transporte fijo en price_quote';
  end if;
  execute replace(d, viejo, 'v_shipping := app_private.shalom_cost_cents(v_units);');
end;
$mig$;
