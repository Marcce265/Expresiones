create or replace function public.get_public_storefront_snapshot_v1()
returns jsonb language sql stable security definer set search_path = ''
as $$
  with categories as materialized (
    select id, slug, name, kind, description, sort_order from public.categories where active
  ), families as materialized (
    select f.id, f.slug, f.category_id, f.kind, f.name, f.description, f.sku, f.sale_unit, f.base_price,
      f.starting_at, f.price_is_reference, f.stock_count, f.stock_status, f.prep_days, f.production_points,
      f.tags, f.cover_path, f.cover_thumb_path, f.cover_detail_path, f.featured, f.sort_order
    from public.families f join categories c on c.id = f.category_id where f.active
  ), variants as materialized (
    select v.id, v.family_id, v.slug, v.name, v.sku, v.color_hex, v.base_price, v.price_is_reference,
      v.stock_count, v.stock_status, v.prep_days, v.production_points, v.image_path, v.thumb_path,
      v.detail_path, v.sort_order
    from public.variants v join families f on f.id = v.family_id where v.active
  )
  select jsonb_build_object(
    'schemaVersion', 1,
    'contentVersion', (select version from public.catalog_metadata where id = 'public'),
    'categories', coalesce((select jsonb_agg(to_jsonb(c) order by sort_order, slug) from categories c), '[]'),
    'families', coalesce((select jsonb_agg(to_jsonb(f) order by sort_order, slug) from families f), '[]'),
    'variants', coalesce((select jsonb_agg(to_jsonb(v) order by family_id, sort_order, slug) from variants v), '[]'),
    'familyPriceTiers', coalesce((select jsonb_agg(
      jsonb_build_object('family_id', t.family_id, 'min_qty', t.min_qty, 'unit_price', t.unit_price, 'label', t.label)
      order by t.family_id, t.min_qty) from public.family_price_tiers t join families f on f.id = t.family_id), '[]'),
    'variantPriceTiers', coalesce((select jsonb_agg(
      jsonb_build_object('variant_id', t.variant_id, 'min_qty', t.min_qty, 'unit_price', t.unit_price, 'label', t.label)
      order by t.variant_id, t.min_qty) from public.variant_price_tiers t join variants v on v.id = t.variant_id), '[]'),
    'settings', storefront_private.settings_projection((select data from public.site_settings where id = 'public')),
    'capacity', storefront_private.capacity_projection((select data from public.availability where id = 'public'))
  );
$$;

drop function storefront_private.catalog_attributes(jsonb, boolean);
