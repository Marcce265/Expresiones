-- Categorías administrables: la tabla public.categories pasa a ser la fuente de verdad de las
-- secciones de la tienda (Materiales, Papel Coreano, Coronas, … y las que cree la dueña).
-- Antes, Papel Coreano y Coronas se deducían de attributes.module/catalogGroup dentro de
-- «materials». Esta migración crea esas dos categorías y mueve sus familias; los atributos se
-- conservan, así que la versión publicada anterior de la tienda sigue funcionando igual.
-- La dueña (admin con MFA) crea, renombra, ordena, oculta y borra categorías con las políticas
-- RLS ya existentes (categories_admin_*); auditoría y versión del catálogo por los triggers ya
-- existentes. Borrar una categoría con productos lo impide la FK (ON DELETE RESTRICT).

alter table public.categories add column if not exists cover_path text;
alter table public.categories drop constraint if exists categories_cover_relative;
alter table public.categories add constraint categories_cover_relative
  check (cover_path is null or (char_length(cover_path) <= 300 and cover_path !~* '^[a-z][a-z0-9+.-]*:'));
-- El slug también se usa en la URL (?categoria=) y en Actividad: corto y simple.
alter table public.categories drop constraint if exists categories_slug_length;
alter table public.categories add constraint categories_slug_length check (char_length(slug) between 2 and 40);

insert into public.categories (slug, name, kind, description, active, sort_order)
values ('korean_paper', 'Papel Coreano', 'material', '', true, 12),
       ('crowns', 'Coronas', 'material', '', true, 14)
on conflict (slug) do nothing;

-- Misma regla que resolveCategory() de src/lib/catalog/adapter.ts.
update public.families f
   set category_id = (select c.id from public.categories c where c.slug = 'korean_paper')
 where lower(coalesce(f.attributes ->> 'module', f.attributes ->> 'MODULE', f.attributes ->> 'catalogGroup', f.attributes ->> 'CATALOGGROUP', ''))
       ~ '(papel_coreano|korean_paper|^papel coreano$)'
   and f.category_id is distinct from (select c.id from public.categories c where c.slug = 'korean_paper');

update public.families f
   set category_id = (select c.id from public.categories c where c.slug = 'crowns')
 where lower(coalesce(f.attributes ->> 'module', f.attributes ->> 'MODULE', f.attributes ->> 'catalogGroup', f.attributes ->> 'CATALOGGROUP', ''))
       ~ '(corona|crown)'
   and f.category_id is distinct from (select c.id from public.categories c where c.slug = 'crowns');

-- Actividad: «categorías más vistas» acepta cualquier categoría existente (antes solo [a-z_]).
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
    k := left(regexp_replace(raw, '[^a-z0-9.\-_]', '', 'g'), 60);
    if k = '' then k := 'directo'; end if;
  elsif e = 'visit_device' then
    if raw not in ('celular', 'tableta', 'computadora') then return; end if;
    k := raw;
  elsif e = 'category_view' then
    select c.slug into k from public.categories c where c.slug = raw and c.active;
    if k is null then return; end if;
  end if;
  if not exists (select 1 from public.commerce_event_counts c where c.day = d and c.event = e and c.item_key = k)
     and (select count(*) from public.commerce_event_counts c where c.day = d and c.event = e) >= 300 then
    return;
  end if;
  insert into public.commerce_event_counts (day, event, item_key, count) values (d, e, k, 1)
  on conflict (day, event, item_key) do update set count = public.commerce_event_counts.count + 1;
end;
$$;
revoke all on function metrics_private.record_commerce_event(text, text) from public, anon, authenticated;
