-- Plazos de conservación de la Política de privacidad (versión 2026-12-PE):
-- huellas de IP 24 h, eventos de seguridad 180 días, constancias de aceptación 2 años.
-- Las hojas de reclamación NO se borran automáticamente (mínimo legal 2 años).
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
  -- Plazos de conservación de la Política de privacidad (limpieza ligera y ocasional).
  if random() < 0.02 then
    delete from app_private.rate_limit_hits where window_start < now() - interval '1 day';
    delete from public.security_events where at < now() - interval '180 days';
    delete from public.legal_consents where accepted_at < now() - interval '2 years';
  end if;
  return n <= p_max;
end;
$$;
revoke all on function app_private.take_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function app_private.take_rate_limit(text, integer, integer) to anon, authenticated;
