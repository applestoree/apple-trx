-- Historical commerce baseline: create the guest order ledger.
create table if not exists public.trx_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  guest_session_id text not null,
  customer_name text not null,
  customer_email text,
  customer_phone text not null,
  shipping_address jsonb not null default '{}'::jsonb,
  items jsonb not null default '[]'::jsonb,
  subtotal_myr numeric not null default 0,
  discount_myr numeric not null default 0,
  shipping_fee_myr numeric not null default 0,
  total_myr numeric not null default 0,
  currency text not null default 'MYR',
  status text not null default 'pending',
  payment_status text not null default 'pending',
  shipping_status text not null default 'pending',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trx_orders_address_object_check check (jsonb_typeof(shipping_address) = 'object'),
  constraint trx_orders_amounts_check check (
    subtotal_myr >= 0 and discount_myr >= 0 and shipping_fee_myr >= 0 and total_myr >= 0
  ),
  constraint trx_orders_guest_session_check check (
    length(btrim(guest_session_id)) >= 16 and length(btrim(guest_session_id)) <= 128
  ),
  constraint trx_orders_items_array_check check (jsonb_typeof(items) = 'array'),
  constraint trx_orders_payment_status_check check (
    payment_status in ('pending','paid','failed','refunded')
  ),
  constraint trx_orders_shipping_status_check check (
    shipping_status in ('pending','processing','shipped','delivered','cancelled')
  ),
  constraint trx_orders_status_check check (
    status in ('pending','confirmed','processing','shipped','delivered','completed','cancelled')
  )
);

alter table public.trx_orders enable row level security;
revoke all on table public.trx_orders from public, anon, authenticated;
grant all on table public.trx_orders to service_role;

create index if not exists trx_orders_created_at_idx
  on public.trx_orders (created_at desc);
create index if not exists trx_orders_guest_session_id_idx
  on public.trx_orders (guest_session_id);
create index if not exists trx_orders_payment_status_created_at_idx
  on public.trx_orders (payment_status, created_at desc);
create index if not exists trx_orders_status_created_at_idx
  on public.trx_orders (status, created_at desc);
