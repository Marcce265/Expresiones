-- Las funciones auxiliares de permisos no deben ser invocables por /rest/v1/rpc.
-- Se mueven a un esquema no expuesto por PostgREST; las políticas RLS las
-- referencian por OID y siguen funcionando.
create schema if not exists app_private;
revoke all on schema app_private from public;
grant usage on schema app_private to anon, authenticated;

alter function public.is_current_admin() set schema app_private;
alter function public.is_aal2() set schema app_private;
alter function public.is_family_public(uuid) set schema app_private;
alter function public.is_variant_public(uuid) set schema app_private;
alter function public.can_admin_write() set schema app_private;
alter function public.import_legacy_presentations() set schema app_private;

create or replace function app_private.can_admin_write()
returns boolean language sql stable set search_path = '' as $$
  select app_private.is_current_admin() and app_private.is_aal2();
$$;

create or replace function app_private.is_variant_public(target_variant_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.variants v
    where v.id = target_variant_id and v.active and app_private.is_family_public(v.family_id)
  );
$$;

grant execute on function app_private.is_current_admin() to anon, authenticated;
grant execute on function app_private.is_aal2() to anon, authenticated;
grant execute on function app_private.can_admin_write() to anon, authenticated;
grant execute on function app_private.is_family_public(uuid) to anon, authenticated;
grant execute on function app_private.is_variant_public(uuid) to anon, authenticated;
revoke all on function app_private.import_legacy_presentations() from public, anon, authenticated;
