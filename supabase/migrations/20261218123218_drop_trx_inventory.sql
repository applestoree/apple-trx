-- Remove the dedicated inventory ledger and its product triggers.
drop trigger if exists trx_products_seed_inventory on public.trx_products;
drop trigger if exists trx_products_prevent_delete_with_reservations on public.trx_products;
drop table if exists public.trx_inventory;
