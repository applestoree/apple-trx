-- Consolidate checkout idempotency into trx_orders.
-- Existing trx_orders is empty in the target project; every new order must carry its request key.

alter table public.trx_orders
  add column if not exists idempotency_key text;

alter table public.trx_orders
  alter column idempotency_key set not null;

create unique index if not exists trx_orders_idempotency_key_uidx
  on public.trx_orders (idempotency_key);

create index if not exists trx_orders_guest_session_created_at_idx
  on public.trx_orders (guest_session_id, created_at desc);

create or replace function public.trx_create_order(
  p_order jsonb,
  p_items jsonb,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_guest_session_id text;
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

  -- Serialize requests sharing a key, then return the already-created order.
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key, 0));

  select o.guest_session_id
    into v_existing_session_id
  from public.trx_orders as o
  where o.idempotency_key = p_idempotency_key
  for update;

  if found then
    if v_existing_session_id is distinct from v_guest_session_id then
      raise exception using errcode = 'P0001', message = 'IDEMPOTENCY_KEY_CONFLICT';
    end if;

    select * into v_order
    from public.trx_orders as o
    where o.idempotency_key = p_idempotency_key;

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
    idempotency_key, order_number, guest_session_id, customer_name, customer_email,
    customer_phone, shipping_address, items, subtotal_myr, discount_myr,
    shipping_fee_myr, total_myr, currency, status, payment_status, shipping_status,
    payment_method, shipping_method, pickup_location
  )
  values (
    p_idempotency_key,
    'TRX-' || to_char(now() at time zone 'Asia/Kuala_Lumpur', 'YYYYMMDD') || '-' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
    v_guest_session_id, trim(p_order->>'customer_name'),
    nullif(trim(p_order->>'customer_email'), ''), trim(p_order->>'customer_phone'),
    p_order->'shipping_address', v_normalized_items, v_subtotal, 0, 0, v_subtotal,
    'MYR', 'pending', 'pending', 'pending', v_payment_method, v_shipping_method,
    'L1.40, The Exchange TRX, Persiaran TRX, Tun Razak Exchange, Kuala Lumpur, Malaysia'
  )
  returning * into v_order;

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

drop table if exists public.trx_order_requests;

notify pgrst, 'reload schema';
