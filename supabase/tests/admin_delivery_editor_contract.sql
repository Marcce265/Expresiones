begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into storefront_private.user_provisioning(email, valid_until)
  values ('entrega-fase19@example.invalid', now() + interval '5 minutes');
insert into auth.users(id, email)
  values ('81000000-0000-4000-8000-000000000022','entrega-fase19@example.invalid');
insert into public.admins(user_id) values ('81000000-0000-4000-8000-000000000022');
update public.site_settings set data = '{"unknownLegacy":true,"texts":{"home.title":"Portada actual"},"whatsappNumber":"00000000000"}'
where id = 'public';
update public.availability set data = '{"unknownLegacy":42,"deliveryWeekdays":{"pickup":[1],"shalom":[2]},"reservedPointsByDate":{"2099-01-01":2},"overridesByDate":{"2099-01-02":{"isClosed":true}}}'
where id = 'public';
update public.catalog_metadata set storefront_write_xid = null where id = 'public';
create temp table delivery_contract as
select version,
  '{"pickupLocation":{"name":"Punto QA","address":"Dirección QA","latitude":-12.07,"longitude":-75.20},
    "checkoutFields":[{"id":"referencia","label":"Referencia","scope":"pickup","enabled":true}]}'::jsonb as settings,
  '{"deliveryWeekdays":{"pickup":[3],"shalom":[6]},"pickupTimeSlotsByWeekday":{"3":["12:00 - 13:00","13:00 - 13:30"]}}'::jsonb as schedule
from public.catalog_metadata where id = 'public';

select ok(not has_function_privilege('anon','public.admin_save_delivery_v1(bigint,jsonb,jsonb)','EXECUTE'),'sin permiso anónimo');
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000022","aal":"aal1","role":"authenticated"}',true);
select throws_ok($$select public.admin_save_delivery_v1(version,settings,schedule) from delivery_contract$$,'42501',null,'AAL1 no publica');
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000022","aal":"aal2","role":"authenticated","email":"entrega-fase19@example.invalid"}',true);
select throws_ok($$select public.admin_save_delivery_v1(version,settings,jsonb_set(schedule,'{pickupTimeSlotsByWeekday,3}','["23:00 - 01:00"]')) from delivery_contract$$,'22023',null,'rechaza horario inválido');
select throws_ok($$select public.admin_save_delivery_v1(version,settings,jsonb_set(schedule,'{deliveryWeekdays,shalom}','[]')) from delivery_contract$$,'22023',null,'requiere al menos un día por método');
select throws_ok($$select public.admin_save_delivery_v1(version,settings,jsonb_set(schedule,'{pickupTimeSlotsByWeekday}','{}')) from delivery_contract$$,'22023',null,'cada día de recojo necesita horario');
select throws_ok($$select public.admin_save_delivery_v1(version,settings || '{"checkoutFields":[{"id":"dni","label":"DNI"}]}',schedule) from delivery_contract$$,'22023',null,'protege campos públicos obligatorios');
select ok((select version from public.catalog_metadata where id='public') = (select version from delivery_contract)
  and not (select data ? 'pickupLocation' from public.site_settings where id='public')
  and (select data -> 'deliveryWeekdays' = '{"pickup":[1],"shalom":[2]}'::jsonb
    from public.availability where id='public'),'ningún documento cambia ante fallos');
select is((select public.admin_save_delivery_v1(version,settings,schedule) from delivery_contract),
  (select version+1 from delivery_contract),'ambos cambios incrementan la revisión una vez');
select ok((select data @> '{"unknownLegacy":true,"texts":{"home.title":"Portada actual"},"pickupLocation":{"address":"Dirección QA"}}'::jsonb
    from public.site_settings where id='public')
  and (select data @> '{"unknownLegacy":42,"reservedPointsByDate":{"2099-01-01":2},"overridesByDate":{"2099-01-02":{"isClosed":true}},"deliveryWeekdays":{"pickup":[3],"shalom":[6]}}'::jsonb
    from public.availability where id='public'),'publica dirección y días conservando portada, reservas y cierres');
select ok((public.get_public_storefront_snapshot_v1() #>> '{settings,pickupLocation,address}') = 'Dirección QA'
  and (select count(*) from public.admin_audit_logs where actor_email='entrega-fase19@example.invalid') >= 2, 'entrega la dirección por el contrato público y audita ambos cambios');
select throws_ok($$select public.admin_save_delivery_v1(version,settings,schedule) from delivery_contract$$,'40001',null,'preserva cambios si otra sesión guardó primero');
select * from finish();
rollback;
