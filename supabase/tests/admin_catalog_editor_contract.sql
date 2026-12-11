begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

insert into storefront_private.user_provisioning(email,valid_until)
values ('editor-fase13@example.invalid',now()+interval '5 minutes');
insert into auth.users(id,email) values ('81000000-0000-4000-8000-000000000015','editor-fase13@example.invalid');
insert into public.admins(user_id) values ('81000000-0000-4000-8000-000000000015');
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000015","aal":"aal1","role":"authenticated"}',true);
select throws_ok($$select public.admin_get_catalog_v1(null)$$,'42501',null,'AAL1 no lee catálogo administrativo');
select throws_ok($$select public.admin_edit_catalog_v1(0,null,'{}')$$,'42501',null,'AAL1 no edita');
select ok(not has_function_privilege('anon','public.admin_get_catalog_v1(text)','EXECUTE'),'anónimo no ejecuta');
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000015","aal":"aal2","role":"authenticated"}',true);

create function pg_temp.catalog_revision() returns bigint language sql as
$$select version from public.catalog_metadata where id='public'$$;
create function pg_temp.new_catalog_change() returns void language sql as
$$update public.catalog_metadata set storefront_write_xid=null where id='public'$$;
create temp table editor_reference(version bigint, family uuid, variant uuid, document jsonb);
insert into editor_reference (version) select pg_temp.catalog_revision();
select lives_ok($$select public.admin_edit_catalog_v1(pg_temp.catalog_revision(),null,
  '{"id":"fase13-editor","category":"materials","name":"Papel de prueba","sku":"F13-F","description":"Descripción de control","unitLabel":"rollo",
    "basePrice":9.25,"stock":30,"stockStatus":"in_stock","isFeatured":true,"leadDays":2,"productionPoints":3,
    "attributes":{"acabado":"satinado"},"tags":["mate"],"startingAt":true,"priceIsEstimate":true,
    "priceTiers":[{"minQuantity":12,"unitPrice":8,"label":"Docena"}],
    "variants":[{"id":"rosa","name":"Rosa","sku":"F13-V","colorHex":"#ff0000","priceOverride":10,"stock":7,"stockStatus":"low_stock",
      "leadDays":1,"productionPoints":2,"attributes":{"textura":"lisa"},"priceTiers":[{"minQuantity":6,"unitPrice":9.5}]}]}')$$,
  'crea producto con variante y tramos');
update editor_reference set family=(select id from public.families where slug='fase13-editor'),
  variant=(select v.id from public.variants v join public.families f on f.id=v.family_id where f.slug='fase13-editor'),
  document=public.admin_get_catalog_v1('fase13-editor')->'editor';
select is(pg_temp.catalog_revision(), (select version + 1 from editor_reference),'creación incrementa versión una sola vez');
select ok((select document @> '{"id":"fase13-editor","category":"materials","name":"Papel de prueba","sku":"F13-F","description":"Descripción de control","unitLabel":"rollo","basePrice":9.25,"stock":30,"stockStatus":"in_stock","isFeatured":true,"leadDays":2,"productionPoints":3,"attributes":{"acabado":"satinado"},"tags":["mate"],"startingAt":true,"priceIsEstimate":true,"priceTiers":[{"minQuantity":12,"unitPrice":8,"label":"Docena"}],"variants":[{"id":"rosa","name":"Rosa","sku":"F13-V","colorHex":"#ff0000","priceOverride":10,"stock":7,"stockStatus":"low_stock","leadDays":1,"productionPoints":2,"attributes":{"textura":"lisa"},"priceTiers":[{"minQuantity":6,"unitPrice":9.5}]}]}'::jsonb from editor_reference),'recarga reproduce familia, variante y tramos');
select throws_ok($$select public.admin_edit_catalog_v1(pg_temp.catalog_revision(),null,(select document from editor_reference))$$,'23505',null,'crear un slug existente no sobrescribe');
select throws_ok($$select public.admin_edit_catalog_v1((select version from editor_reference),'fase13-editor',(select document from editor_reference))$$,'40001',null,'rechaza revisión obsoleta');
select pg_temp.new_catalog_change();
select throws_ok($$select public.admin_edit_catalog_v1(pg_temp.catalog_revision(),'fase13-editor',
  (select document || '{"id":"fase13-fallo","priceTiers":[{"minQuantity":0,"unitPrice":8}]}'::jsonb from editor_reference))$$,'22023',null,'un tramo inválido aborta el guardado tras renombrar');
select ok(not exists(select 1 from public.families where slug='fase13-fallo') and
  public.admin_get_catalog_v1('fase13-editor')->'editor'=(select document from editor_reference) and
  pg_temp.catalog_revision()=(select version+1 from editor_reference),'revierte slug, datos y revisión');
select throws_ok($$select public.admin_edit_catalog_v1(pg_temp.catalog_revision(),null,
  (select document || '{"id":"fase13-sku","variants":[]}'::jsonb from editor_reference))$$,'23505',null,'rechaza SKU ya asignado');
select pg_temp.new_catalog_change();
select lives_ok($$select public.admin_edit_catalog_v1(pg_temp.catalog_revision(),'fase13-editor',
  (select jsonb_set(document || '{"id":"fase13-editado","name":"Papel editado"}'::jsonb,'{variants,0,id}','"rosa-nuevo"') from editor_reference))$$,'edita y renombra slug de familia y de variante');
select ok(exists(select 1 from public.families f join public.variants v on v.family_id=f.id join editor_reference r on r.family=f.id and r.variant=v.id
  where f.slug='fase13-editado' and v.slug='rosa-nuevo'),'renombrar conserva UUID de familia y variante');
select is(pg_temp.catalog_revision(),(select version+2 from editor_reference),'edición incrementa revisión una sola vez');
select ok(exists(select 1 from public.admin_audit_logs a, editor_reference r where a.resource_id=r.family::text and a.action='update' and a.actor_id='81000000-0000-4000-8000-000000000015'),'la edición queda asociada al administrador');
update public.families set cover_path = 'editor.webp', cover_thumb_path = 'tarjeta.webp' where slug = 'fase13-editado';
update public.variants set thumb_path = 'variante.webp' where id = (select variant from editor_reference);
select ok(public.admin_get_catalog_v1(null) -> 'items' @>
  '[{"id":"fase13-editado","unitLabel":"rollo","image":"tarjeta.webp"}]'::jsonb, 'el catálogo administrativo entrega la miniatura y la unidad');
select ok(public.admin_get_catalog_v1('fase13-editado') -> 'editor' @>
  '{"image":"editor.webp","variants":[{"id":"rosa-nuevo","image":"variante.webp"}]}'::jsonb, 'el editor entrega portada y miniatura de variante');
select pg_temp.new_catalog_change();
select lives_ok($$select public.admin_change_catalog_state_v1(pg_temp.catalog_revision(),'fase13-editado','hide',null)$$,'oculta sin borrar');
select is((public.admin_get_catalog_v1('fase13-editado')->'editor'->>'isActive')::boolean,false,'admin sigue leyendo producto oculto');
select throws_ok($$select public.admin_change_catalog_state_v1(pg_temp.catalog_revision(),'fase13-editado','delete','equivocado')$$,'22023',null,'borrado exige slug exacto');
select pg_temp.new_catalog_change();
select lives_ok($$select public.admin_change_catalog_state_v1(pg_temp.catalog_revision(),'fase13-editado','restore',null)$$,'restaura el producto');
select throws_ok($$select public.admin_change_catalog_state_v1(pg_temp.catalog_revision(),'fase13-editado','delete','fase13-editado')$$,'22023',null,'borrado definitivo exige ocultar primero');
select pg_temp.new_catalog_change();
select lives_ok($$select public.admin_change_catalog_state_v1(pg_temp.catalog_revision(),'fase13-editado','hide',null)$$,'vuelve a ocultar el fixture');
select pg_temp.new_catalog_change();
select lives_ok($$select public.admin_change_catalog_state_v1(pg_temp.catalog_revision(),'fase13-editado','delete','fase13-editado')$$,'borra el fixture oculto con confirmación exacta');
select ok(public.admin_get_catalog_v1('fase13-editado')->'editor'='null'::jsonb
  and not exists(select from public.variants v, editor_reference r where v.id=r.variant)
  and exists(select from public.admin_audit_logs a, editor_reference r
    where a.resource_id=r.family::text and a.action='delete'),'retiro en cascada y auditoría preservada');
select * from finish();
rollback;
