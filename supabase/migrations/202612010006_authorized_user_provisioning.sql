-- GoTrue creates the auth.users row before filling app metadata. A one-use
-- provisioning ticket is issued by the database operator instead.
create table storefront_private.user_provisioning(
  email text primary key check (email = lower(btrim(email))),
  valid_until timestamptz not null
);
alter table storefront_private.user_provisioning enable row level security;
revoke all on table storefront_private.user_provisioning from public, anon, authenticated, service_role;

create or replace function storefront_private.require_provisioned_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  delete from storefront_private.user_provisioning
  where email = lower(btrim(new.email)) and valid_until > now();
  if not found then
    raise exception using errcode = '42501', message = 'El registro público está deshabilitado.';
  end if;
  return new;
end;
$$;
