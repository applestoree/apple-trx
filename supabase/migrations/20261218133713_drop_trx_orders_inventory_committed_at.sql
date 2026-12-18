-- Remove the final legacy inventory marker from the order ledger.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

alter table public.trx_orders
  drop column if exists inventory_committed_at;

notify pgrst, 'reload schema';
commit;
