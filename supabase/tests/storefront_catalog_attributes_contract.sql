begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into public.categories(id, slug, name, kind)
values ('10000000-0000-4000-8000-000000000031', 'fase4-atributos', 'Atributos QA', 'material');
insert into public.families(id, category_id, slug, name, attributes)
values ('10000000-0000-4000-8000-000000000032', '10000000-0000-4000-8000-000000000031',
  'fase4-papel', 'Papel QA',
  '{"catalogGroup":"Papel Coreano","ancho":10,"email":"oculto@example.invalid","module":{"private":true},"sourceImage":"assets/images/repo.webp"}');
insert into public.variants(id, family_id, slug, name, attributes)
values
  ('10000000-0000-4000-8000-000000000033','10000000-0000-4000-8000-000000000032','variante-qa','Variante QA',
    '{"paletteNumber":"01","cropBottom":0.2,"sourceImage":"assets/images/demo/repo.webp","adminNote":"ocultado"}'),
  ('10000000-0000-4000-8000-000000000034','10000000-0000-4000-8000-000000000032','privada-qa','Privada QA',
    '{"sourceImage":"assets/images/../oculto.png","contenido":"https://oculto.invalid/","largo":"oculto@example.invalid"}');

set local role anon;
create temporary table fase4_catalog as select public.get_public_storefront_snapshot_v1() as doc;
select is((select p -> 'attributes' from fase4_catalog, jsonb_array_elements(doc -> 'families') as p where p ->> 'slug' = 'fase4-papel'),
  '{"catalogGroup":"Papel Coreano","ancho":"10"}'::jsonb, 'expone metadatos familiares publicados y en forma de texto');
select is((select p -> 'attributes' from fase4_catalog, jsonb_array_elements(doc -> 'variants') as p where p ->> 'slug' = 'variante-qa'),
  '{"paletteNumber":"01","cropBottom":"0.2","sourceImage":"assets/images/demo/repo.webp"}'::jsonb,
  'conserva identificador de paleta, recorte y referencia pública de imagen');
select is((select p -> 'attributes' from fase4_catalog, jsonb_array_elements(doc -> 'variants') as p where p ->> 'slug' = 'privada-qa'),
  '{}'::jsonb, 'descarta el correo, URL desconocida y el path inválido');
select ok(not has_schema_privilege('anon','storefront_private','USAGE'), 'el esquema de proyección permanece inaccesible');
reset role;
select ok(not has_function_privilege('anon','storefront_private.catalog_attributes(jsonb,boolean)','EXECUTE'),
  'la función auxiliar permanece privada');
select * from finish();
rollback;
