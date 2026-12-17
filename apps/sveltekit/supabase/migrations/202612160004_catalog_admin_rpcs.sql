-- Expresiones 2.0 · operaciones del editor de catálogo del admin.
-- Porta del original (main 0122ca1): admin_save_catalog_family,
-- admin_delete_catalog_family, serialización por producto y coherencia de rutas
-- de imagen. Añade lo que la web necesita: presentaciones (perlas, alambre),
-- miniatura/detalle por foto, control de revisión entre dos administradores,
-- borrado real de variantes quitadas y reordenamiento atómico de la grilla.
-- Las funciones privilegiadas viven en app_private (no expuesto por PostgREST);
-- public solo tiene envoltorios security invoker.

-- ── Rutas de imagen coherentes ──────────────────────────────────────────
create function app_private.catalog_object_path(p text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p ~* '^https?://[^/]+/storage/v1/object/public/catalog/'
      then regexp_replace(btrim(p), '^https?://[^/]+/storage/v1/object/public/catalog/', '', 'i')
    else nullif(btrim(p), '')
  end;
$$;

-- Si cambia la foto principal y no llegan derivados nuevos, se anulan los
-- derivados viejos para no mostrar la miniatura de otra foto.
create function app_private.keep_family_image_paths()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.cover_path := app_private.catalog_object_path(new.cover_path);
  new.cover_thumb_path := app_private.catalog_object_path(new.cover_thumb_path);
  new.cover_detail_path := app_private.catalog_object_path(new.cover_detail_path);
  if tg_op = 'UPDATE' and new.cover_path is distinct from app_private.catalog_object_path(old.cover_path) then
    if new.cover_thumb_path is not distinct from app_private.catalog_object_path(old.cover_thumb_path) then
      new.cover_thumb_path := null;
    end if;
    if new.cover_detail_path is not distinct from app_private.catalog_object_path(old.cover_detail_path) then
      new.cover_detail_path := null;
    end if;
  end if;
  return new;
end;
$$;

create function app_private.keep_variant_image_paths()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.image_path := app_private.catalog_object_path(new.image_path);
  new.thumb_path := app_private.catalog_object_path(new.thumb_path);
  new.detail_path := app_private.catalog_object_path(new.detail_path);
  if tg_op = 'UPDATE' and new.image_path is distinct from app_private.catalog_object_path(old.image_path) then
    if new.thumb_path is not distinct from app_private.catalog_object_path(old.thumb_path) then
      new.thumb_path := null;
    end if;
    if new.detail_path is not distinct from app_private.catalog_object_path(old.detail_path) then
      new.detail_path := null;
    end if;
  end if;
  return new;
end;
$$;

create trigger families_image_paths before insert or update on public.families
  for each row execute function app_private.keep_family_image_paths();
create trigger variants_image_paths before insert or update on public.variants
  for each row execute function app_private.keep_variant_image_paths();

-- ── Serializar escrituras del mismo producto ────────────────────────────
create function app_private.serialize_family_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(case when tg_op = 'DELETE' then old.slug else new.slug end, 0));
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger families_serialize_writes before insert or update or delete on public.families
  for each row execute function app_private.serialize_family_write();

-- ── Guardar producto completo (atómico) ─────────────────────────────────
create function app_private.admin_save_catalog_family(payload jsonb)
returns table (id uuid, slug text, updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  c_slug constant text := '^[a-z0-9]+(?:-[a-z0-9]+)*$';
  v_statuses text[] := array(select unnest(enum_range(null::public.catalog_stock_status))::text);
  v_slug text;
  v_existing public.families%rowtype;
  v_family_id uuid;
  v_category_id uuid;
  v_kind public.product_kind;
  v_status text;
  v_base numeric;
  v_attrs jsonb;
  v_tags text[];
  v_sort integer;
  v_item jsonb;
  v_tier jsonb;
  v_variant_id uuid;
  v_variant_slugs text[] := '{}';
  v_qty integer;
  v_price numeric;
  v_index integer := 0;
begin
  if not app_private.can_admin_write() then
    raise exception using errcode = '42501', message = 'Se requiere una cuenta administradora con MFA AAL2.';
  end if;
  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception using errcode = '22023', message = 'El producto debe ser un objeto JSON.';
  end if;
  if octet_length(payload::text) > 262144 then
    raise exception using errcode = '22023', message = 'El producto excede el tamaño permitido.';
  end if;

  v_slug := btrim(coalesce(payload ->> 'id', ''));
  if v_slug !~ c_slug then
    raise exception using errcode = '22023', message = 'El id/slug del producto no es válido.';
  end if;
  if char_length(btrim(coalesce(payload ->> 'name', ''))) not between 1 and 160 then
    raise exception using errcode = '22023', message = 'El producto necesita un nombre válido.';
  end if;
  if (payload ->> 'name') ~ '[<>]' then
    raise exception using errcode = '22023', message = 'El nombre contiene caracteres no permitidos.';
  end if;

  select c.id, c.kind into v_category_id, v_kind
  from public.categories c where c.slug = btrim(coalesce(payload ->> 'category', 'materials'));
  if v_category_id is null then
    raise exception using errcode = '22023', message = 'La categoría no existe.';
  end if;

  v_base := coalesce(nullif(payload ->> 'basePrice', '')::numeric, 0);
  if v_base < 0 or v_base > 1000000000 then
    raise exception using errcode = '22023', message = 'El precio base está fuera de rango.';
  end if;
  v_status := coalesce(nullif(payload ->> 'stockStatus', ''), 'check_availability');
  if not (v_status = any (v_statuses)) then
    raise exception using errcode = '22023', message = 'El estado de disponibilidad no es válido.';
  end if;
  v_attrs := coalesce(payload -> 'attributes', '{}'::jsonb);
  if jsonb_typeof(v_attrs) <> 'object' then
    raise exception using errcode = '22023', message = 'attributes debe ser un objeto.';
  end if;
  if payload ? 'tags' and jsonb_typeof(payload -> 'tags') <> 'array' then
    raise exception using errcode = '22023', message = 'tags debe ser una lista.';
  end if;
  select coalesce(array_agg(btrim(t)), '{}') into v_tags
  from jsonb_array_elements_text(coalesce(payload -> 'tags', '[]'::jsonb)) t where btrim(t) <> '';

  select * into v_existing from public.families f where f.slug = v_slug for update;

  if v_existing.id is not null then
    if coalesce((payload ->> 'isNew')::boolean, false) then
      raise exception using errcode = '23505', message = 'Ya existe un producto con ese identificador.';
    end if;
    if payload ? 'expectedUpdatedAt'
       and date_trunc('milliseconds', (payload ->> 'expectedUpdatedAt')::timestamptz)
           <> date_trunc('milliseconds', v_existing.updated_at) then
      raise exception using errcode = '40001',
        message = 'Otro administrador modificó este producto. Recarga antes de guardar.';
    end if;
    v_sort := coalesce(nullif(payload ->> 'sortOrder', '')::integer, v_existing.sort_order);
    update public.families f set
      name = btrim(payload ->> 'name'),
      category_id = v_category_id,
      kind = v_kind,
      description = coalesce(payload ->> 'description', ''),
      sku = nullif(btrim(coalesce(payload ->> 'sku', '')), ''),
      sale_unit = coalesce(nullif(btrim(payload ->> 'unitLabel'), ''), 'unidad'),
      base_price = v_base,
      starting_at = coalesce((payload ->> 'startingAt')::boolean, false),
      price_is_reference = coalesce((payload ->> 'priceIsEstimate')::boolean, false),
      stock_count = nullif(payload ->> 'stock', '')::integer,
      stock_status = v_status::public.catalog_stock_status,
      prep_days = coalesce(nullif(payload ->> 'leadDays', '')::integer, 0),
      production_points = coalesce(nullif(payload ->> 'productionPoints', '')::integer, 0),
      tags = v_tags,
      attributes = v_attrs,
      cover_path = case when payload ? 'imageUrl' then payload ->> 'imageUrl' else f.cover_path end,
      cover_thumb_path = case when payload ? 'coverThumbPath' then payload ->> 'coverThumbPath' else f.cover_thumb_path end,
      cover_detail_path = case when payload ? 'coverDetailPath' then payload ->> 'coverDetailPath' else f.cover_detail_path end,
      active = coalesce((payload ->> 'isActive')::boolean, true),
      featured = coalesce((payload ->> 'isFeatured')::boolean, false),
      sort_order = v_sort
    where f.id = v_existing.id;
    v_family_id := v_existing.id;
  else
    v_sort := coalesce(nullif(payload ->> 'sortOrder', '')::integer,
                       (select coalesce(max(f.sort_order), 0) + 10 from public.families f));
    insert into public.families (
      slug, name, category_id, kind, description, sku, sale_unit, base_price, starting_at,
      price_is_reference, stock_count, stock_status, prep_days, production_points, tags,
      attributes, cover_path, cover_thumb_path, cover_detail_path, active, featured, sort_order
    ) values (
      v_slug, btrim(payload ->> 'name'), v_category_id, v_kind, coalesce(payload ->> 'description', ''),
      nullif(btrim(coalesce(payload ->> 'sku', '')), ''),
      coalesce(nullif(btrim(payload ->> 'unitLabel'), ''), 'unidad'), v_base,
      coalesce((payload ->> 'startingAt')::boolean, false),
      coalesce((payload ->> 'priceIsEstimate')::boolean, false),
      nullif(payload ->> 'stock', '')::integer, v_status::public.catalog_stock_status,
      coalesce(nullif(payload ->> 'leadDays', '')::integer, 0),
      coalesce(nullif(payload ->> 'productionPoints', '')::integer, 0),
      v_tags, v_attrs, payload ->> 'imageUrl', payload ->> 'coverThumbPath', payload ->> 'coverDetailPath',
      coalesce((payload ->> 'isActive')::boolean, true),
      coalesce((payload ->> 'isFeatured')::boolean, false), v_sort
    ) returning families.id into v_family_id;
  end if;

  -- Precios por cantidad de la familia (se reemplazan completos).
  if jsonb_typeof(coalesce(payload -> 'priceTiers', '[]'::jsonb)) <> 'array' then
    raise exception using errcode = '22023', message = 'priceTiers debe ser una lista.';
  end if;
  delete from public.family_price_tiers t where t.family_id = v_family_id;
  for v_tier in select value from jsonb_array_elements(coalesce(payload -> 'priceTiers', '[]'::jsonb)) loop
    v_qty := coalesce(nullif(v_tier ->> 'minQuantity', '')::integer, 0);
    v_price := coalesce(nullif(v_tier ->> 'unitPrice', '')::numeric, -1);
    if v_qty < 1 or v_price < 0 then
      raise exception using errcode = '22023', message = 'Existe un precio por cantidad inválido.';
    end if;
    insert into public.family_price_tiers (family_id, min_qty, unit_price, label)
    values (v_family_id, v_qty, v_price, nullif(btrim(coalesce(v_tier ->> 'label', '')), ''));
  end loop;

  -- Presentaciones (solo si el editor las envía; precio del paquete completo).
  if payload ? 'presentations' then
    if jsonb_typeof(payload -> 'presentations') <> 'array' then
      raise exception using errcode = '22023', message = 'presentations debe ser una lista.';
    end if;
    delete from public.family_presentations p where p.family_id = v_family_id;
    v_index := 0;
    for v_item in select value from jsonb_array_elements(payload -> 'presentations') loop
      if coalesce(v_item ->> 'key', '') !~ c_slug
         or char_length(btrim(coalesce(v_item ->> 'label', ''))) not between 1 and 80
         or coalesce(nullif(v_item ->> 'price', '')::numeric, -1) < 0
         or coalesce(nullif(v_item ->> 'contentQuantity', '')::integer, 1) < 1 then
        raise exception using errcode = '22023', message = 'Existe una presentación inválida.';
      end if;
      insert into public.family_presentations (family_id, key, label, content_quantity, content_unit, price, active, sort_order)
      values (v_family_id, v_item ->> 'key', btrim(v_item ->> 'label'),
              nullif(v_item ->> 'contentQuantity', '')::integer,
              nullif(btrim(coalesce(v_item ->> 'contentUnit', '')), ''),
              (v_item ->> 'price')::numeric,
              coalesce((v_item ->> 'isActive')::boolean, true), v_index);
      v_index := v_index + 1;
    end loop;
  end if;

  -- Variantes: el editor envía la lista completa en su orden.
  if jsonb_typeof(coalesce(payload -> 'variants', '[]'::jsonb)) <> 'array' then
    raise exception using errcode = '22023', message = 'variants debe ser una lista.';
  end if;
  v_index := 0;
  for v_item in select value from jsonb_array_elements(coalesce(payload -> 'variants', '[]'::jsonb)) loop
    if btrim(coalesce(v_item ->> 'id', '')) !~ c_slug then
      raise exception using errcode = '22023', message = 'Una variante tiene id/slug inválido.';
    end if;
    if btrim(v_item ->> 'id') = any (v_variant_slugs) then
      raise exception using errcode = '22023', message = 'Hay dos variantes con el mismo identificador.';
    end if;
    if char_length(btrim(coalesce(v_item ->> 'name', ''))) not between 1 and 160 or (v_item ->> 'name') ~ '[<>]' then
      raise exception using errcode = '22023', message = 'Una variante no tiene nombre válido.';
    end if;
    v_status := coalesce(nullif(v_item ->> 'stockStatus', ''), 'check_availability');
    if not (v_status = any (v_statuses)) then
      raise exception using errcode = '22023', message = 'Una variante tiene disponibilidad inválida.';
    end if;
    v_variant_slugs := array_append(v_variant_slugs, btrim(v_item ->> 'id'));

    insert into public.variants as v (
      family_id, slug, name, sku, color_hex, attributes, base_price, price_is_reference, stock_count,
      stock_status, prep_days, production_points, image_path, thumb_path, detail_path, active, sort_order
    ) values (
      v_family_id, btrim(v_item ->> 'id'), btrim(v_item ->> 'name'),
      nullif(btrim(coalesce(v_item ->> 'sku', '')), ''),
      nullif(btrim(coalesce(v_item ->> 'colorHex', '')), ''),
      coalesce(v_item -> 'attributes', '{}'::jsonb),
      nullif(v_item ->> 'priceOverride', '')::numeric,
      coalesce((v_item ->> 'priceIsEstimate')::boolean, false),
      nullif(v_item ->> 'stock', '')::integer, v_status::public.catalog_stock_status,
      nullif(v_item ->> 'leadDays', '')::integer, nullif(v_item ->> 'productionPoints', '')::integer,
      v_item ->> 'imageUrl', v_item ->> 'thumbPath', v_item ->> 'detailPath',
      coalesce((v_item ->> 'isActive')::boolean, true), v_index
    )
    on conflict on constraint variants_family_slug_unique do update set
      name = excluded.name, sku = excluded.sku, color_hex = excluded.color_hex,
      attributes = excluded.attributes, base_price = excluded.base_price,
      price_is_reference = excluded.price_is_reference, stock_count = excluded.stock_count,
      stock_status = excluded.stock_status, prep_days = excluded.prep_days,
      production_points = excluded.production_points,
      image_path = case when v_item ? 'imageUrl' then excluded.image_path else v.image_path end,
      thumb_path = case when v_item ? 'thumbPath' then excluded.thumb_path else v.thumb_path end,
      detail_path = case when v_item ? 'detailPath' then excluded.detail_path else v.detail_path end,
      active = excluded.active, sort_order = excluded.sort_order
    returning v.id into v_variant_id;

    delete from public.variant_price_tiers t where t.variant_id = v_variant_id;
    for v_tier in select value from jsonb_array_elements(coalesce(v_item -> 'priceTiers', '[]'::jsonb)) loop
      v_qty := coalesce(nullif(v_tier ->> 'minQuantity', '')::integer, 0);
      v_price := coalesce(nullif(v_tier ->> 'unitPrice', '')::numeric, -1);
      if v_qty < 1 or v_price < 0 then
        raise exception using errcode = '22023', message = 'Existe un precio por cantidad de variante inválido.';
      end if;
      insert into public.variant_price_tiers (variant_id, min_qty, unit_price, label)
      values (v_variant_id, v_qty, v_price, nullif(btrim(coalesce(v_tier ->> 'label', '')), ''));
    end loop;
    v_index := v_index + 1;
  end loop;

  -- «Quitar esta opción» borra la variante; ocultarla es isActive = false.
  delete from public.variants v where v.family_id = v_family_id and not (v.slug = any (v_variant_slugs));

  return query select f.id, f.slug, f.updated_at from public.families f where f.id = v_family_id;
end;
$$;

create function app_private.admin_delete_catalog_family(family_slug text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_deleted uuid;
begin
  if not app_private.can_admin_write() then
    raise exception using errcode = '42501', message = 'Se requiere una cuenta administradora con MFA AAL2.';
  end if;
  delete from public.families f where f.slug = btrim(family_slug) returning f.id into v_deleted;
  return v_deleted is not null;
end;
$$;

-- Flechas y arrastre de la grilla: un solo UPDATE con el orden completo.
create function app_private.admin_reorder_families(family_slugs text[])
returns integer language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  if not app_private.can_admin_write() then
    raise exception using errcode = '42501', message = 'Se requiere una cuenta administradora con MFA AAL2.';
  end if;
  if family_slugs is null or cardinality(family_slugs) = 0 or cardinality(family_slugs) > 2000
     or cardinality(family_slugs) <> (select count(distinct s) from unnest(family_slugs) s) then
    raise exception using errcode = '22023', message = 'La lista de orden no es válida.';
  end if;
  update public.families f set sort_order = o.pos * 10
  from unnest(family_slugs) with ordinality as o(slug, pos)
  where f.slug = o.slug and f.sort_order is distinct from o.pos * 10;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ── Envoltorios públicos (security invoker) ─────────────────────────────
create function public.admin_save_catalog_family(payload jsonb)
returns table (id uuid, slug text, updated_at timestamptz)
language sql security invoker set search_path = '' as $$
  select * from app_private.admin_save_catalog_family(payload);
$$;
create function public.admin_delete_catalog_family(family_slug text)
returns boolean language sql security invoker set search_path = '' as $$
  select app_private.admin_delete_catalog_family(family_slug);
$$;
create function public.admin_reorder_families(family_slugs text[])
returns integer language sql security invoker set search_path = '' as $$
  select app_private.admin_reorder_families(family_slugs);
$$;

revoke all on function app_private.catalog_object_path(text) from public;
revoke all on function app_private.keep_family_image_paths() from public, anon, authenticated;
revoke all on function app_private.keep_variant_image_paths() from public, anon, authenticated;
revoke all on function app_private.serialize_family_write() from public, anon, authenticated;
revoke all on function app_private.admin_save_catalog_family(jsonb) from public, anon;
revoke all on function app_private.admin_delete_catalog_family(text) from public, anon;
revoke all on function app_private.admin_reorder_families(text[]) from public, anon;
revoke all on function public.admin_save_catalog_family(jsonb) from public, anon;
revoke all on function public.admin_delete_catalog_family(text) from public, anon;
revoke all on function public.admin_reorder_families(text[]) from public, anon;
grant execute on function app_private.catalog_object_path(text) to authenticated;
grant execute on function app_private.admin_save_catalog_family(jsonb) to authenticated;
grant execute on function app_private.admin_delete_catalog_family(text) to authenticated;
grant execute on function app_private.admin_reorder_families(text[]) to authenticated;
grant execute on function public.admin_save_catalog_family(jsonb) to authenticated;
grant execute on function public.admin_delete_catalog_family(text) to authenticated;
grant execute on function public.admin_reorder_families(text[]) to authenticated;
