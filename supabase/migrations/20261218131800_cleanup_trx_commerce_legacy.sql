-- Finalize the no-inventory, single-order-ledger design.
-- Remove triggers that still reference deleted legacy tables before removing their functions.
drop trigger if exists trx_orders_log_events on public.trx_orders;
drop function if exists public.trx_log_order_event();

drop trigger if exists trx_orders_finalize_inventory on public.trx_orders;
drop function if exists public.trx_finalize_order_inventory();

drop function if exists public.trx_seed_inventory_from_product();
drop function if exists public.trx_prevent_product_delete_with_reservations();

alter table public.trx_orders
  drop column if exists inventory_released_at,
  drop column if exists inventory_committed_at;

create or replace function public.trx_guard_order_updates()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  new.updated_at := now();
  if old.status in ('cancelled','completed') and new.status <> old.status then
    raise exception using errcode = 'P0001', message = 'FINAL_ORDER_STATUS_IS_TERMINAL';
  end if;
  return new;
end;
$function$;

revoke all on function public.trx_guard_order_updates() from public, anon, authenticated;
grant execute on function public.trx_guard_order_updates() to service_role;

drop trigger if exists trx_orders_guard_updates on public.trx_orders;
create trigger trx_orders_guard_updates
before update of status on public.trx_orders
for each row execute function public.trx_guard_order_updates();

notify pgrst, 'reload schema';
