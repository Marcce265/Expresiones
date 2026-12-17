-- Expresiones 2.0 · escrituras anónimas acotadas de la tienda.
-- 1. product_popularity: ranking agregado (vistas, unidades agregadas,
--    cotizaciones enviadas) igual que el original; sin datos personales.
-- 2. legal_consents: registro inmutable del consentimiento al coordinar
--    (Ley 29733). Sin 'account_registration': la web no tiene cuentas.
-- 3. commerce_event_counts: contadores diarios para «Actividad del catálogo».
--    En el original la pantalla existía pero nunca recibía datos (telemetría
--    desactivada); aquí se guardan agregados por día, sin identificar visitantes.

create schema if not exists metrics_private;
revoke all on schema metrics_private from public;
grant usage on schema metrics_private to anon, authenticated;

-- ── 1. Popularidad ──────────────────────────────────────────────────────
create table public.product_popularity (
  product_slug text primary key references public.families(slug) on update cascade on delete cascade,
  views bigint not null default 0,
  units_added bigint not null default 0,
  units_completed bigint not null default 0,
  score bigint generated always as (views + units_added * 2 + units_completed * 5) stored,
  updated_at timestamptz not null default now(),
  constraint product_popularity_nonnegative check (views >= 0 and units_added >= 0 and units_completed >= 0)
);
create index product_popularity_rank_idx on public.product_popularity
  (score desc, units_completed desc, units_added desc, views desc, updated_at desc);
alter table public.product_popularity enable row level security;
create policy product_popularity_public_read on public.product_popularity for select to anon, authenticated
  using (exists (select 1 from public.families f where f.slug = product_slug and app_private.is_family_public(f.id)));
revoke all on public.product_popularity from public, anon, authenticated;
grant select on public.product_popularity to anon, authenticated;

create function metrics_private.record_product_popularity(p_product_slug text, p_action text, p_quantity integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  s text := btrim(coalesce(p_product_slug, ''));
  a text := lower(btrim(coalesce(p_action, '')));
begin
  if s !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' or char_length(s) > 160 then
    raise exception using errcode = '22023', message = 'Invalid product slug.';
  end if;
  if a not in ('view', 'add', 'complete') then
    raise exception using errcode = '22023', message = 'Invalid popularity action.';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 10000 then
    raise exception using errcode = '22023', message = 'Popularity quantity must be between 1 and 10000.';
  end if;
  insert into public.product_popularity (product_slug, views, units_added, units_completed, updated_at)
  select f.slug, (a = 'view')::int, case when a = 'add' then p_quantity else 0 end,
         case when a = 'complete' then p_quantity else 0 end, now()
  from public.families f where f.slug = s and app_private.is_family_public(f.id)
  on conflict (product_slug) do update set
    views = public.product_popularity.views + excluded.views,
    units_added = public.product_popularity.units_added + excluded.units_added,
    units_completed = public.product_popularity.units_completed + excluded.units_completed,
    updated_at = now();
end;
$$;

create function public.record_product_popularity(p_product_slug text, p_action text, p_quantity integer default 1)
returns void language sql security invoker set search_path = '' as $$
  select metrics_private.record_product_popularity(p_product_slug, p_action, p_quantity);
$$;

-- ── 2. Consentimientos legales ──────────────────────────────────────────
create table public.legal_consents (
  id uuid primary key default gen_random_uuid(),
  context text not null check (context in ('checkout_coordination', 'cookie_notice')),
  customer_name text not null default '',
  customer_phone text not null default '',
  terms_accepted boolean not null check (terms_accepted),
  privacy_accepted boolean not null check (privacy_accepted),
  policy_version text not null default '2026-11-PE' check (char_length(btrim(policy_version)) between 2 and 40),
  accepted_via text not null default 'two_separate_checkboxes' check (char_length(btrim(accepted_via)) between 2 and 80),
  accepted_at timestamptz not null default now()
);
create index legal_consents_accepted_at_idx on public.legal_consents (accepted_at desc);
alter table public.legal_consents enable row level security;
revoke all on public.legal_consents from public, anon, authenticated;
-- Inmutable: solo INSERT para visitantes; lectura solo administrador con MFA.
grant insert on public.legal_consents to anon, authenticated;
grant select on public.legal_consents to authenticated;
create policy legal_consents_insert_valid on public.legal_consents for insert to anon, authenticated
  with check (terms_accepted and privacy_accepted);
create policy legal_consents_admin_read on public.legal_consents for select to authenticated
  using ((select app_private.can_admin_write()));

create function app_private.enforce_legal_consent()
returns trigger language plpgsql set search_path = '' as $$
begin
  if char_length(coalesce(new.customer_name, '')) > 120 or char_length(coalesce(new.customer_phone, '')) > 24 then
    raise exception using errcode = '22023', message = 'Datos del consentimiento demasiado largos.';
  end if;
  if concat_ws(' ', new.customer_name, new.customer_phone, new.policy_version, new.accepted_via) ~* '([<>]|javascript\s*:|on(error|load)\s*=)' then
    raise exception using errcode = '22023', message = 'Caracteres no permitidos en registro de consentimiento.';
  end if;
  new.id := gen_random_uuid();
  new.accepted_at := now();
  return new;
end;
$$;
create trigger legal_consents_enforce before insert on public.legal_consents
  for each row execute function app_private.enforce_legal_consent();
revoke all on function app_private.enforce_legal_consent() from public, anon, authenticated;

-- ── 3. Actividad del catálogo ───────────────────────────────────────────
create table public.commerce_event_counts (
  day date not null,
  event text not null check (event in ('zero_result_search', 'product_view', 'product_added', 'quote_abandoned', 'quote_sent')),
  item_key text not null default '' check (char_length(item_key) <= 60),
  count bigint not null default 0 check (count >= 0),
  primary key (day, event, item_key)
);
alter table public.commerce_event_counts enable row level security;
revoke all on public.commerce_event_counts from public, anon, authenticated;
grant select on public.commerce_event_counts to authenticated;
create policy commerce_event_counts_admin_read on public.commerce_event_counts for select to authenticated
  using ((select app_private.can_admin_write()));

create function metrics_private.record_commerce_event(p_event text, p_key text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d date := (now() at time zone 'America/Lima')::date;
  e text := lower(btrim(coalesce(p_event, '')));
  k text := '';
begin
  if e not in ('zero_result_search', 'product_view', 'product_added', 'quote_abandoned', 'quote_sent') then
    raise exception using errcode = '22023', message = 'Invalid commerce event.';
  end if;
  if e = 'zero_result_search' then
    -- Búsqueda normalizada: minúsculas, solo letras, números y espacios.
    k := left(btrim(regexp_replace(regexp_replace(lower(coalesce(p_key, '')), '[^a-z0-9áéíóúüñ ]', ' ', 'g'), '\s+', ' ', 'g')), 60);
    if char_length(k) < 2 then return; end if;
  elsif e in ('product_view', 'product_added') then
    select f.slug into k from public.families f
    where f.slug = btrim(coalesce(p_key, '')) and app_private.is_family_public(f.id);
    if k is null then return; end if;
  end if;
  -- Tope de claves distintas por día y evento para que nadie llene la base.
  if not exists (select 1 from public.commerce_event_counts c where c.day = d and c.event = e and c.item_key = k)
     and (select count(*) from public.commerce_event_counts c where c.day = d and c.event = e) >= 300 then
    return;
  end if;
  insert into public.commerce_event_counts (day, event, item_key, count) values (d, e, k, 1)
  on conflict (day, event, item_key) do update set count = public.commerce_event_counts.count + 1;
end;
$$;

create function public.record_commerce_event(p_event text, p_key text default '')
returns void language sql security invoker set search_path = '' as $$
  select metrics_private.record_commerce_event(p_event, p_key);
$$;

revoke all on function metrics_private.record_product_popularity(text, text, integer) from public;
revoke all on function metrics_private.record_commerce_event(text, text) from public;
revoke all on function public.record_product_popularity(text, text, integer) from public;
revoke all on function public.record_commerce_event(text, text) from public;
grant execute on function metrics_private.record_product_popularity(text, text, integer) to anon, authenticated;
grant execute on function metrics_private.record_commerce_event(text, text) to anon, authenticated;
grant execute on function public.record_product_popularity(text, text, integer) to anon, authenticated;
grant execute on function public.record_commerce_event(text, text) to anon, authenticated;
