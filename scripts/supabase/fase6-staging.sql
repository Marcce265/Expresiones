-- Apply only to the synthetic staging project.
insert into public.families (slug, category_id, kind, name, description, sku, sale_unit,
  base_price, stock_status, tags, cover_path, cover_thumb_path, cover_detail_path, featured, sort_order)
select 'fase6-muestra-catalogo', id, 'material', 'Cinta de prueba del catálogo', 'Muestra sintética de staging',
  'FASE6-QA', 'rollo', 9.50, 'in_stock', array['muestra', 'cinta'],
  'products/fase6-qa/2026120301-detalle.webp',
  'products/fase6-qa/2026120301-miniatura.webp',
  'products/fase6-qa/2026120301-detalle.webp',
  true, 0
from public.categories where slug = 'materials'
on conflict (slug) do nothing;
