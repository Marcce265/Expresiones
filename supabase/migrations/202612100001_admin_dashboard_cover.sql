create function public.admin_get_dashboard_v1()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.can_admin_write() then
    raise exception using errcode = '42501', message = 'Se requiere AAL2.';
  end if;

  return (
    select jsonb_build_object(
      'version', metadata.version,
      'productCount', (select count(*) from public.families),
      'email', auth.jwt() ->> 'email',
      'cover', jsonb_build_object(
        'description', settings.data #>> '{texts,admin.homeDescription}',
        'eyebrow', settings.data #>> '{texts,home.eyebrow}',
        'title', settings.data #>> '{texts,home.title}',
        'subtitle', settings.data #>> '{texts,home.subtitle}',
        'image', settings.data #>> '{texts,home.heroImage}'
      )
    )
    from public.catalog_metadata metadata
    join public.site_settings settings on settings.id = metadata.id
    where metadata.id = 'public'
  );
end;
$$;

create function public.admin_save_cover_v1(expected_version bigint, copy jsonb, batch_id text)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  detail_path text;
  old_data jsonb;
  texts jsonb;
begin
  perform storefront_private.lock_version(expected_version);

  if jsonb_typeof(copy) is distinct from 'object'
      or not (copy ?& array['description','eyebrow','title','subtitle'])
      or copy - array['description','eyebrow','title','subtitle'] <> '{}'::jsonb
      or exists (
        select from jsonb_each(copy)
        where jsonb_typeof(value) <> 'string' or char_length(btrim(value #>> '{}')) not between 1 and 250
      ) then
    raise exception using errcode = '22023', message = 'Revisa los textos de portada.';
  end if;

  if batch_id is not null then
    detail_path := storefront_private.catalog_image_path(batch_id, 'detail');
    perform 1 from storefront_private.catalog_image_batches batch
      where batch.batch = batch_id and batch.owner = auth.uid()
        and batch.committed_at is null and batch.cancelled_at is null
        and batch.created_at > statement_timestamp() - interval '15 minutes'
      for update;
    if not found or not exists (
      select from storage.objects
      where bucket_id = 'catalog' and name = detail_path
        and metadata ->> 'mimetype' = 'image/webp' and owner_id = auth.uid()::text
        and (metadata ->> 'size')::bigint between 1 and 8388608
    ) then
      raise exception using errcode = '22023', message = 'La carga venció o falta el archivo WebP.';
    end if;
  end if;

  select data into strict old_data from public.site_settings where id = 'public' for update;
  texts := case when jsonb_typeof(old_data -> 'texts') = 'object'
    then old_data -> 'texts' else '{}'::jsonb end;
  texts := texts || jsonb_build_object(
    'admin.homeDescription', btrim(copy ->> 'description'),
    'home.eyebrow', btrim(copy ->> 'eyebrow'),
    'home.title', btrim(copy ->> 'title'),
    'home.subtitle', btrim(copy ->> 'subtitle')
  );
  if detail_path is not null then
    texts := texts || jsonb_build_object('home.heroImage', detail_path);
    update storefront_private.catalog_image_batches
      set committed_at = clock_timestamp() where batch = batch_id;
  end if;

  if jsonb_set(old_data, '{texts}', texts) is distinct from old_data then
    update public.site_settings set data = jsonb_set(old_data, '{texts}', texts) where id = 'public';
  end if;
  return (select version from public.catalog_metadata where id = 'public');
end;
$$;

revoke all on function public.admin_get_dashboard_v1(), public.admin_save_cover_v1(bigint,jsonb,text)
  from public, anon, authenticated;
grant execute on function public.admin_get_dashboard_v1(), public.admin_save_cover_v1(bigint,jsonb,text)
  to authenticated;
