-- Run only in the synthetic staging project, after fase6-staging.sql.
begin;
insert into public.variants (family_id, slug, name, sku, base_price, stock_status, stock_count, active, sort_order)
select f.id, v.slug, v.name, v.sku, v.price, 'in_stock', 50, v.active, v.position
from public.families f
cross join (values
  ('marfil', 'Marfil', 'FASE8-MARFIL', 9.50, true, 0),
  ('vinotinto', 'Vinotinto', 'FASE8-VINO', 12.50, true, 1),
  ('retirado-qa', 'Retirado QA', 'FASE8-RETIRADO', 99.00, false, 2)
) v(slug, name, sku, price, active, position)
where f.slug = 'fase6-muestra-catalogo' and f.sku = 'FASE6-QA'
on conflict (family_id, slug) do nothing;

insert into public.variant_price_tiers (variant_id, min_qty, unit_price, label)
select v.id, 12, 10.75, 'Docena'
from public.variants v join public.families f on f.id = v.family_id
where f.slug = 'fase6-muestra-catalogo' and f.sku = 'FASE6-QA' and v.sku = 'FASE8-VINO'
on conflict (variant_id, min_qty) do nothing;
commit;
