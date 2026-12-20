-- Blindaje de seguridad (2026-12-20)
-- 1. Límite de peticiones por cliente (IP con hash, nunca en claro) para todo lo que escribe un visitante.
-- 2. Registro de actividad sospechosa visible solo para un admin con MFA.
-- 3. Validación en el servidor de cada campo de la constancia legal; id y fecha los fija el servidor.

create table if not exists app_private.rate_limit_hits (
  bucket text not null,
  client_hash text not null,
  window_start timestamptz not null,
  hits integer not null default 1,
  primary key (bucket, client_hash, window_start)
);
alter table app_private.rate_limit_hits enable row level security;
revoke all on app_private.rate_limit_hits from public, anon, authenticated;

create table if not exists public.security_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null check (char_length(kind) between 2 and 60),
  client_hash text not null default '',
  detail text not null default '' check (char_length(detail) <= 300)
);
alter table public.security_events enable row level security;
revoke all on public.security_events from public, anon, authenticated;
grant select on public.security_events to authenticated;
drop policy if exists security_events_admin_read on public.security_events;
create policy security_events_admin_read on public.security_events
  for select to authenticated using ((select app_private.can_admin_write()));
create index if not exists security_events_at_idx on public.security_events (at desc);

-- Huella del cliente: hash de la IP que entrega el proxy de Supabase. Sin IP, un valor fijo
-- (así el límite sigue aplicando en conjunto).
create or replace function app_private.client_hash()
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  h jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  ip text := coalesce(
    nullif(h ->> 'cf-connecting-ip', ''),
    nullif(h ->> 'x-real-ip', ''),
    nullif(btrim(split_part(coalesce(h ->> 'x-forwarded-for', ''), ',', 1)), ''),
    'sin-ip'
  );
begin
  return encode(extensions.digest('expresiones:' || ip, 'sha256'), 'hex');
end;
$$;
revoke all on function app_private.client_hash() from public, anon, authenticated;

-- Devuelve true si el cliente aún tiene cupo. La primera vez que se pasa del cupo en una
-- ventana deja un evento de seguridad.
create or replace function app_private.take_rate_limit(p_bucket text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c text := app_private.client_hash();
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  n integer;
begin
  insert into app_private.rate_limit_hits (bucket, client_hash, window_start, hits)
  values (p_bucket, c, w, 1)
  on conflict (bucket, client_hash, window_start) do update set hits = app_private.rate_limit_hits.hits + 1
  returning hits into n;

  if n = p_max + 1 then
    insert into public.security_events (kind, client_hash, detail)
    values ('limite_superado', left(c, 16), p_bucket || ': más de ' || p_max || ' en ' || p_window_seconds || ' s');
  end if;

  -- Limpieza ligera: de vez en cuando borra ventanas viejas.
  if random() < 0.02 then
    delete from app_private.rate_limit_hits where window_start < now() - interval '1 day';
    delete from public.security_events where at < now() - interval '180 days';
  end if;

  return n <= p_max;
end;
$$;
revoke all on function app_private.take_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function app_private.take_rate_limit(text, integer, integer) to anon, authenticated;

-- Métricas: con límite, se ignoran en silencio al pasarse (no rompen la tienda).
create or replace function public.record_product_popularity(p_product_slug text, p_action text, p_quantity integer default 1)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not app_private.take_rate_limit('popularidad', 120, 600) then return; end if;
  perform metrics_private.record_product_popularity(p_product_slug, p_action, p_quantity);
end;
$$;

create or replace function public.record_commerce_event(p_event text, p_key text default '')
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not app_private.take_rate_limit('metricas', 120, 600) then return; end if;
  perform metrics_private.record_commerce_event(p_event, p_key);
end;
$$;

-- Constancia legal: cada campo validado en el servidor.
alter table public.legal_consents drop constraint if exists legal_consents_customer_name_check;
alter table public.legal_consents add constraint legal_consents_customer_name_check
  check (customer_name is null or (char_length(btrim(customer_name)) <= 120 and customer_name !~ '[<>{}]'));
alter table public.legal_consents drop constraint if exists legal_consents_customer_phone_check;
alter table public.legal_consents add constraint legal_consents_customer_phone_check
  check (customer_phone is null or customer_phone ~ '^[0-9+() -]{0,24}$');

create or replace function app_private.guard_legal_consent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Pasado el cupo, la fila se descarta en silencio (sin error, para que el aviso de
  -- seguridad que deja take_rate_limit no se deshaga con la transacción).
  if not app_private.take_rate_limit('constancias', 10, 3600) then
    return null;
  end if;
  -- El servidor fija la identidad y la fecha; el navegador no puede cambiarlas.
  new.id := gen_random_uuid();
  new.accepted_at := now();
  return new;
end;
$$;
revoke all on function app_private.guard_legal_consent() from public, anon, authenticated;

drop trigger if exists legal_consents_guard on public.legal_consents;
create trigger legal_consents_guard before insert on public.legal_consents
  for each row execute function app_private.guard_legal_consent();

-- Storage: el admin siempre sube WebP convertido en el navegador; el bucket solo acepta eso, hasta 5 MB.
update storage.buckets set allowed_mime_types = array['image/webp'], file_size_limit = 5242880 where id = 'catalog';
