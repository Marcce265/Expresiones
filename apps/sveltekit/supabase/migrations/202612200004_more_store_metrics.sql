-- Métricas agregadas nuevas de la tienda (sin cookies ni datos personales): visitas, origen,
-- tipo de dispositivo, categorías vistas, todas las búsquedas, apertura del carrito e inicio de
-- coordinación, y pasos del embudo una vez por sesión (funnel_view, funnel_add). Se cuentan por día y clave; máximo 300 claves distintas por evento y día.
do $$
declare c text;
begin
  select conname into c from pg_constraint
  where conrelid = 'public.commerce_event_counts'::regclass and pg_get_constraintdef(oid) like '%event = ANY%';
  if c is not null then execute format('alter table public.commerce_event_counts drop constraint %I', c); end if;
end $$;
alter table public.commerce_event_counts add constraint commerce_event_counts_event_check check (event in (
  'zero_result_search', 'product_view', 'product_added', 'quote_abandoned', 'quote_sent',
  'visit', 'visit_source', 'visit_device', 'category_view', 'search', 'cart_view', 'checkout_start', 'funnel_view', 'funnel_add'
));

create or replace function metrics_private.record_commerce_event(p_event text, p_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d date := (now() at time zone 'America/Lima')::date;
  e text := lower(btrim(coalesce(p_event, '')));
  k text := '';
  raw text := lower(btrim(coalesce(p_key, '')));
begin
  if e not in (
    'zero_result_search', 'product_view', 'product_added', 'quote_abandoned', 'quote_sent',
    'visit', 'visit_source', 'visit_device', 'category_view', 'search', 'cart_view', 'checkout_start', 'funnel_view', 'funnel_add'
  ) then
    raise exception using errcode = '22023', message = 'Invalid commerce event.';
  end if;
  if e in ('zero_result_search', 'search') then
    k := left(btrim(regexp_replace(regexp_replace(raw, '[^a-z0-9áéíóúüñ ]', ' ', 'g'), '\s+', ' ', 'g')), 60);
    if char_length(k) < 2 then return; end if;
  elsif e in ('product_view', 'product_added') then
    select f.slug into k from public.families f
    where f.slug = btrim(coalesce(p_key, '')) and app_private.is_family_public(f.id);
    if k is null then return; end if;
  elsif e = 'visit_source' then
    -- Dominio de origen o etiqueta utm_source; «directo» si no hay.
    k := left(regexp_replace(raw, '[^a-z0-9.\-_]', '', 'g'), 60);
    if k = '' then k := 'directo'; end if;
  elsif e = 'visit_device' then
    if raw not in ('celular', 'tableta', 'computadora') then return; end if;
    k := raw;
  elsif e = 'category_view' then
    if raw !~ '^[a-z_]{2,30}$' then return; end if;
    k := raw;
  end if;
  if not exists (select 1 from public.commerce_event_counts c where c.day = d and c.event = e and c.item_key = k)
     and (select count(*) from public.commerce_event_counts c where c.day = d and c.event = e) >= 300 then
    return;
  end if;
  insert into public.commerce_event_counts (day, event, item_key, count) values (d, e, k, 1)
  on conflict (day, event, item_key) do update set count = public.commerce_event_counts.count + 1;
end;
$$;
