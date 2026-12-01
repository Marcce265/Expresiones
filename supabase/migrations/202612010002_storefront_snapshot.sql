-- Expand: versioned public projection. Existing clients keep their privileges.
create schema if not exists storefront_private;
revoke all on schema storefront_private from public, anon, authenticated;

create function storefront_private.pick_fields(document jsonb, keys text[])
returns jsonb language sql immutable set search_path = ''
as $$
  select coalesce(jsonb_object_agg(key, document -> key), '{}'::jsonb)
  from unnest(keys) key where document ? key;
$$;

create function storefront_private.settings_projection(settings jsonb)
returns jsonb language sql immutable set search_path = ''
as $$
  select storefront_private.pick_fields(settings, array['whatsappNumber']) ||
    jsonb_build_object(
      'pickupLocation', storefront_private.pick_fields(settings -> 'pickupLocation', array['name','address','latitude','longitude']),
      'texts', coalesce((
        select jsonb_object_agg(key, value)
        from jsonb_each(case when jsonb_typeof(settings -> 'texts') = 'object' then settings -> 'texts' else '{}'::jsonb end)
        where key = any(array[
          'brand.name','brand.tagline','home.eyebrow','home.title','home.subtitle','home.heroImage',
          'home.searchHint','home.featuredTitle','home.sidebarTitle','home.sidebarBody','catalog.searchHint',
          'catalog.emptyTitle','catalog.emptyBody','quote.emptyTitle','quote.emptyBody','quote.noticeTitle',
          'quote.noticeBody','quote.priceNote','coordination.contactTitle','coordination.contactBody',
          'coordination.deliveryTitle','coordination.deliveryBody','coordination.pickupTitle','coordination.pickupBody',
          'coordination.shalomTitle','coordination.shalomBody','coordination.dateTitle','coordination.dateBody',
          'coordination.detailsTitle','coordination.detailsBody','coordination.detailsHint','coordination.capacityTitle',
          'review.title','review.body','review.messageTitle','review.messageBody','review.paymentNote',
          'review.contactTitle','help.eyebrow','help.title','help.body','help.bannerTitle','help.bannerBody',
          'help.privacyButton','help.contactButton','privacy.title','privacy.subtitle','privacy.updatedAt',
          'privacy.controlTitle','privacy.controlBody','privacy.clearButton'
        ]) and jsonb_typeof(value) = 'string'
      ), '{}'::jsonb),
      'checkoutFields', coalesce((
        select jsonb_agg(storefront_private.pick_fields(value,
          array['id','label','icon','hint','required','multiline','enabled','scope','inputType']) order by position)
        from jsonb_array_elements(case when jsonb_typeof(settings -> 'checkoutFields') = 'array'
          then settings -> 'checkoutFields' else '[]'::jsonb end) with ordinality item(value, position)
        where jsonb_typeof(value) = 'object' and value -> 'enabled' is distinct from 'false'::jsonb
      ), '[]'::jsonb)
    );
$$;

create function storefront_private.capacity_projection(capacity jsonb)
returns jsonb language sql stable set search_path = ''
as $$
  with days as (
    select ((now() at time zone 'America/Lima')::date + offset_days) as day
    from generate_series(0, case when capacity ->> 'horizonDays' ~ '^[0-9]{1,3}$'
      then least((capacity ->> 'horizonDays')::integer, 365) else 120 end) offset_days
  ), daily as (
    select day::text as date_key,
      capacity -> 'overridesByDate' -> day::text as override,
      capacity -> 'reservedPointsByDate' ->> day::text as reserved,
      capacity -> 'weeklyCapacityPoints' ->> extract(isodow from day)::integer::text as weekly
    from days
  )
  select storefront_private.pick_fields(capacity, array[
    'timezone','horizonDays','deliveryWeekdays','pickupTimeSlots','pickupTimeSlotsByWeekday','weeklyCapacityPoints'
  ]) || jsonb_build_object('availablePointsByDate', coalesce((
    select jsonb_object_agg(date_key, case when override -> 'isClosed' = 'true'::jsonb then 0 else greatest(0,
      coalesce(case when override ->> 'capacityPoints' ~ '^[0-9]{1,9}$' then (override ->> 'capacityPoints')::integer end,
        case when weekly ~ '^[0-9]{1,9}$' then weekly::integer end, 0)
      - coalesce(case when reserved ~ '^[0-9]{1,9}$' then reserved::integer end, 0)) end)
    from daily where override is not null or reserved is not null
  ), '{}'::jsonb));
$$;

create function public.get_public_storefront_snapshot_v1()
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

revoke all on all functions in schema storefront_private from public, anon, authenticated;
revoke all on function public.get_public_storefront_snapshot_v1() from public, anon, authenticated;
grant execute on function public.get_public_storefront_snapshot_v1() to anon, authenticated;
