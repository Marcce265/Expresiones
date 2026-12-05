-- Disable admin session traffic before reverting the replay guard.
drop function public.admin_totp_unused_v1(text, boolean);
drop table storefront_private.admin_totp_redemptions;
