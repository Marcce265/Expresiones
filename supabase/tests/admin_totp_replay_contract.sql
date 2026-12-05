begin;
create extension if not exists pgtap with schema extensions;
select plan(10);
insert into storefront_private.user_provisioning(email,valid_until) values
  ('fase12-admin@example.invalid',now()+interval '5 minutes'),
  ('fase12-second@example.invalid',now()+interval '5 minutes');
insert into auth.users(id,email) values
  ('81000000-0000-4000-8000-000000000012','fase12-admin@example.invalid'),
  ('81000000-0000-4000-8000-000000000013','fase12-second@example.invalid');
insert into public.admins(user_id) values ('81000000-0000-4000-8000-000000000012');

select ok(not has_function_privilege('anon', 'public.admin_totp_unused_v1(text,boolean)', 'EXECUTE'),
  'anon no ejecuta la RPC');
select ok(not has_table_privilege('authenticated', 'storefront_private.admin_totp_redemptions', 'SELECT,INSERT,UPDATE,DELETE'),
  'authenticated no accede a la tabla privada');
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000013","aal":"aal2","role":"authenticated"}',true);
select is(public.admin_totp_unused_v1(repeat('a',64),false),false,'una cuenta fuera de la lista no consulta el consumo');
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000012","aal":"aal1","role":"authenticated"}',true);
select is(public.admin_totp_unused_v1(repeat('a',64),false),true,'AAL1 puede preguntar si su código está disponible');
select is(public.admin_totp_unused_v1(repeat('a',64),true),false,'AAL1 no puede consumir un código');
select is(public.admin_totp_unused_v1('123456',false),false,'solo acepta HMAC hexadecimales');
select set_config('request.jwt.claims','{"sub":"81000000-0000-4000-8000-000000000012","aal":"aal2","role":"authenticated"}',true);
select is(public.admin_totp_unused_v1(repeat('a',64),true),true,'AAL2 consume una huella libre');
select is(public.admin_totp_unused_v1(repeat('a',64),true),false,'consumo repetido rechazado');
select is(public.admin_totp_unused_v1(repeat('a',64),false),false,'un reto distinto no reabre la huella');
update storefront_private.admin_totp_redemptions set expires_at = now() - interval '1 second';
select is(public.admin_totp_unused_v1(repeat('a',64),false),true,'la huella vence fuera de la ventana TOTP');
select * from finish();
rollback;
