-- Unidad de venta por variante: cada variante puede venderse por su propia unidad
-- (unidad, paquete, kilo, …). NULL = la del producto. La cotización verificada usa la
-- unidad de la variante en la etiqueta y, si difiere de la del producto, la cuenta en su
-- propio grupo de precio por mayor (mismo criterio que src/lib/domain/pricing.ts).

alter table public.variants add column if not exists sale_unit text;
alter table public.variants drop constraint if exists variants_sale_unit_length;
alter table public.variants add constraint variants_sale_unit_length
  check (sale_unit is null or (char_length(btrim(sale_unit)) between 1 and 40 and sale_unit !~ '[<>{}]'));

create or replace function app_private.price_quote(p_lines jsonb, p_method text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r record;
  fam public.families;
  var public.variants;
  pres public.family_presentations;
  v_raw text;
  v_variant_slug text;
  v_pack text;
  v_idx integer;
  v_qty integer;
  v_has_pres boolean;
  v_var_has_tiers boolean;
  v_group text;
  v_unit_label text;
  v_entries jsonb := '[]'::jsonb;
  v_groups jsonb := '{}'::jsonb;
  v_items jsonb := '[]'::jsonb;
  e jsonb;
  v_tier_qty integer;
  v_tier record;
  v_price bigint;
  v_tier_label text;
  v_subtotal bigint := 0;
  v_units bigint := 0;
  v_shipping bigint := 0;
  v_customization text;
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception using errcode = '22023', message = 'Tu carrito está vacío.';
  end if;
  if jsonb_array_length(p_lines) > 100 then
    raise exception using errcode = '22023', message = 'La cotización tiene demasiados productos.';
  end if;

  for r in select value as l from jsonb_array_elements(p_lines) loop
    if jsonb_typeof(r.l) <> 'object' then
      raise exception using errcode = '22023', message = 'Producto inválido.';
    end if;
    begin
      v_qty := (r.l ->> 'quantity')::integer;
    exception when others then
      raise exception using errcode = '22023', message = 'Cantidad inválida.';
    end;
    if v_qty is null or v_qty < 1 or v_qty > 100000 then
      raise exception using errcode = '22023', message = 'Cantidad inválida.';
    end if;
    v_customization := app_private.quote_text(r.l ->> 'customization', 300, 'El detalle de un producto');

    select * into fam from public.families f
     where f.slug = r.l ->> 'productId' and app_private.is_family_public(f.id);
    if not found then
      raise exception using errcode = 'P0002', message = 'Un producto de tu carrito ya no está disponible. Actualiza la página y revisa tu carrito.';
    end if;
    v_has_pres := exists (select 1 from public.family_presentations p where p.family_id = fam.id and p.active);
    v_raw := nullif(r.l ->> 'variantId', '');
    if v_raw is not null and char_length(v_raw) > 200 then
      raise exception using errcode = '22023', message = 'Producto inválido.';
    end if;
    v_variant_slug := v_raw;
    v_pack := null;
    pres := null;
    if v_has_pres then
      if v_raw is not null then
        v_idx := strpos(v_raw, '--pack-');
        if v_idx > 0 then
          v_variant_slug := nullif(left(v_raw, v_idx - 1), '');
          v_pack := substr(v_raw, v_idx + 7);
          while strpos(v_pack, '--pack-') > 0 loop
            v_pack := substr(v_pack, strpos(v_pack, '--pack-') + 7);
          end loop;
        end if;
      end if;
      if v_pack is null then
        raise exception using errcode = 'P0002', message = 'Elige la presentación de ' || fam.name || '.';
      end if;
      select * into pres from public.family_presentations p
       where p.family_id = fam.id and p.active
         and (case when p.key = 'kilo' then '0' when p.key like 'pack-%' then substr(p.key, 6) else p.key end) = v_pack
       order by p.sort_order, p.key limit 1;
      if not found then
        raise exception using errcode = 'P0002', message = 'Esa presentación de ' || fam.name || ' ya no está disponible.';
      end if;
    end if;

    var := null;
    if v_variant_slug is not null then
      select * into var from public.variants v where v.family_id = fam.id and v.slug = v_variant_slug;
      if not found or not var.active then
        raise exception using errcode = 'P0002', message = 'Un color o modelo de ' || fam.name || ' ya no está disponible.';
      end if;
    end if;

    if coalesce(var.stock_status, fam.stock_status) = 'out_of_stock' then
      raise exception using errcode = 'P0002', message = coalesce(var.name, fam.name) || ' está agotado. Quítalo del carrito para continuar.';
    end if;
    if coalesce(var.stock_count, fam.stock_count) is not null and coalesce(var.stock_count, fam.stock_count) < v_qty then
      raise exception using errcode = 'P0002', message = 'No hay suficientes unidades de ' || coalesce(var.name, fam.name) || '.';
    end if;

    v_var_has_tiers := not v_has_pres and var.id is not null
      and exists (select 1 from public.variant_price_tiers t where t.variant_id = var.id);
    v_unit_label := upper(case when v_has_pres then pres.label
                              else coalesce(nullif(btrim(var.sale_unit), ''), fam.sale_unit) end);
    v_group := case
      when v_has_pres then fam.id::text || '::' || v_unit_label
      when v_var_has_tiers then fam.id::text || '::' || var.id::text
      -- Variante con unidad propia distinta de la del producto: cuenta aparte para el precio por mayor.
      when var.id is not null and nullif(btrim(var.sale_unit), '') is not null
           and upper(btrim(var.sale_unit)) <> upper(btrim(fam.sale_unit))
        then fam.id::text || '::u::' || upper(btrim(var.sale_unit))
      else fam.id::text end;
    v_groups := jsonb_set(v_groups, array[v_group], to_jsonb(coalesce((v_groups ->> v_group)::integer, 0) + v_qty));

    v_entries := v_entries || jsonb_build_array(jsonb_build_object(
      'family_id', fam.id, 'variant_id', var.id, 'presentation_price', pres.price,
      'group', v_group, 'var_has_tiers', v_var_has_tiers, 'has_pres', v_has_pres,
      'quantity', v_qty, 'customization', v_customization,
      'line', jsonb_build_object('productId', fam.slug, 'variantId', v_raw),
      'family_slug', fam.slug, 'family_name', upper(fam.name), 'family_sku', upper(fam.sku),
      'variant_slug', var.slug, 'variant_name', upper(var.name), 'variant_sku', upper(var.sku),
      'color_hex', var.color_hex, 'unit_label', v_unit_label,
      'presentation_label', pres.label,
      'thumb_path', coalesce(var.thumb_path, var.detail_path, var.image_path, fam.cover_thumb_path, fam.cover_detail_path, fam.cover_path),
      'detail_path', coalesce(var.detail_path, var.image_path, var.thumb_path, fam.cover_detail_path, fam.cover_path, fam.cover_thumb_path),
      'price_is_reference', coalesce(var.price_is_reference, fam.price_is_reference)
    ));
    v_units := v_units + v_qty;
  end loop;

  for e in select value from jsonb_array_elements(v_entries) loop
    v_tier_qty := (v_groups ->> (e ->> 'group'))::integer;
    v_price := null;
    v_tier_label := null;
    if (e ->> 'has_pres')::boolean then
      v_price := round((e ->> 'presentation_price')::numeric * 100);
    else
      if (e ->> 'var_has_tiers')::boolean then
        select t.min_qty, t.unit_price, t.label into v_tier from public.variant_price_tiers t
         where t.variant_id = (e ->> 'variant_id')::uuid and t.min_qty <= v_tier_qty
         order by t.min_qty desc limit 1;
      else
        select t.min_qty, t.unit_price, t.label into v_tier from public.family_price_tiers t
         where t.family_id = (e ->> 'family_id')::uuid and t.min_qty <= v_tier_qty
         order by t.min_qty desc limit 1;
      end if;
      if found then
        v_price := round(v_tier.unit_price * 100);
        v_tier_label := coalesce(upper(v_tier.label), 'Desde ' || v_tier.min_qty);
      else
        select round(v.base_price * 100) into v_price from public.variants v
         where v.id = (e ->> 'variant_id')::uuid and v.base_price is not null;
        if v_price is null then
          select round(f.base_price * 100) into v_price from public.families f where f.id = (e ->> 'family_id')::uuid;
        end if;
      end if;
    end if;
    v_price := coalesce(v_price, 0);
    v_subtotal := v_subtotal + v_price * (e ->> 'quantity')::integer;
    v_items := v_items || jsonb_build_array(
      (e - array['family_id', 'variant_id', 'presentation_price', 'group', 'var_has_tiers', 'has_pres'])
      || jsonb_build_object(
        'unit_price_cents', v_price,
        'total_cents', v_price * (e ->> 'quantity')::integer,
        'tier_label', v_tier_label,
        'tier_quantity', v_tier_qty
      ));
  end loop;

  if p_method = 'shalom' and v_units > 0 then
    v_shipping := case when v_units >= 100 then 700 else 500 end;
  end if;
  return jsonb_build_object(
    'items', v_items,
    'subtotal_cents', v_subtotal,
    'shipping_cents', v_shipping,
    'total_cents', v_subtotal + v_shipping
  );
end;
$$;
revoke all on function app_private.price_quote(jsonb, text) from public, anon, authenticated;

-- Guardado del admin: la variante acepta «saleUnit». Solo se escribe si el cliente lo envía
-- (clientes viejos no lo mandan y no lo borran). Se parchea la función vigente en el sitio.
do $mig$
declare
  d text := pg_get_functiondef('app_private.admin_save_catalog_family'::regproc);
  pairs text[][] := array[
    array[E'detail_path, active, sort_order\n    ) values (',
          E'detail_path, active, sort_order, sale_unit\n    ) values ('],
    array[E'coalesce((v_item ->> ''isActive'')::boolean, true), v_index\n    )',
          E'coalesce((v_item ->> ''isActive'')::boolean, true), v_index,\n      nullif(btrim(coalesce(v_item ->> ''saleUnit'', '''')), '''')\n    )'],
    array[E'active = excluded.active, sort_order = excluded.sort_order\n    where',
          E'active = excluded.active, sort_order = excluded.sort_order,\n      sale_unit = case when v_item ? ''saleUnit'' then excluded.sale_unit else v.sale_unit end\n    where'],
    array[E'or (v_item ? ''detailPath'' and excluded.detail_path is distinct from v.detail_path)\n    returning v.id',
          E'or (v_item ? ''detailPath'' and excluded.detail_path is distinct from v.detail_path)\n       or (v_item ? ''saleUnit'' and excluded.sale_unit is distinct from v.sale_unit)\n    returning v.id']
  ];
  i int;
begin
  if position('sale_unit = case when v_item' in d) > 0 then return; end if;
  for i in 1 .. array_length(pairs, 1) loop
    if position(pairs[i][1] in d) = 0 then
      raise exception 'No se encontró el fragmento % de admin_save_catalog_family', i;
    end if;
    d := replace(d, pairs[i][1], pairs[i][2]);
  end loop;
  execute d;
end;
$mig$;
