-- El snapshot público incluye la unidad de cada precio (presentations[].sale_unit) y se sube
-- la versión del catálogo para que los navegadores con copia guardada lo descarguen de nuevo.
do $mig$
declare
  d text := pg_get_functiondef('public.get_storefront_snapshot'::regproc);
  a text := '''content_unit'', p.content_unit, ''price'', p.price)';
  b text := '''content_unit'', p.content_unit, ''price'', p.price, ''sale_unit'', p.sale_unit)';
begin
  if position('''sale_unit'', p.sale_unit' in d) > 0 then return; end if;
  if position(a in d) = 0 then
    raise exception 'No se encontró el fragmento de presentaciones en get_storefront_snapshot';
  end if;
  execute replace(d, a, b);
end;
$mig$;

update public.catalog_metadata set version = version + 1, updated_at = now() where id = 'public';
