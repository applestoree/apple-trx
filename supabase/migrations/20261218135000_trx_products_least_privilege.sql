-- Catalog access is served through the trx-products Edge Function using service_role.
-- Browser clients must not read or mutate the catalog table directly.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

revoke all privileges on table public.trx_products from public, anon, authenticated;
grant select, insert, update, delete on table public.trx_products to service_role;

notify pgrst, 'reload schema';
commit;
