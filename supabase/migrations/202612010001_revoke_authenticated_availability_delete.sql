-- The storefront admin updates availability through its existing RLS policies.
-- Rollback: grant delete on table public.availability to authenticated;
revoke delete on table public.availability from authenticated;
