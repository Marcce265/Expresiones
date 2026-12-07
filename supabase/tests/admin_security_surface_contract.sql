begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

create temp table web_admin_functions as
  select p.oid, p.proname, p.prosecdef, p.proconfig
  from pg_proc p where p.pronamespace='public'::regnamespace
    and p.proname in (
      'admin_edit_catalog_v1','admin_change_catalog_state_v1','admin_set_family_order_v1',
      'admin_catalog_image_batch_v1','admin_set_catalog_images_v1','admin_prune_catalog_images_v1',
      'admin_save_storefront_document_v1','admin_get_storefront_document_v1','admin_list_audit_v1'
    );

select is((select count(*)::integer from web_admin_functions),9,'Inventario administrativo incluye las nueve RPC');
select ok(not exists(select from web_admin_functions
  where has_function_privilege('anon',oid,'EXECUTE')
  or not has_function_privilege('authenticated',oid,'EXECUTE')),
  'El visitante anónimo carece de ejecución para todo el inventario administrativo');
select ok(not exists(select from web_admin_functions
  where not prosecdef or not coalesce(proconfig @> array['search_path=""'],false)),
  'Las RPC de escalamiento limitado fijan search_path vacío');
select ok(not exists(select from pg_class
  where relnamespace='storefront_private'::regnamespace and relkind='r'
  and (has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
    or has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE'))),
  'Documentos operativos privados permanecen detrás de las RPC');
select ok(not has_table_privilege('anon','public.admin_audit_logs','SELECT')
  and not has_table_privilege('authenticated','public.admin_audit_logs','INSERT,UPDATE,DELETE,TRUNCATE'),
  'Auditoría fuera del acceso anónimo y sin mutaciones desde roles de cliente');
select ok(exists(select from pg_policy where polrelid='storage.objects'::regclass and polname='catalog_managed_images_insert' and not polpermissive)
  and exists(select from pg_policy where polrelid='storage.objects'::regclass and polname='catalog_managed_images_delete' and not polpermissive),
  'Storage aplica los permisos restrictivos del pipeline de imágenes');

select * from finish();
rollback;
