-- Destructive contract: local/staging now; production only in the approved cutover.
begin;
do $$
begin
  if exists (select from public.customer_profiles) or exists (select from public.customer_orders) then
    raise exception 'Hay datos legados. Respalda y concilia antes de retirar las tablas.';
  end if;
  if exists (select from auth.users u where not exists (select from public.admins a where a.user_id = u.id)) then
    raise exception 'Hay cuentas fuera de la allowlist. Concilia Auth antes del corte.';
  end if;
  if exists (select from storage.buckets where id = 'customer-avatars') then
    raise exception 'Respalda y retira los avatares mediante la API de Storage antes del corte.';
  end if;
end;
$$;
drop trigger if exists create_customer_profile_after_signup on auth.users;
drop table public.customer_orders;
drop table public.customer_profiles;
drop function public.enforce_customer_order_security();
drop function public.enforce_customer_profile_security();
drop function public.create_customer_profile();
drop policy if exists customer_avatars_read_own on storage.objects;
drop policy if exists customer_avatars_insert_own on storage.objects;
drop policy if exists customer_avatars_delete_own on storage.objects;
drop policy if exists catalog_admin_list on storage.objects;
create policy catalog_admin_list on storage.objects for select to authenticated
  using (bucket_id = 'catalog' and public.can_admin_write());

revoke all on all tables in schema public from public, anon;
revoke insert, update, delete, truncate on all tables in schema public from authenticated;
revoke all on function public.admin_save_catalog_family(jsonb), public.admin_delete_catalog_family(text),
  public.record_product_popularity(text,text,integer),
  metrics_private.record_product_popularity_internal(text,text,integer),
  public.is_family_public(uuid), public.is_variant_public(uuid), public.is_current_admin()
  from public, anon, authenticated;
grant execute on function public.is_current_admin(), public.is_family_public(uuid), public.is_variant_public(uuid)
  to authenticated;
revoke usage on schema metrics_private from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke insert,update,delete,truncate on tables from authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated;

drop policy if exists legal_consents_insert_valid on public.legal_consents;
drop policy if exists legal_consents_read_own_or_admin on public.legal_consents;
create policy legal_consents_admin_read on public.legal_consents for select to authenticated using (public.can_admin_write());

do $$
declare table_name text;
begin
  foreach table_name in array array['categories','families','variants','family_price_tiers','variant_price_tiers',
    'catalog_metadata','availability','site_settings','product_popularity','admin_audit_logs','legal_consents']
  loop
    execute format('create policy storefront_aal2_required on public.%I as restrictive for select to authenticated using ((select public.can_admin_write()))', table_name);
  end loop;
  foreach table_name in array array['categories','families','variants','family_price_tiers','variant_price_tiers'] loop
    execute format('drop trigger %I on public.%I', table_name || '_bump_catalog', table_name);
  end loop;
  foreach table_name in array array['categories','families','variants','family_price_tiers','variant_price_tiers',
    'availability','site_settings']
  loop
    execute format('create trigger storefront_bump_version after insert or update or delete on public.%I for each statement execute function storefront_private.bump_storefront_version()', table_name);
  end loop;
end;
$$;

-- Protect Auth even if the hosted signup setting is accidentally re-enabled.
create function storefront_private.require_provisioned_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.raw_app_meta_data ->> 'expresiones_provisioned' is distinct from 'true' then
    raise exception using errcode = '42501', message = 'El registro público está deshabilitado.';
  end if;
  return new;
end;
$$;
revoke all on function storefront_private.require_provisioned_user() from public, anon, authenticated;
create trigger storefront_provisioned_user before insert on auth.users
for each row execute function storefront_private.require_provisioned_user();

grant execute on function public.admin_save_catalog_family_v1(bigint,jsonb),
  public.admin_set_family_order_v1(bigint,text,text[]),
  public.admin_save_storefront_document_v1(bigint,text,jsonb) to authenticated;

update storage.buckets set public = true, file_size_limit = 8388608,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'] where id = 'catalog';
commit;
