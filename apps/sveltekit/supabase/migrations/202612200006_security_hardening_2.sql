-- Refuerzo de seguridad tras la auditoría completa del 2026-12-20.
--  1. Popularidad: el público ya no puede sumar «complete» ni cantidades enormes; las ventas
--     cotizadas se cuentan dentro de submit_quote.
--  2. Huella de IP: cf-connecting-ip (Cloudflare la reescribe), si falta el ÚLTIMO salto de
--     x-forwarded-for; IPv6 agrupada por /64; HMAC con secreto (ya no es reversible).
--     Además, tope global por hora para cotizaciones y reclamos.
--  3. Los intentos rechazados cuentan para el límite: el error se devuelve como dato (columna
--     «error») en lugar de abortar la transacción, así el contador y el aviso se guardan.
--  4. Retención garantizada con pg_cron (diaria), no al azar.
--  5. Auditoría de cambios en cotizaciones y reclamos; la fecha de respuesta la pone la base.
--  6. No se cotizan familias de categorías ocultas.
--  7. Tamaño máximo del JSON recibido y guardado.
-- 10. Código COT con bytes aleatorios sin sesgo.
-- 12. Secuencias sin permisos para anon/authenticated.
-- 14. Las rutas de imagen no aceptan URLs con esquema (javascript:, https:, data:).
--  9. Funciones internas sin EXECUTE para anon/authenticated.

create extension if not exists pg_cron with schema pg_catalog;

-- ── 2. Huella de IP con secreto ──────────────────────────────────────────
create table if not exists app_private.secrets (
  name text primary key,
  value bytea not null
);
alter table app_private.secrets enable row level security;
revoke all on app_private.secrets from public, anon, authenticated;
insert into app_private.secrets (name, value)
values ('ip_pepper', extensions.gen_random_bytes(32))
on conflict (name) do nothing;

create or replace function app_private.client_hash()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  h jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  xff text := coalesce(h ->> 'x-forwarded-for', '');
  ip text := coalesce(
    nullif(btrim(h ->> 'cf-connecting-ip'), ''),
    nullif(btrim(reverse(split_part(reverse(xff), ',', 1))), ''),
    'sin-ip'
  );
  pepper bytea := (select s.value from app_private.secrets s where s.name = 'ip_pepper');
begin
  if ip like '%:%' then
    begin
      ip := host(set_masklen(ip::inet, 64)::cidr);
    exception when others then
      ip := 'ipv6-invalida';
    end;
  end if;
  return encode(extensions.hmac(convert_to(ip, 'UTF8'), coalesce(pepper, '\x00'::bytea), 'sha256'), 'hex');
end;
$$;
revoke all on function app_private.client_hash() from public, anon, authenticated;

-- Tope global (todas las IP juntas) para frenar ataques desde muchas direcciones.
create or replace function app_private.take_global_limit(p_bucket text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  n integer;
begin
  insert into app_private.rate_limit_hits (bucket, client_hash, window_start, hits)
  values (p_bucket, 'global', w, 1)
  on conflict (bucket, client_hash, window_start) do update set hits = app_private.rate_limit_hits.hits + 1
  returning hits into n;
  if n = p_max + 1 then
    insert into public.security_events (kind, client_hash, detail)
    values ('limite_superado', 'global', p_bucket || ': más de ' || p_max || ' en ' || p_window_seconds || ' s (todas las IP)');
  end if;
  return n <= p_max;
end;
$$;
revoke all on function app_private.take_global_limit(text, integer, integer) from public, anon, authenticated;

-- ── 10. Código COT sin sesgo ──────────────────────────────────────────────
create or replace function app_private.new_quote_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  b bytea;
  c text := '';
  i integer;
  v integer;
begin
  while char_length(c) < 8 loop
    b := extensions.gen_random_bytes(16);
    for i in 0..15 loop
      v := get_byte(b, i);
      -- 248 = 8 × 31: descartar el resto evita que unas letras salgan más que otras.
      if v < 248 and char_length(c) < 8 then
        c := c || substr(alphabet, (v % 31) + 1, 1);
      end if;
    end loop;
  end loop;
  return 'COT-' || left(c, 4) || '-' || right(c, 4);
end;
$$;
revoke all on function app_private.new_quote_code() from public, anon, authenticated;

-- ── 6. Solo familias públicas (familia y categoría activas) ──────────────
-- price_quote se redefine con is_family_public(); resto idéntico a 202612200005.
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

-- ── 7. Tamaño máximo de lo guardado ───────────────────────────────────────
alter table public.quotes drop constraint if exists quotes_size;
alter table public.quotes add constraint quotes_size check (
  octet_length(customer::text) <= 16384 and octet_length(delivery::text) <= 8192 and octet_length(items::text) <= 200000
);

-- ── 3. Cotización: lógica interna (lanza errores) y envoltorio público (los devuelve) ──
create or replace function app_private.submit_quote_inner(p jsonb)
returns table (code text, created_at timestamptz, subtotal_cents bigint, shipping_cents bigint, total_cents bigint, items jsonb)
language plpgsql
volatile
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
  it jsonb;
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
      'lat', case when jsonb_typeof(p #> '{delivery,agency,lat}') = 'number' and (p #>> '{delivery,agency,lat}') ~ '^-?[0-9]{1,3}(\.[0-9]{1,12})?$' and abs((p #>> '{delivery,agency,lat}')::numeric) <= 90 then (p #> '{delivery,agency,lat}') end,
      'lng', case when jsonb_typeof(p #> '{delivery,agency,lng}') = 'number' and (p #>> '{delivery,agency,lng}') ~ '^-?[0-9]{1,3}(\.[0-9]{1,12})?$' and abs((p #>> '{delivery,agency,lng}')::numeric) <= 180 then (p #> '{delivery,agency,lng}') end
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

  -- «Más pedidos»: las unidades cotizadas se cuentan aquí (ya no desde el navegador).
  for it in select value from jsonb_array_elements(v_priced -> 'items') loop
    perform metrics_private.record_product_popularity(it ->> 'family_slug', 'complete', least((it ->> 'quantity')::integer, 10000));
  end loop;

  return query select c, t, (v_priced ->> 'subtotal_cents')::bigint, (v_priced ->> 'shipping_cents')::bigint,
                      (v_priced ->> 'total_cents')::bigint, v_priced -> 'items';
end;
$$;
revoke all on function app_private.submit_quote_inner(jsonb) from public, anon, authenticated;

drop function if exists public.submit_quote(jsonb);
create function public.submit_quote(p jsonb)
returns table (code text, created_at timestamptz, subtotal_cents bigint, shipping_cents bigint, total_cents bigint, items jsonb, error text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p is null or octet_length(p::text) > 65536 then
    return query select null::text, null::timestamptz, null::bigint, null::bigint, null::bigint, null::jsonb, 'La cotización es demasiado grande.'::text;
    return;
  end if;
  if not app_private.take_rate_limit('cotizaciones', 20, 3600)
     or not app_private.take_global_limit('cotizaciones_global', 400, 3600) then
    return query select null::text, null::timestamptz, null::bigint, null::bigint, null::bigint, null::jsonb,
      'Demasiadas cotizaciones en este momento. Intenta más tarde o escríbenos por WhatsApp.'::text;
    return;
  end if;
  begin
    return query select i.code, i.created_at, i.subtotal_cents, i.shipping_cents, i.total_cents, i.items, null::text
                 from app_private.submit_quote_inner(p) i;
  exception
    when sqlstate '22023' or sqlstate 'P0002' or sqlstate '40001' then
      return query select null::text, null::timestamptz, null::bigint, null::bigint, null::bigint, null::jsonb, sqlerrm::text;
    when others then
      return query select null::text, null::timestamptz, null::bigint, null::bigint, null::bigint, null::jsonb,
        'Revisa los datos de tu cotización e inténtalo nuevamente.'::text;
  end;
end;
$$;
revoke all on function public.submit_quote(jsonb) from public, anon, authenticated;
grant execute on function public.submit_quote(jsonb) to anon, authenticated;

-- ── 3. Libro de Reclamaciones: mismo esquema ─────────────────────────────
create or replace function app_private.submit_complaint_inner(p jsonb)
returns table (code text, created_at timestamptz)
language plpgsql
volatile
set search_path = ''
as $$
declare
  n bigint;
  c text;
  t timestamptz := now();
  v_amount numeric;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception using errcode = '22023', message = 'Hoja inválida.';
  end if;
  begin
    v_amount := nullif(btrim(coalesce(p ->> 'amount', '')), '')::numeric;
  exception when others then
    raise exception using errcode = '22023', message = 'El monto no es válido.';
  end;
  c := 'tmp-' || gen_random_uuid()::text;
  begin
    insert into public.complaints (
      code, created_at, kind, consumer_name, doc_type, doc_number, address, phone, email,
      is_minor, guardian_name, good_type, amount, good_description, detail, request
    ) values (
      c, t,
      lower(btrim(coalesce(p ->> 'kind', ''))),
      btrim(coalesce(p ->> 'consumer_name', '')),
      btrim(coalesce(p ->> 'doc_type', '')),
      upper(btrim(coalesce(p ->> 'doc_number', ''))),
      btrim(coalesce(p ->> 'address', '')),
      btrim(coalesce(p ->> 'phone', '')),
      lower(btrim(coalesce(p ->> 'email', ''))),
      coalesce((p ->> 'is_minor')::boolean, false),
      nullif(btrim(coalesce(p ->> 'guardian_name', '')), ''),
      lower(btrim(coalesce(p ->> 'good_type', ''))),
      v_amount,
      btrim(coalesce(p ->> 'good_description', '')),
      btrim(coalesce(p ->> 'detail', '')),
      btrim(coalesce(p ->> 'request', ''))
    );
  exception
    when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range then
      raise exception using errcode = '22023', message = 'Revisa los datos de la hoja: hay un campo incompleto o con caracteres no permitidos.';
  end;
  n := nextval('public.complaints_seq');
  update public.complaints set code = 'LR-' || to_char(t at time zone 'America/Lima', 'YYYY') || '-' || lpad(n::text, 6, '0')
  where public.complaints.code = c
  returning public.complaints.code into c;
  return query select c, t;
end;
$$;
revoke all on function app_private.submit_complaint_inner(jsonb) from public, anon, authenticated;

drop function if exists public.submit_complaint(jsonb);
create function public.submit_complaint(p jsonb)
returns table (code text, created_at timestamptz, error text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p is null or octet_length(p::text) > 32768 then
    return query select null::text, null::timestamptz, 'La hoja es demasiado grande.'::text;
    return;
  end if;
  if not app_private.take_rate_limit('reclamos', 5, 3600)
     or not app_private.take_global_limit('reclamos_global', 100, 3600) then
    return query select null::text, null::timestamptz,
      'Demasiadas hojas en este momento. Intenta más tarde o escríbenos por WhatsApp.'::text;
    return;
  end if;
  begin
    return query select i.code, i.created_at, null::text from app_private.submit_complaint_inner(p) i;
  exception
    when sqlstate '22023' then
      return query select null::text, null::timestamptz, sqlerrm::text;
    when others then
      return query select null::text, null::timestamptz,
        'Revisa los datos de la hoja: hay un campo incompleto o con caracteres no permitidos.'::text;
  end;
end;
$$;
revoke all on function public.submit_complaint(jsonb) from public, anon, authenticated;
grant execute on function public.submit_complaint(jsonb) to anon, authenticated;

-- ── 1 y 9. Métricas públicas: envoltorios con privilegios propios ─────────
create or replace function public.record_product_popularity(p_product_slug text, p_action text, p_quantity integer default 1)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a text := lower(btrim(coalesce(p_action, '')));
begin
  -- «complete» solo lo registra submit_quote; desde el navegador se ignora.
  if a not in ('view', 'add') then return; end if;
  if not app_private.take_rate_limit('popularidad', 120, 600) then return; end if;
  perform metrics_private.record_product_popularity(p_product_slug, a, least(greatest(coalesce(p_quantity, 1), 1), 100));
end;
$$;
revoke all on function public.record_product_popularity(text, text, integer) from public, anon, authenticated;
grant execute on function public.record_product_popularity(text, text, integer) to anon, authenticated;

create or replace function public.record_commerce_event(p_event text, p_key text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app_private.take_rate_limit('metricas', 120, 600) then return; end if;
  perform metrics_private.record_commerce_event(p_event, p_key);
end;
$$;
revoke all on function public.record_commerce_event(text, text) from public, anon, authenticated;
grant execute on function public.record_commerce_event(text, text) to anon, authenticated;

revoke execute on function metrics_private.record_product_popularity(text, text, integer) from public, anon, authenticated;
revoke execute on function metrics_private.record_commerce_event(text, text) from public, anon, authenticated;
revoke execute on function app_private.take_rate_limit(text, integer, integer) from public, anon, authenticated;

-- ── 5. Auditoría y fechas puestas por la base ────────────────────────────
create or replace function app_private.stamp_status_dates()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_table_name = 'complaints' then
    if new.response is distinct from old.response or new.status is distinct from old.status then
      new.responded_at := case when new.status = 'respondido' then now() else null end;
    else
      new.responded_at := old.responded_at;
    end if;
  elsif tg_table_name = 'quotes' then
    if new.status is distinct from old.status or new.status_note is distinct from old.status_note then
      new.status_changed_at := now();
    else
      new.status_changed_at := old.status_changed_at;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function app_private.stamp_status_dates() from public, anon, authenticated;

drop trigger if exists complaints_stamp_dates on public.complaints;
create trigger complaints_stamp_dates before update on public.complaints
  for each row execute function app_private.stamp_status_dates();
drop trigger if exists quotes_stamp_dates on public.quotes;
create trigger quotes_stamp_dates before update on public.quotes
  for each row execute function app_private.stamp_status_dates();

drop trigger if exists complaints_admin_audit on public.complaints;
create trigger complaints_admin_audit after update on public.complaints
  for each row execute function public.capture_admin_audit();
drop trigger if exists quotes_admin_audit on public.quotes;
create trigger quotes_admin_audit after update on public.quotes
  for each row execute function public.capture_admin_audit();

-- ── 12. Secuencias ────────────────────────────────────────────────────────
revoke all on all sequences in schema public from anon, authenticated;

-- ── 14. Rutas de imagen relativas (sin esquema) ──────────────────────────
alter table public.families drop constraint if exists families_paths_relative;
alter table public.families add constraint families_paths_relative check (
  (cover_path is null or cover_path !~* '^[a-z][a-z0-9+.-]*:') and
  (cover_thumb_path is null or cover_thumb_path !~* '^[a-z][a-z0-9+.-]*:') and
  (cover_detail_path is null or cover_detail_path !~* '^[a-z][a-z0-9+.-]*:')
);
alter table public.variants drop constraint if exists variants_paths_relative;
alter table public.variants add constraint variants_paths_relative check (
  (image_path is null or image_path !~* '^[a-z][a-z0-9+.-]*:') and
  (thumb_path is null or thumb_path !~* '^[a-z][a-z0-9+.-]*:') and
  (detail_path is null or detail_path !~* '^[a-z][a-z0-9+.-]*:')
);

-- ── 4. Retención diaria (03:15 hora de Lima = 08:15 UTC) ─────────────────
create or replace function app_private.apply_retention()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from app_private.rate_limit_hits where window_start < now() - interval '1 day';
  delete from public.security_events where at < now() - interval '180 days';
  delete from public.legal_consents where accepted_at < now() - interval '2 years';
  delete from public.quotes where created_at < now() - interval '1 year';
  delete from public.commerce_event_counts
   where day < (now() at time zone 'America/Lima')::date - 180 and event in ('search', 'zero_result_search');
end;
$$;
revoke all on function app_private.apply_retention() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'retencion_diaria') then
    perform cron.unschedule('retencion_diaria');
  end if;
  perform cron.schedule('retencion_diaria', '15 8 * * *', 'select app_private.apply_retention();');
end;
$$;

-- ── Correo del reclamo sin ? & = # (evita añadir destinatarios al «Responder por correo») ──
alter table public.complaints drop constraint if exists complaints_email_check;
alter table public.complaints add constraint complaints_email_check
  check (char_length(email) <= 120 and email ~* '^[^@\s<>?&=#]+@[^@\s<>?&=#]+\.[a-z]{2,}$');
