create function public.admin_get_catalog_v1(family_slug text)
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
        'price', f.base_price, 'description', f.description, 'merged', f.attributes ? 'mergedInto', 'active', f.active, 'stockStatus', f.stock_status,
        'variants', coalesce((select jsonb_agg(jsonb_build_object(
          'name', v.name, 'sku', v.sku
        ) order by v.sort_order, v.slug) from public.variants v where v.family_id = f.id), '[]'::jsonb)
      ) order by f.sort_order, f.name, f.slug)
      from public.families f join public.categories c on c.id = f.category_id
    ), '[]'::jsonb) else '[]'::jsonb end,
    'editor', case when family_slug is null then null else (
      select jsonb_build_object(
        'id', f.slug, 'name', f.name, 'category', c.slug, 'sku', f.sku,
        'description', f.description, 'unitLabel', f.sale_unit, 'basePrice', f.base_price,
        'startingAt', f.starting_at, 'priceIsEstimate', f.price_is_reference,
        'stock', f.stock_count, 'stockStatus', f.stock_status, 'isActive', f.active,
        'isFeatured', f.featured, 'leadDays', f.prep_days, 'productionPoints', f.production_points,
        'tags', f.tags, 'attributes', f.attributes,
        'priceTiers', coalesce((select jsonb_agg(jsonb_build_object(
          'minQuantity', t.min_qty, 'unitPrice', t.unit_price, 'label', t.label
        ) order by t.min_qty) from public.family_price_tiers t where t.family_id = f.id), '[]'::jsonb),
        'variants', coalesce((select jsonb_agg(jsonb_build_object(
          'id', v.slug, 'reference', v.id, 'name', v.name, 'sku', v.sku, 'colorHex', v.color_hex,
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

create function public.admin_edit_catalog_v1(expected_version bigint, previous_slug text, payload jsonb)
returns table(id uuid, slug text, content_version bigint)
language plpgsql security definer set search_path = ''
as $$
declare
  previous public.families%rowtype;
  category_id_value uuid;
  order_value int;
  new_slug text := payload ->> 'id';
  variant jsonb;
  variant_ref uuid;
begin
  perform storefront_private.lock_version(expected_version);
  if jsonb_typeof(payload) is distinct from 'object' or pg_column_size(payload) > 262144
    or coalesce(new_slug, '') !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    or jsonb_typeof(payload -> 'variants') is distinct from 'array'
    or payload ?| array['imageUrl','thumbnailUrl','sortOrder']
    or exists (
      select from jsonb_array_elements(payload -> 'variants') v
      where v ?| array['imageUrl','thumbnailUrl']
    )
    or (select count(distinct v ->> 'id') from jsonb_array_elements(payload -> 'variants') v)
      <> jsonb_array_length(payload -> 'variants')
  then
    raise exception using errcode = '22023', message = 'Revisa la familia y los identificadores de las variantes.';
  end if;
  select c.id into category_id_value from public.categories c where c.slug = payload ->> 'category';
  if category_id_value is null then
    raise exception using errcode = '22023', message = 'La categoría no existe.';
  end if;
  if previous_slug is not null then
    select * into previous from public.families f where f.slug = previous_slug;
    if not found then
      raise exception using errcode = 'P0002', message = 'La familia ya no existe.';
    end if;
  end if;
  if new_slug is distinct from previous_slug and exists (select from public.families f where f.slug = new_slug) then
    raise exception using errcode = '23505', message = 'Ya existe una familia con ese identificador.';
  end if;
  if previous.id is null or category_id_value <> previous.category_id then
    select coalesce(max(f.sort_order) + 1, 0) into order_value
      from public.families f where f.category_id = category_id_value;
  else
    order_value := previous.sort_order;
  end if;
  if previous.id is not null and new_slug <> previous_slug then
    update public.families f set slug = new_slug where f.id = previous.id;
  end if;

  -- Preserve stable variant IDs, images and foreign keys when an editor changes a slug.
  for variant in select value from jsonb_array_elements(payload -> 'variants') loop
    variant_ref := nullif(variant ->> 'reference', '')::uuid;
    if variant_ref is null then
      if exists (select from public.variants v where v.family_id = previous.id and v.slug = variant ->> 'id') then
        raise exception using errcode = '23505', message = 'Ya existe una variante con ese identificador.';
      end if;
    elsif not exists (select from public.variants v where v.family_id = previous.id and v.id = variant_ref) then
      raise exception using errcode = '22023', message = 'La variante no pertenece a esta familia.';
    else
      update public.variants v set slug = variant ->> 'id'
        where v.id = variant_ref and v.slug <> variant ->> 'id';
    end if;
  end loop;
  if (select count(distinct v ->> 'reference') from jsonb_array_elements(payload -> 'variants') v)
    <> (select count(*) from jsonb_array_elements(payload -> 'variants') v where v ->> 'reference' is not null) then
    raise exception using errcode = '22023', message = 'Una variante aparece más de una vez.';
  end if;

  return query select saved.id, saved.slug, saved.content_version from public.admin_save_catalog_family_v1(
    (select m.version from public.catalog_metadata m where m.id = 'public'),
    payload || jsonb_build_object('sortOrder', order_value)
  ) saved;
end;
$$;

create function public.admin_change_catalog_state_v1(expected_version bigint, family_slug text, operation text, confirmation text)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  family public.families%rowtype;
begin
  perform storefront_private.lock_version(expected_version);
  select * into family from public.families where slug = family_slug;
  if not found then
    raise exception using errcode = 'P0002', message = 'La familia ya no existe.';
  end if;
  case operation
    when 'hide' then
      update public.families set active = false where id = family.id and active;
    when 'restore' then
      update public.families set active = true where id = family.id and not active;
    when 'delete' then
      if family.active or confirmation is distinct from family.slug then
        raise exception using errcode = '22023', message = 'Oculta la familia y escribe su identificador para eliminarla.';
      end if;
      perform public.admin_delete_catalog_family(family.slug);
    else raise exception using errcode = '22023', message = 'Acción desconocida.';
  end case;
  return (select version from public.catalog_metadata where id = 'public');
end;
$$;

revoke all on function public.admin_get_catalog_v1(text), public.admin_edit_catalog_v1(bigint,text,jsonb),
  public.admin_change_catalog_state_v1(bigint,text,text,text) from public, anon, authenticated;
grant execute on function public.admin_get_catalog_v1(text), public.admin_edit_catalog_v1(bigint,text,jsonb),
  public.admin_change_catalog_state_v1(bigint,text,text,text) to authenticated;
