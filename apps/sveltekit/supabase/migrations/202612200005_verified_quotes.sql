-- Cotizaciones verificadas.
-- El mensaje de WhatsApp lo puede editar el cliente; esta tabla no. Al pulsar «Enviar por WhatsApp»
-- la tienda llama a submit_quote: la base valida los datos, RECALCULA los precios con el catálogo
-- vigente (misma lógica que src/lib/domain/pricing.ts) y guarda una copia con fotos y nombres.
-- El mensaje lleva el código (COT-XXXX-XXXX, aleatorio, no correlativo) y el admin lo busca aquí.
-- Solo un admin con MFA puede leerlas y cambiar su estado. Se conservan 1 año.

create table if not exists public.quotes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^COT-[A-Z0-9]{4}-[A-Z0-9]{4}$'),
  created_at timestamptz not null default now(),
  status text not null default 'pendiente' check (status in ('pendiente', 'confirmada', 'entregada', 'cancelada')),
  status_note text check (status_note is null or (char_length(status_note) <= 500 and status_note !~ '[<>{}]')),
  status_changed_at timestamptz,
  customer jsonb not null,
  delivery jsonb not null,
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  subtotal_cents bigint not null check (subtotal_cents >= 0),
  shipping_cents bigint not null check (shipping_cents >= 0),
  total_cents bigint not null check (total_cents >= 0),
  catalog_version bigint
);
create index if not exists quotes_created_idx on public.quotes (created_at desc);

alter table public.quotes enable row level security;
revoke all on public.quotes from public, anon, authenticated;
grant select on public.quotes to authenticated;
grant update (status, status_note, status_changed_at) on public.quotes to authenticated;

drop policy if exists quotes_admin_read on public.quotes;
create policy quotes_admin_read on public.quotes
  for select to authenticated using ((select app_private.can_admin_write()));
drop policy if exists quotes_admin_update on public.quotes;
create policy quotes_admin_update on public.quotes
  for update to authenticated
  using ((select app_private.can_admin_write()))
  with check ((select app_private.can_admin_write()));

-- ── Texto limpio (sin < > { }) y con largo máximo ─────────────────────────
create or replace function app_private.quote_text(p_value text, p_max integer, p_label text, p_required boolean default false)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := btrim(regexp_replace(coalesce(p_value, ''), '\s+', ' ', 'g'));
begin
  if v ~ '[<>{}]' then
    raise exception using errcode = '22023', message = p_label || ' tiene caracteres no permitidos.';
  end if;
  if char_length(v) > p_max then
    raise exception using errcode = '22023', message = p_label || ' es demasiado largo.';
  end if;
  if p_required and v = '' then
    raise exception using errcode = '22023', message = 'Falta ' || lower(p_label) || '.';
  end if;
  return nullif(v, '');
end;
$$;
revoke all on function app_private.quote_text(text, integer, text, boolean) from public, anon, authenticated;

-- ── Precio de cada línea, igual que resolveQuoteLines() de pricing.ts ─────
-- p_lines: [{ "productId": slug de familia, "variantId": slug | "<slug>--pack-<n>" | null,
--             "quantity": n, "customization": texto }]
-- Devuelve { items: [...], subtotal_cents, shipping_cents, total_cents } o lanza un error claro.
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
  v_name text;
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception using errcode = '22023', message = 'Tu carrito está vacío.';
  end if;
  if jsonb_array_length(p_lines) > 100 then
    raise exception using errcode = '22023', message = 'La cotización tiene demasiados productos.';
  end if;

  -- 1) Resolver cada línea y sumar cantidades por grupo de precio.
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

    select * into fam from public.families f where f.slug = r.l ->> 'productId' and f.active;
    if not found then
      raise exception using errcode = 'P0002', message = 'Un producto de tu carrito ya no está disponible. Actualiza la página y revisa tu carrito.';
    end if;
    v_has_pres := exists (select 1 from public.family_presentations p where p.family_id = fam.id and p.active);
    v_raw := nullif(r.l ->> 'variantId', '');
    v_variant_slug := v_raw;
    v_pack := null;
    pres := null;
    if v_has_pres then
      -- splitPackedVariantId(): «<variante>--pack-<tamaño>».
      if v_raw is not null then
        v_idx := strpos(v_raw, '--pack-');
        if v_idx > 0 then
          v_variant_slug := nullif(left(v_raw, v_idx - 1), '');
          v_pack := substr(v_raw, v_idx + 7);
          -- Como lastIndexOf: si el separador se repite, vale el último.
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

    -- canRequest(): agotado o sin stock suficiente.
    if coalesce(var.stock_status, fam.stock_status) = 'out_of_stock' then
      raise exception using errcode = 'P0002', message = coalesce(var.name, fam.name) || ' está agotado. Quítalo del carrito para continuar.';
    end if;
    if coalesce(var.stock_count, fam.stock_count) is not null and coalesce(var.stock_count, fam.stock_count) < v_qty then
      raise exception using errcode = 'P0002', message = 'No hay suficientes unidades de ' || coalesce(var.name, fam.name) || '.';
    end if;

    v_var_has_tiers := not v_has_pres and var.id is not null
      and exists (select 1 from public.variant_price_tiers t where t.variant_id = var.id);
    v_unit_label := upper(case when v_has_pres then pres.label else fam.sale_unit end);
    v_group := case
      when v_has_pres then fam.id::text || '::' || v_unit_label
      when v_var_has_tiers then fam.id::text || '::' || var.id::text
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

  -- 2) Precio unitario por escala (matchingTier) con la cantidad total del grupo.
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
    v_name := e ->> 'family_name';
    -- jsonb_build_array: «array || objeto || objeto» añadiría dos elementos.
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

-- ── Código aleatorio COT-XXXX-XXXX (sin 0/O/1/I/L para dictarlo sin errores) ──
create or replace function app_private.new_quote_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  b bytea := uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid());
  c text := '';
  i integer;
begin
  for i in 0..7 loop
    c := c || substr(alphabet, (get_byte(b, i) % 31) + 1, 1);
  end loop;
  return 'COT-' || left(c, 4) || '-' || right(c, 4);
end;
$$;
revoke all on function app_private.new_quote_code() from public, anon, authenticated;

-- ── Registro público de una cotización ───────────────────────────────────
-- p: { lines: [...], customer: { name, phone, dni?, fields?: {etiqueta: valor} },
--      delivery: { method: 'pickup'|'shalom', destination?, desiredDate?, pickupSlot?, note?,
--                  agency?: { id, name, locality, address, lat?, lng? } } }
create or replace function public.submit_quote(p jsonb)
returns table (code text, created_at timestamptz, subtotal_cents bigint, shipping_cents bigint, total_cents bigint, items jsonb)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  t timestamptz := now();
  c text;
  v_customer jsonb;
  v_delivery jsonb;
  v_priced jsonb;
  v_method text;
  v_fields jsonb := '{}'::jsonb;
  f record;
  v_agency jsonb := null;
  v_date date;
  v_phone text;
  v_dni text;
  v_try integer := 0;
begin
  if p is null or jsonb_typeof(p) <> 'object'
     or jsonb_typeof(p -> 'customer') <> 'object' or jsonb_typeof(p -> 'delivery') <> 'object' then
    raise exception using errcode = '22023', message = 'Cotización inválida.';
  end if;
  if not app_private.take_rate_limit('cotizaciones', 20, 3600) then
    raise exception using errcode = '54000', message = 'Demasiadas cotizaciones desde este dispositivo. Intenta más tarde o escríbenos por WhatsApp.';
  end if;

  -- Cliente
  v_phone := btrim(coalesce(p #>> '{customer,phone}', ''));
  if v_phone !~ '^[0-9+() -]{6,24}$' then
    raise exception using errcode = '22023', message = 'Revisa tu número de celular.';
  end if;
  v_dni := nullif(btrim(coalesce(p #>> '{customer,dni}', '')), '');
  if v_dni is not null and v_dni !~ '^[A-Za-z0-9]{6,15}$' then
    raise exception using errcode = '22023', message = 'Revisa tu DNI.';
  end if;
  if jsonb_typeof(coalesce(p #> '{customer,fields}', '{}'::jsonb)) <> 'object' then
    raise exception using errcode = '22023', message = 'Cotización inválida.';
  end if;
  if (select count(*) from jsonb_object_keys(coalesce(p #> '{customer,fields}', '{}'::jsonb))) > 20 then
    raise exception using errcode = '22023', message = 'Cotización inválida.';
  end if;
  for f in select key, value from jsonb_each_text(coalesce(p #> '{customer,fields}', '{}'::jsonb)) loop
    if app_private.quote_text(f.value, 300, 'Un dato del formulario') is not null then
      v_fields := v_fields || jsonb_build_object(app_private.quote_text(f.key, 60, 'Un dato del formulario', true), app_private.quote_text(f.value, 300, 'Un dato del formulario'));
    end if;
  end loop;
  v_customer := jsonb_strip_nulls(jsonb_build_object(
    'name', app_private.quote_text(p #>> '{customer,name}', 120, 'Tu nombre', true),
    'phone', v_phone,
    'dni', upper(v_dni),
    'fields', case when v_fields = '{}'::jsonb then null else v_fields end
  ));
  if char_length(v_customer ->> 'name') < 2 then
    raise exception using errcode = '22023', message = 'Revisa tu nombre.';
  end if;

  -- Entrega
  v_method := p #>> '{delivery,method}';
  if v_method is null or v_method not in ('pickup', 'shalom') then
    raise exception using errcode = '22023', message = 'Elige cómo recibirás tu pedido.';
  end if;
  begin
    v_date := nullif(btrim(coalesce(p #>> '{delivery,desiredDate}', '')), '')::date;
  exception when others then
    raise exception using errcode = '22023', message = 'La fecha no es válida.';
  end;
  if v_date is not null and (v_date < (t at time zone 'America/Lima')::date - 1 or v_date > (t at time zone 'America/Lima')::date + 400) then
    raise exception using errcode = '22023', message = 'La fecha no es válida.';
  end if;
  if v_method = 'shalom' and jsonb_typeof(p #> '{delivery,agency}') = 'object' then
    v_agency := jsonb_strip_nulls(jsonb_build_object(
      'id', app_private.quote_text(p #>> '{delivery,agency,id}', 60, 'La agencia'),
      'name', app_private.quote_text(p #>> '{delivery,agency,name}', 160, 'La agencia', true),
      'locality', app_private.quote_text(p #>> '{delivery,agency,locality}', 160, 'La agencia'),
      'address', app_private.quote_text(p #>> '{delivery,agency,address}', 240, 'La agencia'),
      'lat', case when jsonb_typeof(p #> '{delivery,agency,lat}') = 'number' and abs((p #>> '{delivery,agency,lat}')::numeric) <= 90 then (p #> '{delivery,agency,lat}') end,
      'lng', case when jsonb_typeof(p #> '{delivery,agency,lng}') = 'number' and abs((p #>> '{delivery,agency,lng}')::numeric) <= 180 then (p #> '{delivery,agency,lng}') end
    ));
  end if;
  v_delivery := jsonb_strip_nulls(jsonb_build_object(
    'method', v_method,
    'destination', app_private.quote_text(p #>> '{delivery,destination}', 200, 'El destino'),
    'desiredDate', v_date,
    'pickupSlot', case when v_method = 'pickup' then app_private.quote_text(p #>> '{delivery,pickupSlot}', 60, 'El horario') end,
    'note', app_private.quote_text(p #>> '{delivery,note}', 1000, 'La nota'),
    'agency', v_agency
  ));

  -- Precios recalculados en el servidor
  v_priced := app_private.price_quote(p -> 'lines', v_method);

  loop
    c := app_private.new_quote_code();
    exit when not exists (select 1 from public.quotes q where q.code = c);
    v_try := v_try + 1;
    if v_try > 5 then
      raise exception using errcode = '40001', message = 'No pudimos generar el código. Inténtalo nuevamente.';
    end if;
  end loop;

  insert into public.quotes (code, created_at, customer, delivery, items, subtotal_cents, shipping_cents, total_cents, catalog_version)
  values (c, t, v_customer, v_delivery, v_priced -> 'items',
          (v_priced ->> 'subtotal_cents')::bigint, (v_priced ->> 'shipping_cents')::bigint, (v_priced ->> 'total_cents')::bigint,
          (select m.version from public.catalog_metadata m where m.id = 'public'));

  -- Conservación: 1 año (Política de privacidad). Limpieza ligera y ocasional.
  if random() < 0.05 then
    delete from public.quotes q where q.created_at < now() - interval '1 year';
  end if;

  return query select c, t, (v_priced ->> 'subtotal_cents')::bigint, (v_priced ->> 'shipping_cents')::bigint,
                      (v_priced ->> 'total_cents')::bigint, v_priced -> 'items';
end;
$$;
revoke all on function public.submit_quote(jsonb) from public, anon, authenticated;
grant execute on function public.submit_quote(jsonb) to anon, authenticated;
