create extension if not exists pgcrypto;

create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create table public.trx_products (
  id text primary key,
  item_group_id text not null,
  title text not null,
  description text,
  rich_text_description text,
  brand text not null default 'Apple',
  product_type text not null,
  color text,
  size text,
  price text not null,
  sale_price text,
  image_link text not null,
  quantity_to_sell_on_facebook integer,
  updated_at timestamptz not null default now()
);

create table public.trx_orders (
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
  updated_at timestamptz not null default now()
);

alter table public.trx_products enable row level security;
alter table public.trx_orders enable row level security;
