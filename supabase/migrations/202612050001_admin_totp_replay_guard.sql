create table storefront_private.admin_totp_redemptions (
  user_id uuid not null references auth.users(id) on delete cascade,
  digest text not null check (digest ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null,
  primary key (user_id, digest)
);
alter table storefront_private.admin_totp_redemptions enable row level security;
revoke all on storefront_private.admin_totp_redemptions from public, anon, authenticated;

create function public.admin_totp_unused_v1(p_digest text, p_consume boolean)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  checked_at timestamptz := statement_timestamp();
begin
  if caller is null or not public.is_current_admin() then
    return false;
  end if;
  if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or p_consume is null then
    return false;
  end if;
  if not p_consume then
    return not exists (
      select 1 from storefront_private.admin_totp_redemptions
      where user_id = caller and digest = p_digest and expires_at > checked_at
    );
  end if;
  if not public.can_admin_write() then
    return false;
  end if;

  delete from storefront_private.admin_totp_redemptions
    where user_id = caller and expires_at <= checked_at;
  insert into storefront_private.admin_totp_redemptions (user_id, digest, expires_at)
    values (caller, p_digest, checked_at + interval '90 seconds')
    on conflict do nothing;
  return found;
end;
$$;

revoke all on function public.admin_totp_unused_v1(text, boolean) from public, anon, authenticated;
grant execute on function public.admin_totp_unused_v1(text, boolean) to authenticated;
