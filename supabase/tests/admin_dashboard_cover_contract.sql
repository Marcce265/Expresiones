begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into storefront_private.user_provisioning(email,valid_until)
  values ('portada-fase19@example.invalid',now()+interval '5 minutes');
insert into auth.users(id,email)
  values ('81000000-0000-4000-8000-000000000021','portada-fase19@example.invalid');
insert into public.admins(user_id) values ('81000000-0000-4000-8000-000000000021');

update public.site_settings set data = '{"texts":{"legacy.secret":"privado","home.heroImage":"old.webp"},"otherSetting":true}'
  where id = 'public';
update public.catalog_metadata set storefront_write_xid = null where id = 'public';
create temp table cover_contract as
  select version, '{"description":"Tablero QA","eyebrow":"Portada","title":"Portada QA","subtitle":"Cinta y papel"}'::jsonb copy
  from public.catalog_metadata where id = 'public';

select ok(not has_function_privilege('anon','public.admin_get_dashboard_v1()','EXECUTE')
  and not has_function_privilege('anon','public.admin_save_cover_v1(bigint,jsonb,text)','EXECUTE'),
  'anónimo no tiene privilegios sobre el panel ni la portada');
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000021","aal":"aal1","role":"authenticated"}',true);
select throws_ok($$ select public.admin_get_dashboard_v1() $$,'42501',null,'AAL1 no lee el tablero');
select throws_ok($$ select public.admin_save_cover_v1(version,copy,null) from cover_contract $$,'42501',null,'AAL1 no guarda la portada');
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000021","aal":"aal2","role":"authenticated","email":"portada-fase19@example.invalid"}',true);
select is((public.admin_get_dashboard_v1() ->> 'productCount')::bigint,(select count(*) from public.families),'el tablero presenta el conteo de productos');
select throws_ok($$ select public.admin_save_cover_v1(version,copy || '{"other":"no"}',null) from cover_contract $$,'22023',null,'rechaza campos ajenos a la portada');
select is((select public.admin_save_cover_v1(version,copy,null) from cover_contract),
  (select version+1 from cover_contract),'editar solo el texto incrementa la revisión');
select ok((select data #>> '{texts,legacy.secret}' = 'privado' and data #>> '{texts,home.heroImage}' = 'old.webp' and data ? 'otherSetting'
  from public.site_settings where id = 'public')
  and public.get_public_storefront_snapshot_v1() #>> '{settings,texts,home.title}' = 'Portada QA'
  and public.get_public_storefront_snapshot_v1()::text !~ 'Tablero QA', 'conserva otros ajustes y la portada pública no expone el texto administrativo');
select throws_ok($$ select public.admin_save_cover_v1(version,copy,null) from cover_contract $$,'40001',null,'una versión anterior no sobrescribe la portada');
select is(public.admin_catalog_image_batch_v1('1796496000000-00000000-0000-4000-8000-000000000021','start'),true,'reserva la nueva imagen');
select throws_ok($$ select public.admin_save_cover_v1(version+1,copy,'1796496000000-00000000-0000-4000-8000-000000000021')
  from cover_contract $$,'22023',null,'sin un objeto reservado y guardado no cambia la imagen');

insert into storage.objects(bucket_id,name,owner_id,metadata)
  values ('catalog','admin-images/v1/1796496000000-00000000-0000-4000-8000-000000000021/detail.webp',
    '81000000-0000-4000-8000-000000000021','{"mimetype":"image/webp","size":200}');
update public.catalog_metadata set storefront_write_xid = null where id = 'public';
select is((select public.admin_save_cover_v1(version+1,copy,'1796496000000-00000000-0000-4000-8000-000000000021') from cover_contract),
  (select version+2 from cover_contract),'la imagen y la revisión se confirman en una transacción');
select ok(public.get_public_storefront_snapshot_v1() #>> '{settings,texts,home.heroImage}' =
  'admin-images/v1/1796496000000-00000000-0000-4000-8000-000000000021/detail.webp'
  and not public.can_manage_catalog_image_v1('admin-images/v1/1796496000000-00000000-0000-4000-8000-000000000021/detail.webp','delete')
  and not public.admin_catalog_image_batch_v1('1796496000000-00000000-0000-4000-8000-000000000021','cancel'),
  'la portada nueva es pública y reintentar una cancelación no retira la imagen vigente');
select * from finish();
rollback;
