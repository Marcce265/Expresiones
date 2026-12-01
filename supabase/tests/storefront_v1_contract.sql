begin;
create extension if not exists pgtap with schema extensions;
select plan(20);
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000001","aal":"aal2","role":"authenticated"}',true);
insert into storefront_private.user_provisioning(email,valid_until)
  values ('fase3-sql@example.invalid',now()+interval '5 minutes');
insert into auth.users(id,email)
values ('81000000-0000-4000-8000-000000000001','fase3-sql@example.invalid');
insert into public.admins(user_id) values ('81000000-0000-4000-8000-000000000001');
-- Each mutation is a separate production transaction. Savepoint the version
-- marker here to test those transitions without committing the fixtures.
create function pg_temp.reset_write_marker() returns void language sql as $$
  update public.catalog_metadata set storefront_write_xid=null where id='public';
$$;
select pg_temp.reset_write_marker();
create temp table phase3_version(start_version bigint);
insert into phase3_version select version from public.catalog_metadata where id='public';

select lives_ok($$select * from public.admin_save_catalog_family_v1(
  (select start_version from phase3_version),
  '{"id":"fase3-publica","name":"Pública","basePrice":5,"attributes":{"email":"oculto@example.invalid"},
    "variants":[{"id":"activa","name":"Activa","sku":"FASE3-001","priceOverride":6},{"id":"inactiva","name":"Inactiva","isActive":false}],
    "priceTiers":[{"minQuantity":2,"unitPrice":4}]}'::jsonb)$$, 'guardado atómico con variantes y tramos');
select is((select version from public.catalog_metadata where id='public'), (select start_version+1 from phase3_version),
  'enumera una sola revisión por operación compuesta');
select throws_ok($$select public.admin_set_family_order_v1((select start_version from phase3_version),
  'materials',array['fase3-publica'])$$, '40001', 'El escaparate cambió. Recarga antes de guardar.', 'rechaza una edición con versión vieja');
select throws_ok($$select public.admin_save_catalog_family_v1((select version from public.catalog_metadata where id='public'),
  '{"id":"fase3-negativa","name":"Negativa","basePrice":-1}'::jsonb)$$, '22023', null, 'rechaza precio negativo');
select throws_ok($$select public.admin_save_catalog_family_v1((select version from public.catalog_metadata where id='public'),
  '{"id":"fase3-overflow","name":"Overflow","basePrice":99999999999999}'::jsonb)$$, '22003', null, 'rechaza overflow de precio');
select throws_ok($$select public.admin_save_catalog_family_v1((select version from public.catalog_metadata where id='public'),
  '{"id":"fase3-publica","name":"No persistir","basePrice":5,"variants":[{"id":"nueva","name":"Nueva","sku":"FASE3-001"}]}'::jsonb)$$,
  '23505', null, 'SKU duplicado aborta una escritura tras actualizar la familia');
select is((select name from public.families where slug='fase3-publica'), 'Pública', 'se revierte el nombre en fallo transaccional');
select ok(not exists (select from public.variants where slug='nueva')
  and (select version from public.catalog_metadata where id='public')=(select start_version+1 from phase3_version),
  'se revierten variantes y revisión');
select throws_ok($$select public.admin_save_storefront_document_v1((select version from public.catalog_metadata where id='public'),
  'capacity','[]'::jsonb)$$, '22023', 'Documento inválido o demasiado grande.', 'rechaza calendario malformado');
select pg_temp.reset_write_marker();
update public.site_settings set data = '{"whatsappNumber":"00000000000","adminEmail":"oculto@example.invalid",
  "texts":{"brand.name":"Expresiones","admin.homeDescription":"oculto@example.invalid"},
  "checkoutFields":[{"id":"x","label":"Nombre","enabled":false}]}'::jsonb where id='public';
update public.availability set data=jsonb_set(data, '{internal}', '"oculto@example.invalid"'::jsonb) where id='public';
create temp table phase3_snapshot as select public.get_public_storefront_snapshot_v1() as doc;
select is((select doc ->> 'schemaVersion' from phase3_snapshot),'1','versión de esquema fija');
select ok((select doc #>> '{settings,texts,brand.name}' = 'Expresiones'
  and (doc::text not like '%oculto@example.invalid%') from phase3_snapshot),
  'el snapshot conserva textos públicos y oculta datos internos');
select is((select jsonb_array_length(doc -> 'variants') from phase3_snapshot),1,'filtra variantes inactivas');
select is((select jsonb_array_length(doc -> 'familyPriceTiers') from phase3_snapshot),1,'conserva tramos de precio');
select ok((select octet_length(doc::text) < 262144 from phase3_snapshot),'snapshot por debajo del presupuesto');
select ok(not has_table_privilege('authenticated','public.admin_audit_logs','INSERT,UPDATE,DELETE'),
  'la auditoría es inmutable desde la API');
select pg_temp.reset_write_marker();
select lives_ok($$select public.admin_set_family_order_v1(
  (select version from public.catalog_metadata where id='public'),'materials',array['fase3-publica'])$$,
  'permite el reordenamiento completo de una categoría');
select is((select sort_order from public.families where slug='fase3-publica'), 0, 'persiste el orden');
select pg_temp.reset_write_marker();
select lives_ok($$select public.admin_save_storefront_document_v1(
  (select version from public.catalog_metadata where id='public'),'settings',
  '{"whatsappNumber":"00000000000","pickupLocation":{},"checkoutFields":[],"texts":{"brand.name":"Edición QA"}}')$$,
  'permite guardar una configuración válida');
select is(public.get_public_storefront_snapshot_v1() #>> '{settings,texts,brand.name}', 'Edición QA',
  'expone la edición válida en la siguiente lectura');
select throws_ok($$insert into auth.users(id,email) values (
  '81000000-0000-4000-8000-000000000002','sin-permiso@example.invalid')$$,
  '42501','El registro público está deshabilitado.','rechaza el alta sin permiso de un solo uso');
select * from finish();
rollback;
