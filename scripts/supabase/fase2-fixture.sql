\set ON_ERROR_STOP on
begin;

do $guard$
begin
  if current_database() !~ '^exp_fase2_src_[0-9]+_[0-9]+$' then
    raise exception 'Los fixtures exigen una base desechable de origen.';
  end if;
end;
$guard$;

insert into auth.users (id, email, role, aud, raw_user_meta_data, created_at, updated_at)
values
  (
    '10000000-0000-4000-8000-000000000001',
    'administracion@example.invalid',
    'authenticated',
    'authenticated',
    '{}',
    '2026-12-01T12:00:00Z',
    '2026-12-01T12:00:00Z'
  ),
  (
    '10000000-0000-4000-8000-000000000002',
    'cliente@example.invalid',
    'authenticated',
    'authenticated',
    '{"account_type":"customer","full_name":"Cliente sintético","phone":"000000001"}',
    '2026-12-01T12:00:00Z',
    '2026-12-01T12:00:00Z'
  );

insert into public.admins (user_id, display_name, created_at)
values ('10000000-0000-4000-8000-000000000001', 'Administración sintética', '2026-12-01T12:00:00Z');

insert into public.catalog_metadata (id, version)
values ('public', 1);

insert into public.categories (id, slug, name, kind)
values ('20000000-0000-4000-8000-000000000001', 'materiales-prueba', 'Materiales de prueba', 'material');

insert into public.families (id, slug, name, category_id, base_price, stock_count)
values (
  '30000000-0000-4000-8000-000000000001',
  'cinta-de-prueba',
  'Cinta de prueba',
  '20000000-0000-4000-8000-000000000001',
  4,
  20
);

insert into public.variants (id, family_id, slug, name, color_hex, base_price)
values (
  '40000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000001',
  'azul',
  'Azul',
  '#0066AA',
  4
);

insert into public.family_price_tiers (id, family_id, min_qty, unit_price)
values ('50000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 2, 3.50);

insert into public.customer_orders (
  id, user_id, total, total_quantity, customer_name, customer_phone, delivery_method,
  payment_reference, payment_method, snapshot, created_at
)
values (
  'pedido-sintetico-fase2',
  '10000000-0000-4000-8000-000000000002',
  7,
  2,
  'Cliente sintético',
  '000000001',
  'pickup',
  'referencia-sintetica-fase2',
  'synthetic',
  '{"items":[{"productId":"cinta-de-prueba","variantId":"azul","quantity":2,"unitPrice":3.50,"lineTotal":7.00}],"payment":{"amount":7.00}}',
  '2026-12-01T12:00:00Z'
);

insert into public.availability (id, data)
values ('public', '{"deliveryWeekdays":{"pickup":[1,2,3,4,5,6],"shalom":[1,6]}}');
insert into public.site_settings (id, data)
values ('public', '{"fixture":true}');

insert into public.legal_consents (id, context, terms_accepted, privacy_accepted)
values ('60000000-0000-4000-8000-000000000001', 'checkout_coordination', true, true);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('catalog', 'catalog', true, 8388608, array['image/jpeg', 'image/png', 'image/webp']);

-- Este objeto representa el metadato Postgres del Storage. No adjunta un archivo real.
insert into storage.objects (bucket_id, name, metadata)
values ('catalog', 'fase-2/objeto-sintetico.webp', '{"size":24,"mimetype":"image/webp"}');

-- Demuestra que se restauran datos asociados a las migraciones de la aplicación.
insert into supabase_migrations.schema_migrations (version, name, statements)
values ('202612010001', 'revoke_authenticated_availability_delete', array[]::text[]);

commit;
