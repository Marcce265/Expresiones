alter table public.catalog_metadata add column storefront_write_xid xid8;

create function storefront_private.lock_version(expected_version bigint)
returns void language plpgsql set search_path = ''
as $$
declare current_version bigint;
begin
  if not public.can_admin_write() then
    raise exception using errcode = '42501', message = 'Se requiere una cuenta administradora con MFA AAL2.';
  end if;
  select version into strict current_version from public.catalog_metadata where id = 'public' for update;
  if expected_version is distinct from current_version then
    raise exception using errcode = '40001', message = 'El escaparate cambió. Recarga antes de guardar.';
  end if;
end;
$$;

create function storefront_private.mark_changed()
returns void language sql set search_path = ''
as $$
  update public.catalog_metadata set
    version = version + 1, updated_at = now(), storefront_write_xid = pg_current_xact_id()
  where id = 'public' and storefront_write_xid is distinct from pg_current_xact_id();
$$;

create function storefront_private.bump_storefront_version()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform storefront_private.mark_changed();
  return null;
end;
$$;

create function public.admin_save_catalog_family_v1(expected_version bigint, payload jsonb)
returns table(id uuid, slug text, content_version bigint)
language plpgsql security definer set search_path = ''
as $$
declare saved record;
begin
  perform storefront_private.lock_version(expected_version);
  if payload is null or pg_column_size(payload) > 262144 then
    raise exception using errcode = '22023', message = 'El producto supera el límite de tamaño.';
  end if;
  select * into strict saved from public.admin_save_catalog_family(payload);
  return query select saved.id, saved.slug, version from public.catalog_metadata where public.catalog_metadata.id = 'public';
end;
$$;

create function public.admin_set_family_order_v1(expected_version bigint, category_slug text, family_slugs text[])
returns bigint language plpgsql security definer set search_path = ''
as $$
declare category_id_value uuid;
begin
  perform storefront_private.lock_version(expected_version);
  select id into category_id_value from public.categories where slug = category_slug;
  if category_id_value is null or coalesce(cardinality(family_slugs), 0) not between 1 and 1000
    or cardinality(family_slugs) <> (select count(distinct slug) from unnest(family_slugs) slug)
    or (select count(*) from public.families where category_id = category_id_value) <> cardinality(family_slugs)
    or (select count(*) from public.families where category_id = category_id_value and slug = any(family_slugs)) <> cardinality(family_slugs) then
    raise exception using errcode = '22023', message = 'Envía una vez cada familia de la categoría.';
  end if;
  update public.families f set sort_order = input.position - 1
  from unnest(family_slugs) with ordinality input(slug, position)
  where f.category_id = category_id_value and f.slug = input.slug;
  return (select version from public.catalog_metadata where id = 'public');
end;
$$;

create function storefront_private.valid_slots(slots jsonb)
returns boolean language sql immutable set search_path = ''
as $$
  select case when jsonb_typeof(slots) is distinct from 'array' then false else
    jsonb_array_length(slots) <= 48 and not exists (
      select from jsonb_array_elements_text(slots) slot
      where slot !~ '^(0[0-9]|1[0-9]|2[0-3]):[0-5][0-9] - (0[0-9]|1[0-9]|2[0-3]):[0-5][0-9]$'
        or left(slot, 5) >= right(slot, 5)
    ) end;
$$;

create function storefront_private.validate_document(target text, payload jsonb)
returns void language plpgsql set search_path = ''
as $$
declare entry record;
begin
  if jsonb_typeof(payload) is distinct from 'object' or pg_column_size(payload) > 65536 then
    raise exception using errcode = '22023', message = 'Documento inválido o demasiado grande.';
  end if;
  if target = 'settings' then
    if not (payload ?& array['whatsappNumber','pickupLocation','checkoutFields','texts'])
       or jsonb_typeof(payload -> 'whatsappNumber') is distinct from 'string'
       or payload ->> 'whatsappNumber' !~ '^[0-9]{9,15}$'
       or jsonb_typeof(payload -> 'pickupLocation') is distinct from 'object'
       or jsonb_typeof(payload -> 'checkoutFields') is distinct from 'array'
       or jsonb_typeof(payload -> 'texts') is distinct from 'object'
       or payload - array['whatsappNumber','pickupLocation','checkoutFields','texts'] <> '{}'::jsonb then
      raise exception using errcode = '22023', message = 'Configuración de tienda inválida.';
    end if;
    if exists (select from jsonb_each(payload -> 'texts')
      where jsonb_typeof(value) <> 'string' or char_length(value #>> '{}') > 2500)
      or jsonb_array_length(payload -> 'checkoutFields') > 40
      or exists (
        select from jsonb_array_elements(payload -> 'checkoutFields') as fields(field)
        where jsonb_typeof(field) <> 'object' or not (field ?& array['id','label'])
          or jsonb_typeof(field -> 'id') <> 'string' or field ->> 'id' !~ '^[A-Za-z0-9_-]{1,64}$'
          or jsonb_typeof(field -> 'label') <> 'string' or char_length(btrim(field ->> 'label')) not between 1 and 120
      ) or (select count(distinct field ->> 'id')
        from jsonb_array_elements(payload -> 'checkoutFields') as fields(field)) <> jsonb_array_length(payload -> 'checkoutFields') then
      raise exception using errcode = '22023', message = 'Textos o campos del checkout inválidos.';
    end if;
    return;
  end if;
  if target <> 'capacity' or payload ->> 'timezone' is distinct from 'America/Lima'
     or coalesce(payload ->> 'horizonDays', '') !~ '^[0-9]{1,3}$'
     or jsonb_typeof(payload -> 'weeklyCapacityPoints') is distinct from 'object'
     or jsonb_typeof(payload -> 'reservedPointsByDate') is distinct from 'object'
     or jsonb_typeof(payload -> 'overridesByDate') is distinct from 'object'
     or jsonb_typeof(payload -> 'deliveryWeekdays') is distinct from 'object'
     or jsonb_typeof(payload -> 'pickupTimeSlotsByWeekday') is distinct from 'object'
     or not storefront_private.valid_slots(payload -> 'pickupTimeSlots')
     or payload - array['timezone','horizonDays','weeklyCapacityPoints','reservedPointsByDate',
       'overridesByDate','deliveryWeekdays','pickupTimeSlots','pickupTimeSlotsByWeekday','updatedAt'] <> '{}'::jsonb then
    raise exception using errcode = '22023', message = 'El calendario de capacidad es inválido.';
  end if;
  if (payload ->> 'horizonDays')::integer not between 1 and 365
    or not ((payload -> 'weeklyCapacityPoints') ?& array['1','2','3','4','5','6','7'])
    or exists (select from jsonb_each(payload -> 'weeklyCapacityPoints')
      where key !~ '^[1-7]$' or jsonb_typeof(value) <> 'number' or value #>> '{}' !~ '^[0-9]{1,6}$')
    or not ((payload -> 'deliveryWeekdays') ?& array['pickup','shalom']) then
    raise exception using errcode = '22023', message = 'El calendario de capacidad está fuera de rango.';
  end if;
  for entry in select * from jsonb_each(payload -> 'deliveryWeekdays') loop
    if entry.key not in ('pickup','shalom') or jsonb_typeof(entry.value) <> 'array' then
      raise exception using errcode = '22023', message = 'Método de entrega inválido.';
    end if;
    if jsonb_array_length(entry.value) > 7 or exists (select from jsonb_array_elements(entry.value) day
      where jsonb_typeof(day) <> 'number' or day #>> '{}' !~ '^[1-7]$')
      or (select count(distinct day) from jsonb_array_elements(entry.value) day) <> jsonb_array_length(entry.value) then
      raise exception using errcode = '22023', message = 'Días de entrega inválidos.';
    end if;
  end loop;
  if exists (select from jsonb_each(payload -> 'pickupTimeSlotsByWeekday')
    where key !~ '^[1-7]$' or not storefront_private.valid_slots(value)) then
    raise exception using errcode = '22023', message = 'Horarios de recojo inválidos.';
  end if;
  for entry in
    select key, value, false as is_override from jsonb_each(payload -> 'reservedPointsByDate')
    union all select key, value, true from jsonb_each(payload -> 'overridesByDate')
  loop
    if entry.key !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or not pg_input_is_valid(entry.key, 'date') then
      raise exception using errcode = '22023', message = 'Fecha inválida.';
    end if;
    if (not entry.is_override and (jsonb_typeof(entry.value) <> 'number' or entry.value #>> '{}' !~ '^[0-9]{1,6}$'))
      or (entry.is_override and (jsonb_typeof(entry.value) <> 'object'
        or (entry.value ? 'isClosed' and jsonb_typeof(entry.value -> 'isClosed') <> 'boolean')
        or (entry.value ? 'capacityPoints' and coalesce(entry.value ->> 'capacityPoints', '') !~ '^[0-9]{1,6}$')
        or (entry.value ? 'reason' and (jsonb_typeof(entry.value -> 'reason') <> 'string' or char_length(entry.value ->> 'reason') > 500)))) then
      raise exception using errcode = '22023', message = 'Puntos o cierre de capacidad inválidos.';
    end if;
  end loop;
end;
$$;

create function public.admin_save_storefront_document_v1(expected_version bigint, target text, payload jsonb)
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

create table storefront_private.consent_rate(
  subject text not null,
  hour_start timestamptz not null,
  attempts int not null,
  primary key(subject, hour_start)
);
alter table storefront_private.consent_rate enable row level security;

create function public.record_legal_consent_v1(request_id uuid, consent_context text, client_hash text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  previous_context text;
  accepted_count int;
  window_start timestamptz := date_trunc('hour', now(), 'UTC');
begin
  if request_id is null or consent_context is null or consent_context not in ('checkout_coordination','cookie_notice')
    or client_hash is null or client_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'Consentimiento inválido.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(request_id::text, 0));
  select context into previous_context from public.legal_consents where id = request_id and user_id is null;
  if found then
    if previous_context is distinct from consent_context then
      raise exception using errcode = '22023', message = 'La solicitud ya se usó con otro contexto.';
    end if;
    return request_id;
  end if;
  insert into storefront_private.consent_rate as rate(subject,hour_start,attempts)
    values ('global', window_start, 1)
    on conflict(subject,hour_start) do update set attempts = rate.attempts + 1
    returning attempts into accepted_count;
  if accepted_count > 600 then raise exception using errcode = 'PT429', message = 'Límite de solicitudes.'; end if;
  if accepted_count = 1 then
    delete from storefront_private.consent_rate where hour_start < window_start - interval '48 hours';
  end if;
  insert into storefront_private.consent_rate as rate(subject,hour_start,attempts)
    values (client_hash, window_start, 1)
    on conflict(subject,hour_start) do update set attempts = rate.attempts + 1
    returning attempts into accepted_count;
  if accepted_count > 8 then raise exception using errcode = 'PT429', message = 'Límite de solicitudes.'; end if;
  insert into public.legal_consents(id, context, terms_accepted, privacy_accepted)
    values(request_id, consent_context, true, true);
  return request_id;
end;
$$;

revoke all on all functions in schema storefront_private from public, anon, authenticated;
revoke all on all tables in schema storefront_private from public, anon, authenticated;
revoke all on function public.admin_save_catalog_family_v1(bigint,jsonb),
  public.admin_set_family_order_v1(bigint,text,text[]),
  public.admin_save_storefront_document_v1(bigint,text,jsonb),
  public.record_legal_consent_v1(uuid,text,text) from public, anon, authenticated;
grant execute on function public.record_legal_consent_v1(uuid,text,text) to service_role;
-- Administrative execution is granted with the web-only contract below.
