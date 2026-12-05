begin;
create extension if not exists pgtap with schema extensions;
select plan(25);
insert into storefront_private.user_provisioning(email,valid_until)
  values ('ajustes-fase15@example.invalid',now()+interval '5 minutes'),('ajustes-fase15-otro@example.invalid',now()+interval '5 minutes');
insert into auth.users(id,email) values
  ('81000000-0000-4000-8000-000000000019','ajustes-fase15@example.invalid'),
  ('81000000-0000-4000-8000-000000000020','ajustes-fase15-otro@example.invalid');
insert into public.admins(user_id) values
  ('81000000-0000-4000-8000-000000000019'),('81000000-0000-4000-8000-000000000020');
update public.site_settings set data='{"legacySwitch":"interno","texts":{"admin.secret":"privado"},"checkoutFields":[]}' where id='public';
update public.availability set data='{"deliveryWeekdays":{"pickup":[1],"shalom":[6]},"reservedPointsByDate":{"2099-01-01":2}}' where id='public';
update public.catalog_metadata set storefront_write_xid=null where id='public';
create temp table settings_checks as
  select version,
    '{"whatsappNumber":"00000000000","pickupLocation":{"latitude":-12,"longitude":-75},"texts":{"home.title":"Escaparate QA"},"checkoutFields":[{"id":"occasion","label":"Ocasión","scope":"pickup","required":true},{"id":"hidden","label":"Interno","enabled":false}]}'::jsonb as settings,
    jsonb_build_object('timezone','America/Lima','horizonDays',45,'minimumLeadDays',5,
      'weeklyCapacityPoints','{"1":24,"2":24,"3":24,"4":24,"5":24,"6":12,"7":0}'::jsonb,
      'reservedPointsByDate','{"2099-01-01":2}'::jsonb,
      'deliveryWeekdays','{"pickup":[1,2,3,4,5,6],"shalom":[1,6]}'::jsonb,
      'pickupTimeSlots','["07:00 - 08:00","08:00 - 09:00"]'::jsonb,
      'pickupTimeSlotsByWeekday','{"6":[]}'::jsonb,
      'overridesByDate', jsonb_build_object(
        ((now() at time zone 'America/Lima')::date+6)::text,'{"isClosed":true,"reason":"agenda interna"}'::jsonb,
        ((now() at time zone 'America/Lima')::date+7)::text,'{"isClosed":false,"capacityPoints":9}'::jsonb)) as capacity
  from public.catalog_metadata where id='public';
select ok(not has_function_privilege('anon','public.admin_get_storefront_document_v1(text)','EXECUTE')
  and not has_function_privilege('anon','public.admin_list_audit_v1(bigint)','EXECUTE')
  and not has_function_privilege('anon','public.admin_save_storefront_document_v1(bigint,text,jsonb)','EXECUTE'),'anónimo sin privilegios administrativos');
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000019","aal":"aal1","role":"authenticated"}',true);
select throws_ok($$select public.admin_get_storefront_document_v1('settings')$$,'42501',null,'AAL1 no lee los ajustes');
select throws_ok($$select public.admin_list_audit_v1(null)$$,'42501',null,'AAL1 no lee la auditoría');
select throws_ok($$select public.admin_save_storefront_document_v1(version,'settings',settings) from settings_checks$$,'42501',null,'AAL1 no guarda');
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000019","aal":"aal2","role":"authenticated","email":"ajustes-fase15@example.invalid"}',true);
select is(public.admin_get_storefront_document_v1('settings') #> '{data,texts}', '{}'::jsonb,'abre ajustes legados incompletos');
select throws_ok($$select public.admin_save_storefront_document_v1(version,'settings',jsonb_set(settings,'{checkoutFields,1,id}','"Occasion"')) from settings_checks$$,'22023',null,'rechaza campo duplicado sin distinguir mayúsculas');
select throws_ok($$select public.admin_save_storefront_document_v1(version,'settings',jsonb_set(settings,'{checkoutFields,0,id}','"phone"')) from settings_checks$$,'22023',null,'protege el identificador de un campo obligatorio');
select throws_ok($$select public.admin_save_storefront_document_v1(version,'settings',jsonb_set(settings,'{checkoutFields,0,required}','"false"')) from settings_checks$$,'22023',null,'rechaza un tipo de campo inválido');
select throws_ok($$select public.admin_save_storefront_document_v1(version,'settings',jsonb_set(settings,'{pickupLocation,latitude}','91')) from settings_checks$$,'22023',null,'rechaza coordenadas fuera de rango');
select throws_ok($$select public.admin_save_storefront_document_v1(version,'settings',settings || '{"texts":{"home.heroImage":"https://externo.example/imagen.webp"}}') from settings_checks$$,'22023',null,'rechaza imágenes de un origen externo');
select throws_ok($$select public.admin_save_storefront_document_v1(version,'capacity',jsonb_set(capacity,'{pickupTimeSlots}','["25:00 - 26:00"]')) from settings_checks$$,'22023',null,'rechaza horas inexistentes');
select throws_ok($$select public.admin_save_storefront_document_v1(version,'capacity',jsonb_set(capacity,'{pickupTimeSlots}','["23:00 - 01:00"]')) from settings_checks$$,'22023',null,'rechaza intervalos que cruzan medianoche');
select throws_ok($$select public.admin_save_storefront_document_v1(version,'capacity',jsonb_set(capacity,'{pickupTimeSlots}','["07:00 - 08:00","07:30 - 09:00"]')) from settings_checks$$,'22023',null,'rechaza intervalos solapados');
select throws_ok($$select public.admin_save_storefront_document_v1(version,'capacity',jsonb_set(capacity,'{reservedPointsByDate}','{}')) from settings_checks$$,'22023',null,'preserva las reservas existentes');
select throws_ok($$select public.admin_save_storefront_document_v1(version,'capacity',jsonb_set(capacity,'{minimumLeadDays}','46')) from settings_checks$$,'22023',null,'la anticipación debe caber en el horizonte');
select is((select version from public.catalog_metadata where id='public'),(select version from settings_checks),'los rechazos no mueven la revisión');
select is((select public.admin_save_storefront_document_v1(version,'settings',settings) from settings_checks),(select version+1 from settings_checks),'contenido guardado incrementa la revisión');
select ok(public.get_public_storefront_snapshot_v1() #>> '{settings,texts,home.title}'='Escaparate QA'
  and (public.get_public_storefront_snapshot_v1() #> '{settings,checkoutFields}') @> '[{"id":"occasion"}]'::jsonb
  and public.get_public_storefront_snapshot_v1()::text !~ '(privado|legacySwitch|"hidden")'
  and (select data #>> '{texts,admin.secret}'='privado' from public.site_settings where id='public'),'publica solo el contenido habilitado y conserva el texto legado');
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000020","aal":"aal2","role":"authenticated","email":"ajustes-fase15-otro@example.invalid"}',true);
select throws_ok($$select public.admin_save_storefront_document_v1(version,'capacity',capacity) from settings_checks$$,'40001',null,'una segunda sesión no pisa una revisión');
update public.catalog_metadata set storefront_write_xid=null where id='public';
select is((select public.admin_save_storefront_document_v1(version+1,'capacity',capacity) from settings_checks),(select version+2 from settings_checks),'reintento con revisión actual guarda el calendario');
select ok(public.get_public_storefront_snapshot_v1() #>> '{capacity,minimumLeadDays}'='5'
  and public.get_public_storefront_snapshot_v1() #> '{capacity,closedDates}' ? ((now() at time zone 'America/Lima')::date+6)::text
  and public.get_public_storefront_snapshot_v1() #> '{capacity,availablePointsByDate}' ->> ((now() at time zone 'America/Lima')::date+7)::text = '9'
  and public.get_public_storefront_snapshot_v1()::text !~ '(reservedPointsByDate|agenda interna)','publica cierre, excepción y anticipación sin datos internos');
select ok(public.admin_list_audit_v1(null) @> '[{"resource_type":"availability","actor_email":"ajustes-fase15-otro@example.invalid"},{"resource_type":"site_settings","actor_email":"ajustes-fase15@example.invalid"}]'
  and jsonb_array_length(public.admin_list_audit_v1(((public.admin_list_audit_v1(null)->0)->>'id')::bigint)) <
      jsonb_array_length(public.admin_list_audit_v1(null))
  and not has_table_privilege('authenticated','public.admin_audit_logs','INSERT,UPDATE,DELETE'),'audita ambos cambios, pagina y bloquea escrituras directas');
update public.catalog_metadata set storefront_write_xid=null where id='public';
select is((select public.admin_save_storefront_document_v1(version+2,'capacity',capacity) from settings_checks),(select version+2 from settings_checks),'repetir un documento confirmado no cambia su revisión');
select is((select count(*)::integer from jsonb_array_elements(public.admin_list_audit_v1(null)) row
  where row ->> 'actor_email' in ('ajustes-fase15-otro@example.invalid','ajustes-fase15@example.invalid')),2,'reintentos sin cambios no crean auditorías duplicadas');
select ok(to_regclass('public.customer_orders') is null and to_regclass('public.customer_profiles') is null
  and not has_function_privilege('anon','public.record_product_popularity(text,text,integer)','EXECUTE'),'compras, cuentas de cliente y analítica quedan desactivadas');
select * from finish();
rollback;
