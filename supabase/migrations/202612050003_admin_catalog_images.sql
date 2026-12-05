create table storefront_private.catalog_image_batches (
  batch text primary key check (batch ~ '^[0-9]{13}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  owner uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  family_id uuid,
  variant_id uuid,
  committed_at timestamptz,
  cancelled_at timestamptz,
  unreferenced_at timestamptz
);
alter table storefront_private.catalog_image_batches enable row level security;
revoke all on storefront_private.catalog_image_batches from public, anon, authenticated;

create function storefront_private.catalog_image_path(batch text, derivative text)
returns text language sql immutable set search_path = ''
as $$ select 'admin-images/v1/' || batch || '/' || derivative || '.webp' $$;

create function storefront_private.catalog_image_reference(path text)
returns boolean language sql stable set search_path = ''
as $$
  select exists (
    select from public.families where path in (cover_path, cover_thumb_path, cover_detail_path)
  ) or exists (
    select from public.variants where path in (image_path, thumb_path, detail_path)
  ) or exists (
    select from public.site_settings
    where jsonb_path_exists(data, '$.** ? (@ == $path)', jsonb_build_object('path',path))
  )
$$;

create function public.can_manage_catalog_image_v1(object_path text, operation text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.can_admin_write() and object_path ~ '^admin-images/v1/[^/]+/(detail|thumb)\.webp$'
    and exists (
      select from storefront_private.catalog_image_batches b
      where b.batch = split_part(object_path, '/', 3)
        and case operation
          when 'upload' then b.owner = auth.uid() and b.committed_at is null
            and b.cancelled_at is null and b.created_at > statement_timestamp() - interval '15 minutes'
          when 'delete' then not storefront_private.catalog_image_reference(object_path)
            and ((b.owner = auth.uid() and b.cancelled_at is not null)
              or b.unreferenced_at <= statement_timestamp() - interval '7 days')
          else false
        end
    )
$$;

create policy catalog_managed_images_insert on storage.objects as restrictive
  for insert to authenticated with check (
    bucket_id <> 'catalog' or name not like 'admin-images/v1/%' or public.can_manage_catalog_image_v1(name,'upload')
  );
create policy catalog_managed_images_immutable on storage.objects as restrictive
  for update to authenticated
  using (bucket_id <> 'catalog' or name not like 'admin-images/v1/%')
  with check (bucket_id <> 'catalog' or name not like 'admin-images/v1/%');
create policy catalog_managed_images_delete on storage.objects as restrictive
  for delete to authenticated using (
    bucket_id <> 'catalog' or name not like 'admin-images/v1/%' or public.can_manage_catalog_image_v1(name,'delete')
  );

create function public.admin_catalog_image_batch_v1(batch_id text, operation text)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if not public.can_admin_write() then
    raise exception using errcode = '42501', message = 'Se requiere AAL2.';
  end if;
  if operation = 'start' then
    insert into storefront_private.catalog_image_batches(batch,owner)
      values (batch_id,auth.uid()) on conflict do nothing;
    return found;
  elsif operation = 'cancel' then
    update storefront_private.catalog_image_batches b
      set cancelled_at = coalesce(b.cancelled_at, clock_timestamp())
      where b.batch = batch_id and b.owner = auth.uid() and b.committed_at is null;
    return found;
  end if;
  raise exception using errcode = '22023', message = 'Operación de imagen desconocida.';
end;
$$;

create function public.admin_get_catalog_image_v1(family_slug text, variant_slug text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare snapshot jsonb;
begin
  if not public.can_admin_write() then
    raise exception using errcode = '42501', message = 'Se requiere AAL2.';
  end if;
  select jsonb_build_object(
    'version', (select version from public.catalog_metadata where id='public'),
    'family', f.slug, 'variant', v.slug, 'name', coalesce(v.name,f.name),
    'detail', case when v.id is null then coalesce(f.cover_detail_path,f.cover_path) else coalesce(v.detail_path,v.image_path) end,
    'thumbnail', case when v.id is null then coalesce(f.cover_thumb_path,f.cover_path) else coalesce(v.thumb_path,v.image_path) end
  ) into snapshot
  from public.families f left join public.variants v on v.family_id=f.id and v.slug=variant_slug
  where f.slug=family_slug and (variant_slug is null or v.id is not null);
  return snapshot;
end;
$$;

create function public.admin_set_catalog_images_v1(expected_version bigint, family_slug text, variant_slug text, batch_id text)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  family_row public.families%rowtype;
  variant_id_value uuid;
  detail_path_value text := storefront_private.catalog_image_path(batch_id,'detail');
  thumb_path_value text := storefront_private.catalog_image_path(batch_id,'thumb');
begin
  perform storefront_private.lock_version(expected_version);
  perform 1 from storefront_private.catalog_image_batches b
    where b.batch=batch_id and b.owner=auth.uid() and b.committed_at is null
      and b.cancelled_at is null and b.created_at > statement_timestamp() - interval '15 minutes'
    for update;
  if not found then raise exception using errcode = '22023', message = 'Carga vencida o reutilizada.'; end if;

  if (select count(*) from storage.objects
    where bucket_id='catalog' and name in (detail_path_value,thumb_path_value)
      and metadata->>'mimetype'='image/webp' and owner_id=auth.uid()::text
      and (metadata->>'size')::bigint between 1 and 8388608) <> 2 then
    raise exception using errcode = '22023', message = 'Faltan los derivados WebP en Storage.';
  end if;
  select * into family_row from public.families where slug=family_slug;
  if not found then raise exception using errcode = 'P0002', message = 'Producto inexistente.'; end if;
  if variant_slug is null then
    update public.families set cover_path=detail_path_value, cover_detail_path=detail_path_value, cover_thumb_path=thumb_path_value
      where id=family_row.id;
  else
    update public.variants set image_path=detail_path_value, detail_path=detail_path_value, thumb_path=thumb_path_value
      where family_id=family_row.id and slug=variant_slug returning id into variant_id_value;
    if not found then raise exception using errcode = 'P0002', message = 'Variante inexistente.'; end if;
    insert into public.admin_audit_logs(action,resource_type,resource_id,resource_label,actor_id,actor_email,changed_sections)
      values('update','catalog_product',family_row.id::text,family_row.name,auth.uid(),nullif(auth.jwt()->>'email',''),array['imagen de variante']);
  end if;
  update storefront_private.catalog_image_batches set
    committed_at=clock_timestamp(), family_id=family_row.id, variant_id=variant_id_value
    where batch=batch_id;
  return (select version from public.catalog_metadata where id='public');
end;
$$;

create function public.admin_prune_catalog_images_v1()
returns text[] language plpgsql security definer set search_path = ''
as $$
begin
  if not public.can_admin_write() then
    raise exception using errcode = '42501', message = 'Se requiere AAL2.';
  end if;
  update storefront_private.catalog_image_batches b set unreferenced_at = clock_timestamp()
    where b.unreferenced_at is null and b.created_at < statement_timestamp() - interval '15 minutes'
      and not storefront_private.catalog_image_reference(storefront_private.catalog_image_path(b.batch,'detail'))
      and not storefront_private.catalog_image_reference(storefront_private.catalog_image_path(b.batch,'thumb'));
  update storefront_private.catalog_image_batches b set unreferenced_at = null
    where b.unreferenced_at is not null
      and (storefront_private.catalog_image_reference(storefront_private.catalog_image_path(b.batch,'detail'))
        or storefront_private.catalog_image_reference(storefront_private.catalog_image_path(b.batch,'thumb')));
  return coalesce((
    select array_agg(candidate.name) from (
      select o.name from storage.objects o
      join storefront_private.catalog_image_batches b on b.batch=split_part(o.name,'/',3)
      where o.bucket_id='catalog' and o.name like 'admin-images/v1/%'
        and b.unreferenced_at <= statement_timestamp() - interval '7 days'
        and public.can_manage_catalog_image_v1(o.name,'delete')
      order by b.unreferenced_at,o.name limit 100
    ) candidate
  ),'{}'::text[]);
end;
$$;

revoke all on function storefront_private.catalog_image_path(text,text), storefront_private.catalog_image_reference(text)
  from public, anon, authenticated;
revoke all on function public.can_manage_catalog_image_v1(text,text), public.admin_catalog_image_batch_v1(text,text),
  public.admin_get_catalog_image_v1(text,text), public.admin_set_catalog_images_v1(bigint,text,text,text),
  public.admin_prune_catalog_images_v1() from public, anon, authenticated;
grant execute on function public.can_manage_catalog_image_v1(text,text), public.admin_catalog_image_batch_v1(text,text),
  public.admin_get_catalog_image_v1(text,text), public.admin_set_catalog_images_v1(bigint,text,text,text),
  public.admin_prune_catalog_images_v1() to authenticated;
