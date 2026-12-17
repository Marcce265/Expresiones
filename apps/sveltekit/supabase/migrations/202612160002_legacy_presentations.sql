-- Convierte la codificación heredada de Flutter (PR 29, main 0122ca1) en filas
-- genéricas de public.family_presentations. Es idempotente: se puede volver a
-- ejecutar después de reimportar el catálogo sin duplicar presentaciones.
--
-- Reglas de origen (lib/models/sale_presentations.dart):
--   * largeBag  → paquete grande de 1800 unidades (por defecto S/ 30.00).
--   * kiloPrice → presentación de 1 kg (por defecto base_price).
--   * packRates → filas "cantidad:precio" con precio del paquete completo.
--   * unitRates → formato antiguo por pieza: precio = round(valor × cantidad, 2).
--   * Sin packRates ni unitRates → claves packPrice_* o valores iniciales.
--   * En perlas se ignora la fila 1800 de packRates (la cubre largeBag).
-- El precio nunca se divide entre las piezas del paquete.

create or replace function public.import_legacy_presentations()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  f record;
  is_wire boolean;
  unit text;
  rates text;
  legacy_unit_rates boolean;
  rec text;
  qty integer;
  price numeric(12,2);
  n integer := 0;
  pos integer;
begin
  for f in
    select * from public.families
    where slug in ('perlas-decorativas', 'alambre-floral')
       or attributes ?| array['largeBag', 'kiloPrice', 'packRates', 'unitRates']
  loop
    is_wire := f.slug = 'alambre-floral' or f.attributes ? 'kiloPrice';
    unit := case when is_wire then 'varillas' else 'unidades' end;
    delete from public.family_presentations where family_id = f.id;

    if is_wire then
      insert into public.family_presentations (family_id, key, label, content_quantity, content_unit, price, sort_order)
      values (f.id, 'kilo', '1 kg', null, 'kg',
              coalesce(nullif(f.attributes ->> 'kiloPrice', '')::numeric, f.base_price), 0);
    else
      insert into public.family_presentations (family_id, key, label, content_quantity, content_unit, price, sort_order)
      values (f.id, 'pack-1800', 'Paquete (1.800 unidades)', 1800, unit,
              coalesce(nullif(f.attributes ->> 'largeBag', '')::numeric, 30.00), 0);
    end if;
    n := n + 1;
    pos := 1;

    rates := coalesce(f.attributes ->> 'packRates', f.attributes ->> 'unitRates');
    legacy_unit_rates := not (f.attributes ? 'packRates');
    if rates is not null then
      foreach rec in array string_to_array(rates, ';') loop
        continue when rec !~ '^\s*\d+\s*:\s*\d+(\.\d+)?\s*$';
        qty := split_part(rec, ':', 1)::integer;
        price := split_part(rec, ':', 2)::numeric;
        continue when qty < 2 or price <= 0 or (not is_wire and qty = 1800);
        if legacy_unit_rates then
          price := round(price * qty, 2);
        end if;
        insert into public.family_presentations (family_id, key, label, content_quantity, content_unit, price, sort_order)
        values (f.id, 'pack-' || qty, 'Paquete (' || qty || ' ' || unit || ')', qty, unit, price, qty)
        on conflict (family_id, key) do update set price = excluded.price;
        n := n + 1;
        pos := pos + 1;
      end loop;
    else
      for qty, price in
        select q, coalesce(nullif(f.attributes ->> ('packPrice_' || k), '')::numeric, d)
        from (values
          (50, 'medio-ciento', 4.00, true), (100, 'ciento', 7.00, true),
          (100, '100', 2.50, false), (200, '200', 4.50, false), (300, '300', 6.00, false)
        ) as defaults(q, k, d, wire)
        where defaults.wire = is_wire
      loop
        insert into public.family_presentations (family_id, key, label, content_quantity, content_unit, price, sort_order)
        values (f.id, 'pack-' || qty, 'Paquete (' || qty || ' ' || unit || ')', qty, unit, price, qty);
        n := n + 1;
      end loop;
    end if;

    -- La ficha pública de Flutter oculta este sufijo; la cantidad ya figura en
    -- cada presentación. El texto original permanece en producción y respaldo.
    update public.families
    set description = regexp_replace(description, ' POR PQT \(1800 PERLAS\)$', '', 'i'),
        sale_unit = 'PAQUETE'
    where id = f.id;
  end loop;
  return n;
end;
$$;

revoke all on function public.import_legacy_presentations() from public, anon, authenticated;

select public.import_legacy_presentations();
