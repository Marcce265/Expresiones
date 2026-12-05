-- Reuse the baseline document contract and narrow the editable surface.
alter function storefront_private.validate_document(text,jsonb) rename to validate_baseline_document;

alter function storefront_private.settings_projection(jsonb) rename to settings_base_projection;

create function storefront_private.settings_projection(settings jsonb)
returns jsonb language sql immutable set search_path = ''
as $$
  with old_projection as (select storefront_private.settings_base_projection(settings) as data),
  typed_fields as (
    select value, position, row_number() over (partition by lower(value ->> 'id') order by position) as occurrence
    from old_projection, jsonb_array_elements(data -> 'checkoutFields') with ordinality as fields(value,position)
    where jsonb_typeof(value -> 'id')='string' and value ->> 'id' ~ '^[A-Za-z0-9_-]{1,64}$'
      and jsonb_typeof(value -> 'label')='string' and char_length(btrim(value ->> 'label')) between 1 and 120
  )
  select jsonb_build_object('texts',data -> 'texts',
    'pickupLocation', jsonb_strip_nulls(jsonb_build_object(
      'name',case when jsonb_typeof(data #> '{pickupLocation,name}')='string' then data #> '{pickupLocation,name}' end,
      'address',case when jsonb_typeof(data #> '{pickupLocation,address}')='string' then data #> '{pickupLocation,address}' end,
      'latitude',case when jsonb_typeof(data #> '{pickupLocation,latitude}')='number'
        then case when abs((data #>> '{pickupLocation,latitude}')::numeric) <= 90 then data #> '{pickupLocation,latitude}' end end,
      'longitude',case when jsonb_typeof(data #> '{pickupLocation,longitude}')='number'
        then case when abs((data #>> '{pickupLocation,longitude}')::numeric) <= 180 then data #> '{pickupLocation,longitude}' end end
    )),
    'checkoutFields', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id',value -> 'id','label',value -> 'label',
      'icon',case when jsonb_typeof(value -> 'icon')='string' then value -> 'icon' end,
      'hint',case when jsonb_typeof(value -> 'hint')='string' then value -> 'hint' end,
      'required',value -> 'required' is not distinct from 'true'::jsonb,
      'multiline',value -> 'multiline' is not distinct from 'true'::jsonb,
      'enabled',true,
      'scope',case when value ->> 'scope' in ('pickup','shalom') then value ->> 'scope' else 'both' end,
      'inputType',case when value ->> 'inputType' in ('lettersOnly','numbersOnly') then value ->> 'inputType' else 'any' end
    )) order by position) from typed_fields
    where occurrence=1 and lower(value ->> 'id') not in ('name','surname','phone','dni','method','date','slot','agencyid','note')), '[]'::jsonb)
  ) || case when data ->> 'whatsappNumber' ~ '^[0-9]{9,15}$' then jsonb_build_object('whatsappNumber',data ->> 'whatsappNumber') else '{}'::jsonb end
  from old_projection;
$$;

create function storefront_private.disjoint_pickup_slots(slots jsonb)
returns boolean language sql immutable set search_path = ''
as $$
  select case when not storefront_private.valid_slots(slots) then false else not exists (
    select from (
      select left(slot,5) as starts_at, lag(right(slot,5)) over (order by slot) as previous_end
      from jsonb_array_elements_text(slots) slot
    ) intervals where starts_at < previous_end
  ) end;
$$;

create function storefront_private.validate_document(target text, payload jsonb)
returns void language plpgsql set search_path = ''
as $$
declare
  location jsonb := payload -> 'pickupLocation';
  hero text := payload #>> '{texts,home.heroImage}';
begin
  perform storefront_private.validate_baseline_document(target, payload - 'minimumLeadDays');
  if target = 'settings' then
    if octet_length(payload::text) > 65536 or octet_length((payload -> 'texts')::text) > 16384
      or payload ? 'minimumLeadDays'
      or location - array['name','address','latitude','longitude'] <> '{}'::jsonb
      or exists (select from jsonb_each(location) where case key
        when 'latitude' then case jsonb_typeof(value) when 'null' then false when 'number' then abs((value #>> '{}')::numeric) > 90 else true end
        when 'longitude' then case jsonb_typeof(value) when 'null' then false when 'number' then abs((value #>> '{}')::numeric) > 180 else true end
        else jsonb_typeof(value) <> 'string' or char_length(value #>> '{}') > 250 end)
      or (jsonb_typeof(location -> 'latitude') is not distinct from 'number') <>
         (jsonb_typeof(location -> 'longitude') is not distinct from 'number')
      or payload -> 'texts' <> storefront_private.settings_projection(payload) -> 'texts'
      or exists (select from jsonb_array_elements(payload -> 'checkoutFields') field
        where field - array['id','label','icon','hint','required','multiline','enabled','scope','inputType'] <> '{}'::jsonb
          or lower(field ->> 'id') in ('name','surname','phone','dni','method','date','slot','agencyid','note')
          or exists (select from jsonb_each(field)
            where case key
              when 'scope' then jsonb_typeof(value) <> 'string' or value #>> '{}' not in ('both','pickup','shalom')
              when 'inputType' then jsonb_typeof(value) <> 'string' or value #>> '{}' not in ('any','lettersOnly','numbersOnly')
              when 'icon' then jsonb_typeof(value) <> 'string' or char_length(value #>> '{}') > 40
              when 'hint' then jsonb_typeof(value) <> 'string' or char_length(value #>> '{}') > 250
              when 'required' then jsonb_typeof(value) <> 'boolean'
              when 'enabled' then jsonb_typeof(value) <> 'boolean'
              when 'multiline' then jsonb_typeof(value) <> 'boolean'
              else false end))
      or (select count(distinct lower(field ->> 'id'))
          from jsonb_array_elements(payload -> 'checkoutFields') field) <> jsonb_array_length(payload -> 'checkoutFields')
      or (coalesce(hero,'') <> '' and not (
        hero in ('assets/images/catalog_hero.jpg','assets/images/catalog_hero.webp')
        or (hero ~* '^[a-z0-9_][a-z0-9_. /-]{0,239}\.(jpg|jpeg|png|webp)$'
          and hero !~ '(^|/)(\.{1,2}|)(/|$)'
          and exists (select from storage.objects where bucket_id='catalog' and name=hero))
      ))
    then raise exception using errcode='22023', message='Revisa los textos públicos, la imagen, la ubicación y los campos del formulario.'; end if;
    return;
  end if;
  if octet_length(payload::text) > 65536
    or jsonb_typeof(payload -> 'horizonDays') <> 'number'
    or (payload ? 'minimumLeadDays' and
      (jsonb_typeof(payload -> 'minimumLeadDays') <> 'number' or payload ->> 'minimumLeadDays' !~ '^([0-9]|[1-8][0-9]|90)$'))
    or (case when payload ->> 'minimumLeadDays' ~ '^([0-9]|[1-8][0-9]|90)$'
    then (payload ->> 'minimumLeadDays')::integer > (payload ->> 'horizonDays')::integer else false end)
    or not storefront_private.disjoint_pickup_slots(payload -> 'pickupTimeSlots')
    or exists (select from jsonb_each(payload -> 'pickupTimeSlotsByWeekday') where not storefront_private.disjoint_pickup_slots(value))
    or exists (select from jsonb_each(payload -> 'overridesByDate')
      where value - array['capacityPoints','isClosed','reason'] <> '{}'::jsonb
        or (value ? 'capacityPoints' and jsonb_typeof(value -> 'capacityPoints') <> 'number')
        or (value -> 'isClosed' is distinct from 'true'::jsonb and not value ? 'capacityPoints'))
  then raise exception using errcode='22023', message='Revisa los horarios, las fechas y la anticipación del calendario.'; end if;
end;
$$;

-- Keep reservations and legacy-only copy when replacing the web editor fields.
create or replace function public.admin_save_storefront_document_v1(expected_version bigint, target text, payload jsonb)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  saved jsonb;
  private_texts jsonb;
  updated jsonb;
begin
  perform storefront_private.lock_version(expected_version);
  if target is null or target not in ('settings','capacity') then
    raise exception using errcode='22023', message='Documento desconocido.';
  end if;
  perform storefront_private.validate_document(target,payload);
  if target = 'settings' then
    select data into strict saved from public.site_settings where id='public';
    private_texts := case when jsonb_typeof(saved -> 'texts')='object'
      then (saved -> 'texts') - array(select jsonb_object_keys(storefront_private.settings_projection(saved) -> 'texts')) else '{}'::jsonb end;
    updated := saved || payload || jsonb_build_object('texts', private_texts || (payload -> 'texts'));
    if updated is distinct from saved then
      update public.site_settings set data=updated where id='public';
    end if;
  else
    select data into strict saved from public.availability where id='public';
    if coalesce(saved -> 'reservedPointsByDate','{}'::jsonb) <> (payload -> 'reservedPointsByDate') then
      raise exception using errcode='22023', message='Las reservas existentes solo se pueden consultar.';
    end if;
    updated := saved || (payload - 'updatedAt');
    if updated is distinct from saved then
      update public.availability set data=updated || jsonb_build_object('updatedAt',now()) where id='public';
    end if;
  end if;
  return (select version from public.catalog_metadata where id='public');
end;
$$;

create function public.admin_get_storefront_document_v1(target text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  document jsonb;
  images jsonb := '[]';
begin
  if not public.can_admin_write() then raise exception using errcode='42501', message='Se requiere AAL2.'; end if;
  if target = 'settings' then
    select storefront_private.settings_projection(data) || jsonb_build_object('checkoutFields',data -> 'checkoutFields')
      into document from public.site_settings where id='public';
    select coalesce(jsonb_agg(name order by name),'[]') into images from (
      select distinct name from storage.objects
      where bucket_id='catalog' and name ~* '\.(jpg|jpeg|png|webp)$' and name !~ '(thumb|miniatura)\.webp$'
      order by name limit 80
    ) listed;
  elsif target = 'capacity' then
    select data into document from public.availability where id='public';
  else raise exception using errcode='22023', message='Documento desconocido.';
  end if;
  return jsonb_build_object('data',coalesce(document,'{}'), 'images',images,
    'version',(select version from public.catalog_metadata where id='public'));
end;
$$;

create function public.admin_list_audit_v1(before_id bigint default null)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.can_admin_write() then raise exception using errcode='42501', message='Se requiere AAL2.'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(entry) order by id desc),'[]')
    from (select id, action, resource_type, resource_label, actor_email, changed_sections, created_at
      from public.admin_audit_logs where before_id is null or id < before_id
      order by id desc limit 26) entry);
end;
$$;

alter function storefront_private.capacity_projection(jsonb) rename to capacity_base_projection;
create function storefront_private.capacity_projection(capacity jsonb)
returns jsonb language sql stable set search_path = ''
as $$
  select storefront_private.capacity_base_projection(capacity) ||
    case when jsonb_typeof(capacity -> 'minimumLeadDays')='number'
      and capacity ->> 'minimumLeadDays' ~ '^([0-9]|[1-8][0-9]|90)$'
      then jsonb_build_object('minimumLeadDays',capacity -> 'minimumLeadDays') else '{}'::jsonb end;
$$;

-- The existing snapshot function is SQL and must bind to the new projection.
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

revoke all on function storefront_private.validate_document(text,jsonb),
  storefront_private.disjoint_pickup_slots(jsonb), storefront_private.capacity_projection(jsonb),
  storefront_private.settings_projection(jsonb),
  public.admin_get_storefront_document_v1(text), public.admin_list_audit_v1(bigint) from public,anon,authenticated;
grant execute on function public.admin_get_storefront_document_v1(text), public.admin_list_audit_v1(bigint) to authenticated;
