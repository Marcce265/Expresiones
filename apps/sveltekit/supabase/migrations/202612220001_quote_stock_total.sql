-- El stock de una cotización se compara con la suma de todas las líneas que lo comparten,
-- no línea por línea: repetir un producto ya no permite pedir más de lo disponible.
-- Con stock propio cuenta la variante; si no lo tiene, cuenta la familia completa.
-- Se parte de la función instalada para conservar el resto intacto (se puede ejecutar dos veces).
do $mig$
declare
  d text := pg_get_functiondef('app_private.price_quote(jsonb, text)'::regprocedure);
  pairs text[][] := array[
    array[E'  v_customization text;\nbegin',
          E'  v_customization text;\n  v_stock_key text;\n  v_stock_used jsonb := ''{}''::jsonb;\nbegin'],
    array[E'    if coalesce(var.stock_count, fam.stock_count) is not null and coalesce(var.stock_count, fam.stock_count) < v_qty then',
          E'    v_stock_key := case when var.stock_count is not null then var.id::text else fam.id::text end;\n    v_stock_used := jsonb_set(v_stock_used, array[v_stock_key], to_jsonb(coalesce((v_stock_used ->> v_stock_key)::integer, 0) + v_qty));\n    if coalesce(var.stock_count, fam.stock_count) is not null and coalesce(var.stock_count, fam.stock_count) < (v_stock_used ->> v_stock_key)::integer then']
  ];
  i int;
begin
  if position('v_stock_used' in d) > 0 then return; end if;
  for i in 1 .. array_length(pairs, 1) loop
    if position(pairs[i][1] in d) = 0 then
      raise exception 'No se encontró el fragmento % de price_quote', i;
    end if;
    d := replace(d, pairs[i][1], pairs[i][2]);
  end loop;
  execute d;
end;
$mig$;
