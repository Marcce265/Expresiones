begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

select is(to_regclass('public.customer_profiles'), null::regclass, 'no existen perfiles de cliente');
select is(to_regclass('public.customer_orders'), null::regclass, 'no existen pedidos de cliente');
select ok(not exists (
  select from pg_trigger where tgname in ('create_customer_profile_after_signup',
    'trg_enforce_customer_order_security', 'trg_enforce_customer_profile_security')
), 'se retiraron los tres triggers legados');
select ok(not exists (
  select from pg_proc where pronamespace = 'public'::regnamespace
    and proname in ('create_customer_profile','enforce_customer_order_security','enforce_customer_profile_security')
), 'se retiraron las funciones legadas');
select ok(not exists (select from storage.buckets where id = 'customer-avatars')
  and not exists (select from pg_policies where schemaname = 'storage' and left(policyname, 17)='customer_avatars_'),
  'se retiraron el bucket legado y sus políticas');
select ok(not exists (
  select from pg_class where relnamespace='public'::regnamespace and relkind in ('r','p') and (
    not relrowsecurity or has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
      or has_table_privilege('authenticated',oid,'INSERT,UPDATE,DELETE,TRUNCATE'))
), 'RLS en todo public, lectura anónima exclusivamente por RPC y sin mutación directa');
select ok(not has_function_privilege('anon','public.record_legal_consent_v1(uuid,text,text)','EXECUTE')
  and not has_function_privilege('authenticated','public.record_legal_consent_v1(uuid,text,text)','EXECUTE')
  and has_function_privilege('service_role','public.record_legal_consent_v1(uuid,text,text)','EXECUTE'),
  'solo el servidor registra consentimientos');
select ok(exists (select from storage.buckets where id='catalog' and public and file_size_limit = 8388608
  and allowed_mime_types = array['image/jpeg','image/png','image/webp']),
  'Storage público JPEG PNG WebP y 8 MiB');
select ok(not exists (
  select from pg_proc where pronamespace in ('public'::regnamespace, 'storefront_private'::regnamespace, 'metrics_private'::regnamespace)
    and prosecdef and not (coalesce(proconfig,array[]::text[]) && array['search_path=','search_path=""'])
), 'las funciones SECURITY DEFINER fijan search_path');
select ok(has_function_privilege('anon','public.get_public_storefront_snapshot_v1()','EXECUTE'),
  'anon puede ejecutar el snapshot');
select is(
  (select array_agg(p.proname::text order by p.proname::text collate "C") from pg_proc p
    where p.pronamespace='public'::regnamespace and has_function_privilege('anon',p.oid,'EXECUTE')),
  array['get_public_storefront_snapshot_v1']::text[],
  'ninguna otra RPC pública está disponible para anon');
select * from finish();
rollback;
