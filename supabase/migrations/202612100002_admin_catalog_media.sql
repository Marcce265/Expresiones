create or replace function public.admin_get_catalog_v1(family_slug text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  document jsonb;
begin
  if not public.can_admin_write() then
    raise exception using errcode = '42501', message = 'Se requiere una sesión administrativa AAL2.';
  end if;

  select jsonb_build_object(
    'version', (select version from public.catalog_metadata where id = 'public'),
    'categories', coalesce((select jsonb_agg(jsonb_build_object(
      'id', c.slug, 'name', c.name, 'active', c.active
    ) order by c.sort_order, c.name, c.slug) from public.categories c), '[]'::jsonb),
    'items', case when family_slug is null then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', f.slug, 'name', f.name, 'category', c.slug, 'sku', f.sku,
        'price', f.base_price, 'unitLabel', f.sale_unit,
        'image', coalesce(f.cover_thumb_path, f.cover_path, f.cover_detail_path),
        'description', f.description, 'merged', f.attributes ? 'mergedInto', 'active', f.active, 'stockStatus', f.stock_status,
        'variants', coalesce((select jsonb_agg(jsonb_build_object(
          'name', v.name, 'sku', v.sku
        ) order by v.sort_order, v.slug) from public.variants v where v.family_id = f.id), '[]'::jsonb)
      ) order by f.sort_order, f.name, f.slug)
      from public.families f join public.categories c on c.id = f.category_id
    ), '[]'::jsonb) else '[]'::jsonb end,
    'editor', case when family_slug is null then null else (
      select jsonb_build_object(
        'id', f.slug, 'name', f.name, 'category', c.slug, 'sku', f.sku,
        'description', f.description, 'unitLabel', f.sale_unit,
        'image', coalesce(f.cover_detail_path, f.cover_path, f.cover_thumb_path), 'basePrice', f.base_price,
        'startingAt', f.starting_at, 'priceIsEstimate', f.price_is_reference,
        'stock', f.stock_count, 'stockStatus', f.stock_status, 'isActive', f.active,
        'isFeatured', f.featured, 'leadDays', f.prep_days, 'productionPoints', f.production_points,
        'tags', f.tags, 'attributes', f.attributes,
        'priceTiers', coalesce((select jsonb_agg(jsonb_build_object(
          'minQuantity', t.min_qty, 'unitPrice', t.unit_price, 'label', t.label
        ) order by t.min_qty) from public.family_price_tiers t where t.family_id = f.id), '[]'::jsonb),
        'variants', coalesce((select jsonb_agg(jsonb_build_object(
          'id', v.slug, 'reference', v.id, 'name', v.name, 'sku', v.sku, 'colorHex', v.color_hex,
          'image', coalesce(v.thumb_path, v.image_path, v.detail_path),
          'priceOverride', v.base_price, 'priceIsEstimate', v.price_is_reference,
          'stock', v.stock_count, 'stockStatus', v.stock_status, 'isActive', v.active,
          'leadDays', v.prep_days, 'productionPoints', v.production_points, 'attributes', v.attributes,
          'priceTiers', coalesce((select jsonb_agg(jsonb_build_object(
            'minQuantity', t.min_qty, 'unitPrice', t.unit_price, 'label', t.label
          ) order by t.min_qty) from public.variant_price_tiers t where t.variant_id = v.id), '[]'::jsonb)
        ) order by v.sort_order, v.slug) from public.variants v where v.family_id = f.id), '[]'::jsonb)
      ) from public.families f join public.categories c on c.id = f.category_id
      where f.slug = family_slug
    ) end
  ) into document;
  return document;
end;
$$;
