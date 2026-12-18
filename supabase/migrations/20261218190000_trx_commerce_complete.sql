-- TRX commerce completion migration.
-- Incremental and data-preserving: existing products, orders, WhatsApp data, and legacy inventory remain intact.
-- Checkout does not reserve, validate, or decrement inventory.

begin;

alter table public.trx_orders
  add column if not exists payment_method text not null default 'cash',
  add column if not exists shipping_method text not null default 'pickup',
  add column if not exists pickup_location text not null default 'L1.40, The Exchange TRX, Persiaran TRX, Tun Razak Exchange, Kuala Lumpur, Malaysia';

alter table public.trx_orders
  drop constraint if exists trx_orders_status_check,
  drop constraint if exists trx_orders_payment_method_check,
  drop constraint if exists trx_orders_shipping_method_check;

alter table public.trx_orders
  add constraint trx_orders_status_check
    check (status = any (array['pending','confirmed','processing','shipped','delivered','completed','cancelled'])),
  add constraint trx_orders_payment_method_check
    check (payment_method = any (array['cash','bank_transfer','duitnow_qr'])),
  add constraint trx_orders_shipping_method_check
    check (shipping_method = 'pickup');

create index if not exists trx_orders_status_created_at_idx
  on public.trx_orders (status, created_at desc);
create index if not exists trx_orders_payment_status_created_at_idx
  on public.trx_orders (payment_status, created_at desc);

create table if not exists public.trx_order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.trx_orders(id) on delete cascade,
  event_type text not null,
  old_value jsonb not null default '{}'::jsonb,
  new_value jsonb not null default '{}'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  actor text not null default 'system',
  created_at timestamptz not null default now(),
  constraint trx_order_events_event_type_check
    check (event_type in ('created','status_changed','payment_status_changed','shipping_status_changed','order_updated')),
  constraint trx_order_events_old_value_object check (jsonb_typeof(old_value) = 'object'),
  constraint trx_order_events_new_value_object check (jsonb_typeof(new_value) = 'object'),
  constraint trx_order_events_metadata_object check (jsonb_typeof(metadata) = 'object')
);

create index if not exists trx_order_events_order_created_idx
  on public.trx_order_events (order_id, created_at desc);

alter table public.trx_order_events enable row level security;
revoke all on table public.trx_order_events from public, anon, authenticated;
grant all on table public.trx_order_events to service_role;

-- Remove legacy inventory side effects from product changes and order status changes.
-- Legacy trx_inventory rows are intentionally retained for audit/rollback.
drop trigger if exists trx_products_seed_inventory on public.trx_products;
drop trigger if exists trx_products_prevent_delete_with_reservations on public.trx_products;

create or replace function public.trx_finalize_order_inventory()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  new.updated_at := now();
  if old.status in ('cancelled', 'completed') and new.status <> old.status then
    raise exception using errcode = 'P0001', message = 'FINAL_ORDER_STATUS_IS_TERMINAL';
  end if;
  -- Inventory is intentionally not reserved, released, or committed.
  return new;
end;
$function$;

revoke all on function public.trx_finalize_order_inventory() from public, anon, authenticated;
grant execute on function public.trx_finalize_order_inventory() to service_role;

create or replace function public.trx_log_order_event()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_actor text := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_user);
begin
  if tg_op = 'INSERT' then
    insert into public.trx_order_events (order_id, event_type, new_value, actor)
    values (new.id, 'created',
      jsonb_build_object('status', new.status, 'payment_status', new.payment_status,
        'shipping_status', new.shipping_status, 'total_myr', new.total_myr), v_actor);
    return new;
  end if;
  if old.status is distinct from new.status then
    insert into public.trx_order_events (order_id, event_type, old_value, new_value, actor)
    values (new.id, 'status_changed', jsonb_build_object('status', old.status),
      jsonb_build_object('status', new.status), v_actor);
  end if;
  if old.payment_status is distinct from new.payment_status then
    insert into public.trx_order_events (order_id, event_type, old_value, new_value, actor)
    values (new.id, 'payment_status_changed',
      jsonb_build_object('payment_status', old.payment_status),
      jsonb_build_object('payment_status', new.payment_status), v_actor);
  end if;
  if old.shipping_status is distinct from new.shipping_status then
    insert into public.trx_order_events (order_id, event_type, old_value, new_value, actor)
    values (new.id, 'shipping_status_changed',
      jsonb_build_object('shipping_status', old.shipping_status),
      jsonb_build_object('shipping_status', new.shipping_status), v_actor);
  end if;
  return new;
end;
$function$;

revoke all on function public.trx_log_order_event() from public, anon, authenticated;
grant execute on function public.trx_log_order_event() to service_role;

drop trigger if exists trx_orders_log_events on public.trx_orders;
create trigger trx_orders_log_events
after insert or update of status, payment_status, shipping_status
on public.trx_orders
for each row execute function public.trx_log_order_event();

create or replace function public.trx_create_order(
  p_order jsonb, p_items jsonb, p_idempotency_key text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_guest_session_id text;
  v_inserted integer;
  v_existing_order_id uuid;
  v_existing_session_id text;
  v_item record;
  v_product record;
  v_unit_price numeric(12,2);
  v_line_total numeric(12,2);
  v_subtotal numeric(12,2) := 0;
  v_normalized_items jsonb := '[]'::jsonb;
  v_order public.trx_orders%rowtype;
  v_payment_method text;
  v_shipping_method text;
begin
  if jsonb_typeof(p_order) is distinct from 'object'
     or jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) < 1
     or jsonb_array_length(p_items) > 100
     or p_idempotency_key is null
     or p_idempotency_key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    raise exception using errcode = '22023', message = 'INVALID_ORDER_REQUEST';
  end if;

  v_guest_session_id := p_order->>'guest_session_id';
  if v_guest_session_id is null or length(trim(v_guest_session_id)) < 16
     or length(trim(v_guest_session_id)) > 128
     or nullif(trim(p_order->>'customer_name'), '') is null
     or nullif(trim(p_order->>'customer_phone'), '') is null
     or jsonb_typeof(p_order->'shipping_address') is distinct from 'object' then
    raise exception using errcode = '22023', message = 'INVALID_ORDER_DETAILS';
  end if;

  v_payment_method := coalesce(nullif(trim(p_order->>'payment_method'), ''), 'cash');
  v_shipping_method := coalesce(nullif(trim(p_order->>'shipping_method'), ''), 'pickup');
  if v_payment_method not in ('cash','bank_transfer','duitnow_qr') then
    raise exception using errcode = '22023', message = 'INVALID_PAYMENT_METHOD';
  end if;
  if v_shipping_method <> 'pickup' then
    raise exception using errcode = '22023', message = 'INVALID_SHIPPING_METHOD';
  end if;

  insert into public.trx_order_requests (idempotency_key, guest_session_id)
  values (p_idempotency_key, v_guest_session_id)
  on conflict (idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;

  if v_inserted = 0 then
    select r.guest_session_id, r.order_id into v_existing_session_id, v_existing_order_id
    from public.trx_order_requests as r
    where r.idempotency_key = p_idempotency_key for update;
    if v_existing_session_id is distinct from v_guest_session_id then
      raise exception using errcode = 'P0001', message = 'IDEMPOTENCY_KEY_CONFLICT';
    end if;
    if v_existing_order_id is null then
      raise exception using errcode = 'P0001', message = 'IDEMPOTENT_ORDER_NOT_READY';
    end if;
    select * into v_order from public.trx_orders as o where o.id = v_existing_order_id;
    return jsonb_build_object(
      'id', v_order.id, 'order_number', v_order.order_number,
      'guest_session_id', v_order.guest_session_id, 'items', v_order.items,
      'subtotal_myr', v_order.subtotal_myr, 'discount_myr', v_order.discount_myr,
      'shipping_fee_myr', v_order.shipping_fee_myr, 'total_myr', v_order.total_myr,
      'currency', v_order.currency, 'status', v_order.status,
      'payment_status', v_order.payment_status, 'shipping_status', v_order.shipping_status,
      'payment_method', v_order.payment_method, 'shipping_method', v_order.shipping_method,
      'pickup_location', v_order.pickup_location, 'created_at', v_order.created_at
    );
  end if;

  for v_item in
    select item.item_group_id, item.variant_id, sum(item.quantity)::integer as quantity
    from jsonb_to_recordset(p_items) as item(item_group_id text, variant_id text, quantity integer)
    group by item.item_group_id, item.variant_id
    order by item.variant_id
  loop
    if v_item.item_group_id is null or v_item.variant_id is null
       or v_item.quantity is null or v_item.quantity < 1 or v_item.quantity > 9900 then
      raise exception using errcode = '22023', message = 'INVALID_ORDER_ITEMS';
    end if;

    select p.id, p.item_group_id, p.title, p.brand, p.product_type,
           p.color, p.size, p.image_link, p.price, p.sale_price
      into v_product
    from public.trx_products as p
    where p.id = v_item.variant_id and p.item_group_id = v_item.item_group_id;
    if not found then
      raise exception using errcode = 'P0001', message = 'PRODUCT_NOT_FOUND';
    end if;

    begin
      v_unit_price := round(coalesce(nullif(trim(v_product.sale_price), '')::numeric,
                                     nullif(trim(v_product.price), '')::numeric), 2);
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception using errcode = 'P0001', message = 'INVALID_PRODUCT_PRICE';
    end;
    if v_unit_price is null or v_unit_price < 0 then
      raise exception using errcode = 'P0001', message = 'INVALID_PRODUCT_PRICE';
    end if;

    v_line_total := round(v_unit_price * v_item.quantity, 2);
    v_subtotal := v_subtotal + v_line_total;
    v_normalized_items := v_normalized_items || jsonb_build_array(jsonb_build_object(
      'item_group_id', v_product.item_group_id, 'variant_id', v_product.id,
      'title', v_product.title, 'brand', v_product.brand,
      'product_type', v_product.product_type, 'color', v_product.color,
      'size', v_product.size, 'image_link', v_product.image_link,
      'quantity', v_item.quantity, 'unit_price_myr', v_unit_price,
      'line_total_myr', v_line_total
    ));
  end loop;

  insert into public.trx_orders (
    order_number, guest_session_id, customer_name, customer_email, customer_phone,
    shipping_address, items, subtotal_myr, discount_myr, shipping_fee_myr,
    total_myr, currency, status, payment_status, shipping_status,
    payment_method, shipping_method, pickup_location
  )
  values (
    'TRX-' || to_char(now() at time zone 'Asia/Kuala_Lumpur', 'YYYYMMDD') || '-' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
    v_guest_session_id, trim(p_order->>'customer_name'),
    nullif(trim(p_order->>'customer_email'), ''), trim(p_order->>'customer_phone'),
    p_order->'shipping_address', v_normalized_items, v_subtotal, 0, 0, v_subtotal,
    'MYR', 'pending', 'pending', 'pending', v_payment_method, v_shipping_method,
    'L1.40, The Exchange TRX, Persiaran TRX, Tun Razak Exchange, Kuala Lumpur, Malaysia'
  )
  returning * into v_order;

  update public.trx_order_requests set order_id = v_order.id
  where idempotency_key = p_idempotency_key;

  return jsonb_build_object(
    'id', v_order.id, 'order_number', v_order.order_number,
    'guest_session_id', v_order.guest_session_id, 'items', v_order.items,
    'subtotal_myr', v_order.subtotal_myr, 'discount_myr', v_order.discount_myr,
    'shipping_fee_myr', v_order.shipping_fee_myr, 'total_myr', v_order.total_myr,
    'currency', v_order.currency, 'status', v_order.status,
    'payment_status', v_order.payment_status, 'shipping_status', v_order.shipping_status,
    'payment_method', v_order.payment_method, 'shipping_method', v_order.shipping_method,
    'pickup_location', v_order.pickup_location, 'created_at', v_order.created_at
  );
end;
$function$;

revoke all on function public.trx_create_order(jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.trx_create_order(jsonb, jsonb, text) to service_role;
revoke all on function public.rls_auto_enable() from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
