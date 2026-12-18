-- Commerce catalog and the original operational ledgers.
create table if not exists public.trx_products (
  id text primary key,
  item_group_id text not null,
  title text not null,
  description text,
  rich_text_description text,
  brand text not null default 'Apple',
  product_type text not null,
  google_product_category text,
  availability text default 'in stock',
  condition text default 'new',
  size text,
  color text,
  price text not null,
  sale_price text,
  sale_price_effective_date text,
  link text,
  image_link text not null,
  additional_image_link jsonb not null default '[]'::jsonb,
  quantity_to_sell_on_facebook integer default 0,
  custom_label_0 text,
  custom_label_1 text,
  custom_label_2 text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  fb_product_category text,
  gtin text,
  mpn text,
  custom_label_3 text,
  custom_label_4 text
);

alter table public.trx_products enable row level security;
grant all on table public.trx_products to anon, authenticated, service_role;

alter table public.trx_orders
  add column if not exists inventory_released_at timestamptz,
  add column if not exists inventory_committed_at timestamptz,
  add column if not exists payment_method text not null default 'cash',
  add column if not exists shipping_method text not null default 'pickup',
  add column if not exists pickup_location text not null default
    'L1.40, The Exchange TRX, Persiaran TRX, Tun Razak Exchange, Kuala Lumpur, Malaysia';

alter table public.trx_orders
  add constraint trx_orders_payment_method_check
    check (payment_method in ('cash','bank_transfer','duitnow_qr')),
  add constraint trx_orders_shipping_method_check
    check (shipping_method = 'pickup');

create table if not exists public.trx_inventory (
  variant_id text primary key references public.trx_products(id) on delete cascade,
  stock_on_hand integer not null check (stock_on_hand >= 0),
  reserved_quantity integer not null default 0 check (reserved_quantity >= 0),
  updated_at timestamptz not null default now(),
  constraint trx_inventory_reserved_lte_on_hand check (reserved_quantity <= stock_on_hand)
);
alter table public.trx_inventory enable row level security;
revoke all on table public.trx_inventory from public, anon, authenticated;
grant all on table public.trx_inventory to service_role;

create table if not exists public.trx_order_requests (
  idempotency_key text primary key,
  guest_session_id text not null,
  order_id uuid references public.trx_orders(id) on delete restrict,
  created_at timestamptz not null default now()
);
create index if not exists trx_order_requests_guest_session_idx
  on public.trx_order_requests (guest_session_id, created_at desc);
alter table public.trx_order_requests enable row level security;
revoke all on table public.trx_order_requests from public, anon, authenticated;
grant all on table public.trx_order_requests to service_role;

create table if not exists public.trx_order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.trx_orders(id) on delete cascade,
  event_type text not null,
  old_value jsonb,
  new_value jsonb,
  actor text,
  created_at timestamptz not null default now()
);
alter table public.trx_order_events enable row level security;
revoke all on table public.trx_order_events from public, anon, authenticated;
grant all on table public.trx_order_events to service_role;

create or replace function public.trx_seed_inventory_from_product()
returns trigger language plpgsql security invoker set search_path = ''
as $function$
begin
  if new.quantity_to_sell_on_facebook is not null and new.quantity_to_sell_on_facebook >= 0 then
    insert into public.trx_inventory (variant_id, stock_on_hand)
    values (new.id, new.quantity_to_sell_on_facebook)
    on conflict (variant_id) do nothing;
  end if;
  return new;
end;
$function$;

create or replace function public.trx_prevent_product_delete_with_reservations()
returns trigger language plpgsql security invoker set search_path = ''
as $function$
begin
  if exists (
    select 1 from public.trx_inventory i
    where i.variant_id = old.id and i.reserved_quantity > 0
  ) then
    raise exception using errcode = 'P0001', message = 'PRODUCT_HAS_RESERVED_INVENTORY';
  end if;
  return old;
end;
$function$;

create or replace function public.trx_finalize_order_inventory()
returns trigger language plpgsql security invoker set search_path = ''
as $function$
begin
  new.updated_at := now();
  if old.status in ('cancelled','completed') and new.status <> old.status then
    raise exception using errcode = 'P0001', message = 'FINAL_ORDER_STATUS_IS_TERMINAL';
  end if;
  return new;
end;
$function$;

create or replace function public.trx_log_order_event()
returns trigger language plpgsql security invoker set search_path = ''
as $function$
declare
  v_actor text := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_user);
begin
  if tg_op = 'INSERT' then
    insert into public.trx_order_events (order_id,event_type,new_value,actor)
    values (new.id,'created',jsonb_build_object(
      'status',new.status,'payment_status',new.payment_status,
      'shipping_status',new.shipping_status,'total_myr',new.total_myr
    ),v_actor);
    return new;
  end if;
  if old.status is distinct from new.status then
    insert into public.trx_order_events (order_id,event_type,old_value,new_value,actor)
    values (new.id,'status_changed',jsonb_build_object('status',old.status),
      jsonb_build_object('status',new.status),v_actor);
  end if;
  if old.payment_status is distinct from new.payment_status then
    insert into public.trx_order_events (order_id,event_type,old_value,new_value,actor)
    values (new.id,'payment_status_changed',
      jsonb_build_object('payment_status',old.payment_status),
      jsonb_build_object('payment_status',new.payment_status),v_actor);
  end if;
  if old.shipping_status is distinct from new.shipping_status then
    insert into public.trx_order_events (order_id,event_type,old_value,new_value,actor)
    values (new.id,'shipping_status_changed',
      jsonb_build_object('shipping_status',old.shipping_status),
      jsonb_build_object('shipping_status',new.shipping_status),v_actor);
  end if;
  return new;
end;
$function$;


revoke all on function public.trx_seed_inventory_from_product() from public, anon, authenticated;
grant execute on function public.trx_seed_inventory_from_product() to service_role;
revoke all on function public.trx_prevent_product_delete_with_reservations() from public, anon, authenticated;
grant execute on function public.trx_prevent_product_delete_with_reservations() to service_role;
revoke all on function public.trx_finalize_order_inventory() from public, anon, authenticated;
grant execute on function public.trx_finalize_order_inventory() to service_role;
revoke all on function public.trx_log_order_event() from public, anon, authenticated;
grant execute on function public.trx_log_order_event() to service_role;

drop trigger if exists trx_products_seed_inventory on public.trx_products;
create trigger trx_products_seed_inventory
after insert or update of quantity_to_sell_on_facebook on public.trx_products
for each row execute function public.trx_seed_inventory_from_product();

drop trigger if exists trx_products_prevent_delete_with_reservations on public.trx_products;
create trigger trx_products_prevent_delete_with_reservations
before delete on public.trx_products
for each row execute function public.trx_prevent_product_delete_with_reservations();

drop trigger if exists trx_orders_finalize_inventory on public.trx_orders;
create trigger trx_orders_finalize_inventory
before update of status on public.trx_orders
for each row execute function public.trx_finalize_order_inventory();

drop trigger if exists trx_orders_log_events on public.trx_orders;
create trigger trx_orders_log_events
after insert or update of status, payment_status, shipping_status on public.trx_orders
for each row execute function public.trx_log_order_event();

create index if not exists trx_orders_guest_session_created_at_idx
  on public.trx_orders (guest_session_id, created_at desc);
