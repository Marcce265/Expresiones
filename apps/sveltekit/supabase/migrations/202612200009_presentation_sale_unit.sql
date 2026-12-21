-- Cada precio (presentación) de un producto puede indicar por qué se vende: paquete, kilo,
-- unidad, rollo… NULL = paquete (comportamiento anterior). El precio sigue siendo el de esa
-- presentación completa; la cotización verificada no cambia (agrupa por la etiqueta).

alter table public.family_presentations add column if not exists sale_unit text;
alter table public.family_presentations drop constraint if exists family_presentations_sale_unit_length;
alter table public.family_presentations add constraint family_presentations_sale_unit_length
  check (sale_unit is null or (char_length(btrim(sale_unit)) between 1 and 40 and sale_unit !~ '[<>{}]'));

-- Las presentaciones de 1 kg existentes se venden por kilo.
update public.family_presentations set sale_unit = 'KILO'
 where sale_unit is null and (key = 'kilo' or lower(coalesce(content_unit, '')) in ('kg', 'kilo', 'kilos'));

-- Guardado del admin: acepta «saleUnit» en cada presentación. Parche verificado sobre la función vigente.
do $mig$
declare
  d text := pg_get_functiondef('app_private.admin_save_catalog_family'::regproc);
  pairs text[][] := array[
    array['jsonb_build_array(p.key, p.label, p.content_quantity, p.content_unit, p.price, p.active)',
          'jsonb_build_array(p.key, p.label, p.content_quantity, p.content_unit, p.price, p.active, p.sale_unit)'],
    array[E'coalesce((x ->> ''isActive'')::boolean, true)) order by o)',
          E'coalesce((x ->> ''isActive'')::boolean, true), nullif(btrim(coalesce(x ->> ''saleUnit'', '''')), '''')) order by o)'],
    array['(family_id, key, label, content_quantity, content_unit, price, active, sort_order)',
          '(family_id, key, label, content_quantity, content_unit, price, active, sort_order, sale_unit)'],
    array[E'coalesce((v_item ->> ''isActive'')::boolean, true), v_index);',
          E'coalesce((v_item ->> ''isActive'')::boolean, true), v_index,\n              nullif(btrim(coalesce(v_item ->> ''saleUnit'', '''')), ''''));']
  ];
  i int;
begin
  if position('p.active, p.sale_unit)' in d) > 0 then return; end if;
  for i in 1 .. array_length(pairs, 1) loop
    if position(pairs[i][1] in d) = 0 then
      raise exception 'No se encontró el fragmento % de admin_save_catalog_family', i;
    end if;
    d := replace(d, pairs[i][1], pairs[i][2]);
  end loop;
  execute d;
end;
$mig$;
