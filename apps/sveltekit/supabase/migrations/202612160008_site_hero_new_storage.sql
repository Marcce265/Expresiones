-- La portada del inicio (texts.home.heroImage) venía como URL absoluta del
-- Storage del proyecto anterior. El archivo ya se copió al bucket `catalog`
-- del proyecto nuevo (site/home/...); aquí se reapunta cualquier URL de otro
-- proyecto Supabase al proyecto nuevo. Idempotente.
update public.site_settings
set data = jsonb_set(
  data, '{texts,home.heroImage}',
  to_jsonb(regexp_replace(data #>> '{texts,home.heroImage}',
    '^https://[a-z0-9]+\.supabase\.co/', 'https://lxbylxsdiydmtnjwyjqt.supabase.co/')))
where data #>> '{texts,home.heroImage}' ~ '^https://[a-z0-9]+\.supabase\.co/'
  and data #>> '{texts,home.heroImage}' !~ '^https://lxbylxsdiydmtnjwyjqt\.supabase\.co/';
