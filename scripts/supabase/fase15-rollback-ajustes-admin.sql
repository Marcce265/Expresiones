drop function public.admin_list_audit_v1(bigint);
drop function public.admin_get_storefront_document_v1(text);
drop function storefront_private.validate_document(text,jsonb);
alter function storefront_private.validate_baseline_document(text,jsonb) rename to validate_document;
drop function storefront_private.disjoint_pickup_slots(jsonb);
drop function storefront_private.settings_projection(jsonb);
alter function storefront_private.settings_base_projection(jsonb) rename to settings_projection;
drop function storefront_private.capacity_projection(jsonb);
alter function storefront_private.capacity_base_projection(jsonb) rename to capacity_projection;

create or replace function public.admin_save_storefront_document_v1(expected_version bigint, target text, payload jsonb)
returns bigint language plpgsql security definer set search_path = ''
as $$
begin
  perform storefront_private.lock_version(expected_version);
  if target is null or target not in ('settings', 'capacity') then
    raise exception using errcode = '22023', message = 'Documento desconocido.';
  end if;
  perform storefront_private.validate_document(target, payload);
  if target = 'settings' then
    update public.site_settings set data = payload where id = 'public';
  else
    update public.availability set data = payload where id = 'public';
  end if;
  if not found then raise exception 'Documento público ausente.'; end if;
  return (select version from public.catalog_metadata where id = 'public');
end;
$$;

create or replace function public.get_public_storefront_snapshot_v1()
returns jsonb language sql stable security definer set search_path = ''
as $$
  with categories as materialized (
    select id, slug, name, kind, description, sort_order from public.categories where active
  ), families as materialized (
    select f.id, f.slug, f.category_id, f.kind, f.name, f.description, f.sku, f.sale_unit, f.base_price,
      f.starting_at, f.price_is_reference, f.stock_count, f.stock_status, f.prep_days, f.production_points,
      f.tags, storefront_private.catalog_attributes(f.attributes, false) as attributes, f.cover_path, f.cover_thumb_path, f.cover_detail_path, f.featured, f.sort_order
    from public.families f join categories c on c.id = f.category_id where f.active
  ), variants as materialized (
    select v.id, v.family_id, v.slug, v.name, v.sku, v.color_hex, v.base_price, v.price_is_reference,
      v.stock_count, v.stock_status, v.prep_days, v.production_points, v.image_path, v.thumb_path,
      v.detail_path, storefront_private.catalog_attributes(v.attributes, true) as attributes, v.sort_order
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
