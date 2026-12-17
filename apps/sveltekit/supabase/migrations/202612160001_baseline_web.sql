-- Expresiones 2.0 · baseline exclusivo para la web (proyecto Supabase nuevo).
-- Consolida el esquema de producción (Flutter main 0122ca1) conservando nombres
-- de columnas e identificadores para importar sin transformar los datos.
-- Excluido por alcance: cuentas y pedidos de compradores, pagos simulados,
-- popularidad con escritura anónima y TOTP propio (se usa Supabase MFA).
-- Lectura pública solo de filas activas. Toda escritura exige ser administrador
-- con sesión MFA AAL2.

create extension if not exists pgcrypto with schema extensions;

create type public.product_kind as enum ('material', 'bouquet', 'gift');
create type public.catalog_stock_status as enum (
  'in_stock', 'low_stock', 'out_of_stock', 'made_to_order', 'check_availability'
);

-- ── Catálogo ──────────────────────────────────────────────────────────────
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  kind public.product_kind not null,
  description text not null default '',
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint categories_slug_format check (slug ~ '^[a-z0-9]+(?:[_-][a-z0-9]+)*$'),
  constraint categories_name_length check (char_length(btrim(name)) between 1 and 120),
  constraint categories_description_length check (char_length(description) <= 1500),
  constraint categories_sort_order_range check (sort_order between 0 and 1000000)
);

create table public.families (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  category_id uuid not null references public.categories(id) on delete restrict,
  kind public.product_kind not null default 'material',
  description text not null default '',
  sku text,
  sale_unit text not null default 'unidad',
  base_price numeric(12,2) not null default 0,
  starting_at boolean not null default false,
  price_is_reference boolean not null default false,
  stock_count integer,
  stock_status public.catalog_stock_status not null default 'check_availability',
  prep_days integer not null default 0,
  production_points integer not null default 0,
  tags text[] not null default '{}',
  attributes jsonb not null default '{}'::jsonb,
  cover_path text,
  cover_thumb_path text,
  cover_detail_path text,
  active boolean not null default true,
  featured boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint families_slug_format check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  constraint families_name_length check (char_length(btrim(name)) between 1 and 160),
  constraint families_description_length check (char_length(description) <= 3000),
  constraint families_sku_length check (sku is null or char_length(sku) between 1 and 100),
  constraint families_sale_unit_length check (char_length(btrim(sale_unit)) between 1 and 40),
  constraint families_base_price_range check (base_price between 0 and 1000000000),
  constraint families_stock_count_range check (stock_count is null or stock_count between 0 and 100000000),
  constraint families_prep_days_range check (prep_days between 0 and 365),
  constraint families_production_points_range check (production_points between 0 and 1000000),
  constraint families_sort_order_range check (sort_order between 0 and 1000000),
  constraint families_attributes_object check (jsonb_typeof(attributes) = 'object')
);
create unique index families_sku_unique on public.families (lower(sku))
  where sku is not null and btrim(sku) <> '';
create index families_public_order_idx on public.families (active, sort_order, name);
create index families_category_idx on public.families (category_id);
create index families_created_by_idx on public.families (created_by);
create index families_updated_by_idx on public.families (updated_by);

create table public.variants (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  slug text not null,
  name text not null,
  sku text,
  color_hex text,
  attributes jsonb not null default '{}'::jsonb,
  base_price numeric(12,2),
  price_is_reference boolean not null default false,
  stock_count integer,
  stock_status public.catalog_stock_status not null default 'check_availability',
  prep_days integer,
  production_points integer,
  image_path text,
  thumb_path text,
  detail_path text,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint variants_family_slug_unique unique (family_id, slug),
  constraint variants_slug_format check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  constraint variants_name_length check (char_length(btrim(name)) between 1 and 160),
  constraint variants_sku_length check (sku is null or char_length(sku) between 1 and 100),
  constraint variants_color_hex_format check (color_hex is null or color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  constraint variants_base_price_range check (base_price is null or base_price between 0 and 1000000000),
  constraint variants_stock_count_range check (stock_count is null or stock_count between 0 and 100000000),
  constraint variants_prep_days_range check (prep_days is null or prep_days between 0 and 365),
  constraint variants_production_points_range check (production_points is null or production_points between 0 and 1000000),
  constraint variants_sort_order_range check (sort_order between 0 and 1000000),
  constraint variants_attributes_object check (jsonb_typeof(attributes) = 'object')
);
create unique index variants_sku_unique on public.variants (lower(sku))
  where sku is not null and btrim(sku) <> '';
create index variants_family_order_idx on public.variants (family_id, active, sort_order, name);
create index variants_created_by_idx on public.variants (created_by);
create index variants_updated_by_idx on public.variants (updated_by);

create table public.family_price_tiers (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  min_qty integer not null,
  unit_price numeric(12,2) not null,
  label text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint family_price_tiers_owner_qty_unique unique (family_id, min_qty),
  constraint family_price_tiers_min_qty_range check (min_qty between 1 and 100000000),
  constraint family_price_tiers_unit_price_range check (unit_price between 0 and 1000000000),
  constraint family_price_tiers_label_length check (label is null or char_length(label) <= 100)
);

create table public.variant_price_tiers (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.variants(id) on delete cascade,
  min_qty integer not null,
  unit_price numeric(12,2) not null,
  label text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint variant_price_tiers_owner_qty_unique unique (variant_id, min_qty),
  constraint variant_price_tiers_min_qty_range check (min_qty between 1 and 100000000),
  constraint variant_price_tiers_unit_price_range check (unit_price between 0 and 1000000000),
  constraint variant_price_tiers_label_length check (label is null or char_length(label) <= 100)
);

-- Presentaciones genéricas (sustituye las excepciones por SKU de Flutter:
-- perlas decorativas y alambre floral). El precio es el del paquete completo;
-- nunca se divide entre content_quantity. Si una familia tiene presentaciones,
-- la cantidad del carrito cuenta presentaciones y no se aplican escalas.
create table public.family_presentations (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  key text not null,
  label text not null,
  content_quantity integer,
  content_unit text,
  price numeric(12,2) not null,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint family_presentations_key_unique unique (family_id, key),
  constraint family_presentations_key_format check (key ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  constraint family_presentations_label_length check (char_length(btrim(label)) between 1 and 80),
  constraint family_presentations_content_range check (content_quantity is null or content_quantity between 1 and 100000000),
  constraint family_presentations_unit_length check (content_unit is null or char_length(content_unit) <= 30),
  constraint family_presentations_price_range check (price between 0 and 1000000000),
  constraint family_presentations_sort_range check (sort_order between 0 and 1000000)
);
create index family_presentations_family_idx on public.family_presentations (family_id, active, sort_order);

-- ── Configuración pública ────────────────────────────────────────────────
create table public.catalog_metadata (
  id text primary key default 'public',
  version bigint not null default 1,
  updated_at timestamptz not null default now(),
  constraint catalog_metadata_singleton check (id = 'public'),
  constraint catalog_metadata_version_positive check (version >= 1)
);

create table public.availability (
  id text primary key default 'public',
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint availability_singleton check (id = 'public'),
  constraint availability_data_object check (jsonb_typeof(data) = 'object')
);

create table public.site_settings (
  id text primary key default 'public',
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint site_settings_singleton check (id = 'public'),
  constraint site_settings_data_object check (jsonb_typeof(data) = 'object')
);

-- ── Administración ───────────────────────────────────────────────────────
create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  constraint admins_display_name_length check (display_name is null or char_length(display_name) <= 120)
);

create table public.admin_audit_logs (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid references auth.users(id) on delete set null,
  table_name text not null,
  row_id text not null,
  action text not null,
  before_data jsonb,
  after_data jsonb,
  constraint admin_audit_logs_action check (action in ('insert', 'update', 'delete'))
);
create index admin_audit_logs_recent_idx on public.admin_audit_logs (occurred_at desc);
create index admin_audit_logs_actor_idx on public.admin_audit_logs (actor_id);

insert into public.catalog_metadata (id, version) values ('public', 1);
insert into public.site_settings (id, data) values ('public', '{}'::jsonb);
insert into public.availability (id, data) values (
  'public',
  jsonb_build_object(
    'timezone', 'America/Lima',
    'horizonDays', 120,
    'weeklyCapacityPoints', jsonb_build_object('1', 24, '2', 24, '3', 24, '4', 24, '5', 24, '6', 12, '7', 0),
    'reservedPointsByDate', '{}'::jsonb,
    'overridesByDate', '{}'::jsonb,
    'deliveryWeekdays', jsonb_build_object('pickup', '[1,2,3,4,5,6]'::jsonb, 'shalom', '[1,6]'::jsonb)
  )
);

-- ── Funciones de permisos ────────────────────────────────────────────────
create function public.is_current_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
     and exists (select 1 from public.admins a where a.user_id = (select auth.uid()));
$$;

create function public.is_aal2()
returns boolean language sql stable set search_path = '' as $$
  select coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2';
$$;

create function public.can_admin_write()
returns boolean language sql stable set search_path = '' as $$
  select public.is_current_admin() and public.is_aal2();
$$;

create function public.is_family_public(target_family_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.families f join public.categories c on c.id = f.category_id
    where f.id = target_family_id and f.active and c.active
  );
$$;

create function public.is_variant_public(target_variant_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.variants v
    where v.id = target_variant_id and v.active and public.is_family_public(v.family_id)
  );
$$;

-- ── Disparadores: campos de auditoría, versión del catálogo y bitácora ───
create function public.set_catalog_audit_fields()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  if tg_op = 'INSERT' then
    new.created_at := coalesce(new.created_at, now());
    new.created_by := coalesce(new.created_by, (select auth.uid()));
  end if;
  return new;
end;
$$;

create function public.set_update_audit_fields()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

create function public.bump_catalog_version()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.catalog_metadata set version = version + 1, updated_at = now() where id = 'public';
  return null;
end;
$$;

-- Registra quién cambió qué. Solo actúa cuando hay un usuario autenticado,
-- de modo que las importaciones de servicio no inflan la bitácora.
create function public.capture_admin_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_row jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  if v_actor is null then
    return null;
  end if;
  insert into public.admin_audit_logs (actor_id, table_name, row_id, action, before_data, after_data)
  values (
    v_actor,
    tg_table_name,
    coalesce(v_row ->> 'id', 'public'),
    lower(tg_op),
    case when tg_op = 'INSERT' then null else to_jsonb(old) end,
    case when tg_op = 'DELETE' then null else to_jsonb(new) end
  );
  return null;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['categories', 'families', 'variants', 'family_price_tiers',
                           'variant_price_tiers', 'family_presentations'] loop
    execute format('create trigger %1$s_audit_fields before insert or update on public.%1$s
                    for each row execute function public.set_catalog_audit_fields()', t);
  end loop;
  foreach t in array array['availability', 'site_settings'] loop
    execute format('create trigger %1$s_audit_fields before insert or update on public.%1$s
                    for each row execute function public.set_update_audit_fields()', t);
  end loop;
  foreach t in array array['categories', 'families', 'variants', 'family_price_tiers',
                           'variant_price_tiers', 'family_presentations', 'availability', 'site_settings'] loop
    execute format('create trigger %1$s_bump_catalog after insert or update or delete on public.%1$s
                    for each statement execute function public.bump_catalog_version()', t);
    execute format('create trigger %1$s_admin_audit after insert or update or delete on public.%1$s
                    for each row execute function public.capture_admin_audit()', t);
  end loop;
end;
$$;

-- ── RLS ──────────────────────────────────────────────────────────────────
alter table public.categories enable row level security;
alter table public.families enable row level security;
alter table public.variants enable row level security;
alter table public.family_price_tiers enable row level security;
alter table public.variant_price_tiers enable row level security;
alter table public.family_presentations enable row level security;
alter table public.catalog_metadata enable row level security;
alter table public.availability enable row level security;
alter table public.site_settings enable row level security;
alter table public.admins enable row level security;
alter table public.admin_audit_logs enable row level security;

create policy categories_read on public.categories for select to anon, authenticated
  using (active or (select public.is_current_admin()));
create policy families_read on public.families for select to anon, authenticated
  using (public.is_family_public(id) or (select public.is_current_admin()));
create policy variants_read on public.variants for select to anon, authenticated
  using ((active and public.is_family_public(family_id)) or (select public.is_current_admin()));
create policy family_price_tiers_read on public.family_price_tiers for select to anon, authenticated
  using (public.is_family_public(family_id) or (select public.is_current_admin()));
create policy variant_price_tiers_read on public.variant_price_tiers for select to anon, authenticated
  using (public.is_variant_public(variant_id) or (select public.is_current_admin()));
create policy family_presentations_read on public.family_presentations for select to anon, authenticated
  using ((active and public.is_family_public(family_id)) or (select public.is_current_admin()));
create policy catalog_metadata_read on public.catalog_metadata for select to anon, authenticated
  using (id = 'public');
create policy availability_read on public.availability for select to anon, authenticated
  using (id = 'public');
create policy site_settings_read on public.site_settings for select to anon, authenticated
  using (id = 'public');
create policy admins_self_read on public.admins for select to authenticated
  using (user_id = (select auth.uid()));
create policy admin_audit_logs_read on public.admin_audit_logs for select to authenticated
  using ((select public.can_admin_write()));

do $$
declare
  t text;
begin
  foreach t in array array['categories', 'families', 'variants', 'family_price_tiers',
                           'variant_price_tiers', 'family_presentations'] loop
    execute format('create policy %1$s_admin_insert on public.%1$s for insert to authenticated
                    with check ((select public.can_admin_write()))', t);
    execute format('create policy %1$s_admin_update on public.%1$s for update to authenticated
                    using ((select public.can_admin_write())) with check ((select public.can_admin_write()))', t);
    execute format('create policy %1$s_admin_delete on public.%1$s for delete to authenticated
                    using ((select public.can_admin_write()))', t);
  end loop;
  foreach t in array array['availability', 'site_settings'] loop
    execute format('create policy %1$s_admin_update on public.%1$s for update to authenticated
                    using (id = ''public'' and (select public.can_admin_write()))
                    with check (id = ''public'' and (select public.can_admin_write()))', t);
  end loop;
end;
$$;

revoke all on all tables in schema public from anon, authenticated;
grant select on public.categories, public.families, public.variants, public.family_price_tiers,
  public.variant_price_tiers, public.family_presentations, public.catalog_metadata,
  public.availability, public.site_settings to anon, authenticated;
grant insert, update, delete on public.categories, public.families, public.variants,
  public.family_price_tiers, public.variant_price_tiers, public.family_presentations to authenticated;
grant update on public.availability, public.site_settings to authenticated;
grant select on public.admins, public.admin_audit_logs to authenticated;

revoke all on function public.is_current_admin() from public;
revoke all on function public.is_aal2() from public;
revoke all on function public.can_admin_write() from public;
revoke all on function public.is_family_public(uuid) from public;
revoke all on function public.is_variant_public(uuid) from public;
revoke all on function public.bump_catalog_version() from public, anon, authenticated;
revoke all on function public.capture_admin_audit() from public, anon, authenticated;
revoke all on function public.set_catalog_audit_fields() from public, anon, authenticated;
revoke all on function public.set_update_audit_fields() from public, anon, authenticated;
grant execute on function public.is_current_admin() to anon, authenticated;
grant execute on function public.is_aal2() to authenticated;
grant execute on function public.can_admin_write() to authenticated;
grant execute on function public.is_family_public(uuid) to anon, authenticated;
grant execute on function public.is_variant_public(uuid) to anon, authenticated;

-- ── Snapshot público: una sola lectura por versión del catálogo ──────────
-- La tienda consulta catalog_metadata.version (bytes mínimos) y solo descarga
-- este documento cuando la versión cambió. Corre con los permisos del que
-- llama (security invoker) para que RLS decida qué filas son públicas.
create function public.get_storefront_snapshot()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'schemaVersion', 1,
    'version', (select m.version from public.catalog_metadata m where m.id = 'public'),
    'categories', coalesce((select jsonb_agg(to_jsonb(c) - array['created_at','created_by','updated_by'] order by c.sort_order, c.name)
                             from public.categories c where c.active), '[]'::jsonb),
    'families', coalesce((select jsonb_agg(to_jsonb(f) - array['created_at','created_by','updated_by'] order by f.sort_order, f.name)
                           from public.families f where f.active), '[]'::jsonb),
    'variants', coalesce((select jsonb_agg(to_jsonb(v) - array['created_at','created_by','updated_by','updated_at'] order by v.family_id, v.sort_order, v.name)
                           from public.variants v where v.active), '[]'::jsonb),
    'familyPriceTiers', coalesce((select jsonb_agg(jsonb_build_object('family_id', t.family_id, 'min_qty', t.min_qty, 'unit_price', t.unit_price, 'label', t.label) order by t.family_id, t.min_qty)
                                   from public.family_price_tiers t), '[]'::jsonb),
    'variantPriceTiers', coalesce((select jsonb_agg(jsonb_build_object('variant_id', t.variant_id, 'min_qty', t.min_qty, 'unit_price', t.unit_price, 'label', t.label) order by t.variant_id, t.min_qty)
                                    from public.variant_price_tiers t), '[]'::jsonb),
    'presentations', coalesce((select jsonb_agg(jsonb_build_object('family_id', p.family_id, 'key', p.key, 'label', p.label, 'content_quantity', p.content_quantity, 'content_unit', p.content_unit, 'price', p.price) order by p.family_id, p.sort_order, p.key)
                                from public.family_presentations p where p.active), '[]'::jsonb),
    'settings', (select s.data from public.site_settings s where s.id = 'public'),
    'availability', (select a.data - 'reservedPointsByDate' from public.availability a where a.id = 'public')
  );
$$;
revoke all on function public.get_storefront_snapshot() from public;
grant execute on function public.get_storefront_snapshot() to anon, authenticated;

-- ── Realtime selectivo: solo la fila de versión, no cada producto ────────
alter publication supabase_realtime add table public.catalog_metadata;

-- ── Storage ──────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('catalog', 'catalog', true, 5242880, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy catalog_admin_list on storage.objects for select to authenticated
  using (bucket_id = 'catalog' and (select public.is_current_admin()));
create policy catalog_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'catalog' and (select public.can_admin_write()));
create policy catalog_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'catalog' and (select public.can_admin_write()))
  with check (bucket_id = 'catalog' and (select public.can_admin_write()));
create policy catalog_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'catalog' and (select public.can_admin_write()));
