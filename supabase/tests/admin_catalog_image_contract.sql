begin;
create extension if not exists pgtap with schema extensions;
select plan(17);
insert into storefront_private.user_provisioning(email,valid_until)
values ('imagenes-fase14@example.invalid',now()+interval '5 minutes'),
  ('imagenes-fase14-otro@example.invalid',now()+interval '5 minutes');
insert into auth.users(id,email) values
  ('81000000-0000-4000-8000-000000000017','imagenes-fase14@example.invalid'),
  ('81000000-0000-4000-8000-000000000018','imagenes-fase14-otro@example.invalid');
insert into public.admins(user_id) values
  ('81000000-0000-4000-8000-000000000017'),
  ('81000000-0000-4000-8000-000000000018');
insert into public.families(slug,name,category_id,cover_path,cover_detail_path,cover_thumb_path)
  select 'fase14-editor','Fixture imágenes SQL',id,'old.webp','old.webp','old-thumb.webp'
  from public.categories where slug='materials';
insert into public.variants(family_id,slug,name) select id,'marfil','Marfil'
  from public.families where slug='fase14-editor';
update public.catalog_metadata set storefront_write_xid=null where id='public';
create temp table image_version as select version from public.catalog_metadata where id='public';

select ok(not has_function_privilege('anon','public.admin_catalog_image_batch_v1(text,text)','EXECUTE'),'anónimo no puede reservar');
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000017","aal":"aal1","role":"authenticated"}',true);
select throws_ok($$select public.admin_catalog_image_batch_v1('1796496000000-00000000-0000-4000-8000-000000000001','start')$$,'42501',null,'AAL1 no puede reservar');
select throws_ok($$select public.admin_prune_catalog_images_v1()$$,'42501',null,'AAL1 no puede limpiar');

select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000017","aal":"aal2","role":"authenticated"}',true);
select is(public.admin_catalog_image_batch_v1('1796496000000-00000000-0000-4000-8000-000000000001','start'),true,'AAL2 reserva la pareja');
select is(public.admin_catalog_image_batch_v1('1796496000000-00000000-0000-4000-8000-000000000001','start'),false,'una reserva existente no se sobrescribe');
select is(public.can_manage_catalog_image_v1('admin-images/v1/1796496000000-00000000-0000-4000-8000-000000000001/detail.webp','upload'),true,'el dueño puede subir a su reserva');
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000018","aal":"aal2","role":"authenticated"}',true);
select is(public.can_manage_catalog_image_v1('admin-images/v1/1796496000000-00000000-0000-4000-8000-000000000001/detail.webp','upload'),false,'otro admin no puede tomar la reserva');
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000017","aal":"aal2","role":"authenticated"}',true);
select throws_ok($$select public.admin_set_catalog_images_v1((select version from image_version),'fase14-editor',null,'1796496000000-00000000-0000-4000-8000-000000000001')$$,'22023',null,'BD rechaza guardar una pareja ausente');
select is(public.admin_get_catalog_image_v1('fase14-editor',null)->>'detail','old.webp','conserva imagen anterior si incompleto');

insert into storage.objects(bucket_id,name,owner_id,metadata)
select 'catalog','admin-images/v1/1796496000000-00000000-0000-4000-8000-000000000001/'||part||'.webp',
  '81000000-0000-4000-8000-000000000017','{"mimetype":"image/webp","size":200}'::jsonb
from unnest(array['detail','thumb']) part;
select is(public.admin_set_catalog_images_v1((select version from image_version),'fase14-editor',null,'1796496000000-00000000-0000-4000-8000-000000000001'),
  (select version+1 from image_version),'guardado incrementa versión una vez');
select is(public.admin_get_catalog_image_v1('fase14-editor',null)->>'thumbnail',
  'admin-images/v1/1796496000000-00000000-0000-4000-8000-000000000001/thumb.webp','miniatura y detalle se guardan juntos');
select is(public.admin_catalog_image_batch_v1('1796496000000-00000000-0000-4000-8000-000000000001','cancel'),false,'una respuesta perdida no cancela una imagen confirmada');
select is(public.can_manage_catalog_image_v1('admin-images/v1/1796496000000-00000000-0000-4000-8000-000000000001/detail.webp','delete'),false,'Storage protege objetos que siguen referenciados');
select throws_ok($$select public.admin_set_catalog_images_v1((select version from image_version),'fase14-editor','marfil','1796496000000-00000000-0000-4000-8000-000000000001')$$,'40001',null,'otra revisión no puede pisar la imagen');
select is(public.admin_prune_catalog_images_v1(),'{}'::text[],'la limpieza conserva objetos referenciados');
update public.families set cover_path='retired.webp',cover_detail_path='retired.webp',cover_thumb_path='retired-thumb.webp' where slug='fase14-editor';
update storefront_private.catalog_image_batches set created_at=now()-interval '1 hour';
select is(public.admin_prune_catalog_images_v1(),'{}'::text[],'la primera limpieza marca los objetos sin borrarlos');
update storefront_private.catalog_image_batches set unreferenced_at=now()-interval '8 days';
select is(cardinality(public.admin_prune_catalog_images_v1()),2,'la pareja se puede limpiar después de la gracia');
select * from finish();
rollback;
