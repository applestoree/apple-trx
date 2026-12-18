-- Inventory source of truth, atomic guest order creation, idempotency, and stock finalization.
-- Apply only after reviewing against the target project's live schema.

alter table public.trx_orders
  add column if not exists inventory_released_at timestamptz,
  add column if not exists inventory_committed_at timestamptz;

create table if not exists public.trx_inventory (
  variant_id text primary key references public.trx_products(id) on delete cascade,
  stock_on_hand integer not null check (stock_on_hand >= 0),
  reserved_quantity integer not null default 0 check (reserved_quantity >= 0),
  updated_at timestamptz not null default now(),
  constraint trx_inventory_reserved_lte_on_hand check (reserved_quantity <= stock_on_hand)
);

-- Seed only explicitly populated legacy stock. Null stock is unknown, never assumed to be available.
insert into public.trx_inventory (variant_id, stock_on_hand)
select p.id, p.quantity_to_sell_on_facebook
from public.trx_products as p
where p.quantity_to_sell_on_facebook is not null
  and p.quantity_to_sell_on_facebook >= 0
on conflict (variant_id) do nothing;

create table if not exists public.trx_order_requests (
  idempotency_key text primary key,
  guest_session_id text not null,
  order_id uuid references public.trx_orders(id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists trx_order_requests_guest_session_idx
  on public.trx_order_requests (guest_session_id, created_at desc);

create index if not exists trx_orders_guest_session_created_at_idx
  on public.trx_orders (guest_session_id, created_at desc);

alter table public.trx_inventory enable row level security;
alter table public.trx_order_requests enable row level security;
revoke all on table public.trx_inventory from public, anon, authenticated;
revoke all on table public.trx_order_requests from public, anon, authenticated;
grant all on table public.trx_inventory to service_role;
grant all on table public.trx_order_requests to service_role;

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
  v_title text;
begin
  if p_order is null or jsonb_typeof(p_order) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'INVALID_ORDER_REQUEST';
  end if;
  if p_items is null or jsonb_typeof(p_items) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'INVALID_ORDER_REQUEST';
  end if;
  if jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 100 then
    raise exception using errcode = '22023', message = 'INVALID_ORDER_REQUEST';
  end if;
  if p_idempotency_key is null
     or p_idempotency_key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}

  v_guest_session_id := p_order->>'guest_session_id';
  if v_guest_session_id is null or length(v_guest_session_id) > 128
     or nullif(trim(p_order->>'customer_name'), '') is null
     or nullif(trim(p_order->>'customer_phone'), '') is null
     or jsonb_typeof(p_order->'shipping_address') is distinct from 'object' then
    raise exception using errcode = '22023', message = 'INVALID_ORDER_DETAILS';
  end if;

  -- A unique request row serializes concurrent retries using the same idempotency key.
  insert into public.trx_order_requests (idempotency_key, guest_session_id)
  values (p_idempotency_key, v_guest_session_id)
  on conflict (idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;

  if v_inserted = 0 then
    select r.guest_session_id, r.order_id
      into v_existing_session_id, v_existing_order_id
    from public.trx_order_requests as r
    where r.idempotency_key = p_idempotency_key
    for update;

    if v_existing_session_id is distinct from v_guest_session_id then
      raise exception using errcode = 'P0001', message = 'IDEMPOTENCY_KEY_CONFLICT';
    end if;
    if v_existing_order_id is null then
      raise exception using errcode = 'P0001', message = 'IDEMPOTENT_ORDER_NOT_READY';
    end if;

    select * into v_order
    from public.trx_orders as o
    where o.id = v_existing_order_id;

    return jsonb_build_object(
      'id', v_order.id, 'order_number', v_order.order_number,
      'guest_session_id', v_order.guest_session_id, 'items', v_order.items,
      'subtotal_myr', v_order.subtotal_myr, 'discount_myr', v_order.discount_myr,
      'shipping_fee_myr', v_order.shipping_fee_myr, 'total_myr', v_order.total_myr,
      'currency', v_order.currency, 'status', v_order.status,
      'payment_status', v_order.payment_status, 'shipping_status', v_order.shipping_status,
      'created_at', v_order.created_at
    );
  end if;

  -- Aggregate duplicate variants and lock inventory rows in stable ID order.
  for v_item in
    select item.item_group_id, item.variant_id, sum(item.quantity)::integer as quantity
    from jsonb_to_recordset(p_items) as item(
      item_group_id text, variant_id text, quantity integer
    )
    group by item.item_group_id, item.variant_id
    order by item.variant_id
  loop
    if v_item.item_group_id is null or v_item.variant_id is null
       or v_item.quantity is null or v_item.quantity < 1 or v_item.quantity > 9900 then
      raise exception using errcode = '22023', message = 'INVALID_ORDER_ITEMS';
    end if;

    -- Conditional UPDATE obtains a row lock and rechecks available stock after lock waits.
    update public.trx_inventory as i
       set reserved_quantity = i.reserved_quantity + v_item.quantity,
           updated_at = now()
      from public.trx_products as p
     where i.variant_id = p.id
       and p.id = v_item.variant_id
       and p.item_group_id = v_item.item_group_id
       and i.stock_on_hand - i.reserved_quantity >= v_item.quantity
     returning p.id, p.item_group_id, p.title, p.brand, p.product_type,
               p.color, p.size, p.image_link, p.price, p.sale_price
          into v_product;

    if not found then
      select p.title into v_title
      from public.trx_products as p
      where p.id = v_item.variant_id
        and p.item_group_id = v_item.item_group_id;

      if not found then
        raise exception using errcode = 'P0001', message = 'PRODUCT_NOT_FOUND';
      end if;

      perform 1 from public.trx_inventory as i where i.variant_id = v_item.variant_id;
      if not found then
        raise exception using errcode = 'P0001', message = 'INVENTORY_NOT_CONFIGURED:' || coalesce(v_title, 'product');
      end if;

      raise exception using errcode = 'P0001', message = 'INSUFFICIENT_STOCK:' || coalesce(v_title, 'product');
    end if;

    begin
      v_unit_price := round(
        coalesce(nullif(trim(v_product.sale_price), '')::numeric,
                 nullif(trim(v_product.price), '')::numeric),
        2
      );
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception using errcode = 'P0001', message = 'INVALID_PRODUCT_PRICE';
    end;

    if v_unit_price is null or v_unit_price < 0 then
      raise exception using errcode = 'P0001', message = 'INVALID_PRODUCT_PRICE';
    end if;

    v_line_total := round(v_unit_price * v_item.quantity, 2);
    v_subtotal := v_subtotal + v_line_total;
    v_normalized_items := v_normalized_items || jsonb_build_array(jsonb_build_object(
      'item_group_id', v_product.item_group_id,
      'variant_id', v_product.id,
      'title', v_product.title,
      'brand', v_product.brand,
      'product_type', v_product.product_type,
      'color', v_product.color,
      'size', v_product.size,
      'image_link', v_product.image_link,
      'quantity', v_item.quantity,
      'unit_price_myr', v_unit_price,
      'line_total_myr', v_line_total
    ));
  end loop;

  insert into public.trx_orders (
    order_number, guest_session_id, customer_name, customer_email, customer_phone,
    shipping_address, items, subtotal_myr, discount_myr, shipping_fee_myr,
    total_myr, currency, status, payment_status, shipping_status
  )
  values (
    'TRX-' || to_char(now() at time zone 'Asia/Kuala_Lumpur', 'YYYYMMDD') || '-' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
    v_guest_session_id,
    trim(p_order->>'customer_name'),
    nullif(trim(p_order->>'customer_email'), ''),
    trim(p_order->>'customer_phone'),
    p_order->'shipping_address',
    v_normalized_items,
    v_subtotal,
    0,
    0,
    v_subtotal,
    'MYR',
    'pending',
    'pending',
    'pending'
  )
  returning * into v_order;

  update public.trx_order_requests
     set order_id = v_order.id
   where idempotency_key = p_idempotency_key;

  return jsonb_build_object(
    'id', v_order.id, 'order_number', v_order.order_number,
    'guest_session_id', v_order.guest_session_id, 'items', v_order.items,
    'subtotal_myr', v_order.subtotal_myr, 'discount_myr', v_order.discount_myr,
    'shipping_fee_myr', v_order.shipping_fee_myr, 'total_myr', v_order.total_myr,
    'currency', v_order.currency, 'status', v_order.status,
    'payment_status', v_order.payment_status, 'shipping_status', v_order.shipping_status,
    'created_at', v_order.created_at
  );
end;
$function$;

revoke all on function public.trx_create_order(jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.trx_create_order(jsonb, jsonb, text) to service_role;

create or replace function public.trx_finalize_order_inventory()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_item record;
begin
  if old.status in ('cancelled', 'completed') and new.status <> old.status then
    raise exception using errcode = 'P0001', message = 'FINAL_ORDER_STATUS_IS_TERMINAL';
  end if;

  if new.status = 'cancelled'
     and old.status is distinct from new.status
     and new.inventory_released_at is null then
    for v_item in
      select item.variant_id, sum(item.quantity)::integer as quantity
      from jsonb_to_recordset(new.items) as item(variant_id text, quantity integer)
      group by item.variant_id
      order by item.variant_id
    loop
      update public.trx_inventory as i
         set reserved_quantity = i.reserved_quantity - v_item.quantity,
             updated_at = now()
       where i.variant_id = v_item.variant_id
         and i.reserved_quantity >= v_item.quantity;
      if not found then
        raise exception using errcode = 'P0001', message = 'INVENTORY_RELEASE_FAILED';
      end if;
    end loop;
    new.inventory_released_at := now();
  end if;

  if new.status = 'completed'
     and old.status is distinct from new.status
     and new.inventory_committed_at is null then
    for v_item in
      select item.variant_id, sum(item.quantity)::integer as quantity
      from jsonb_to_recordset(new.items) as item(variant_id text, quantity integer)
      group by item.variant_id
      order by item.variant_id
    loop
      update public.trx_inventory as i
         set stock_on_hand = i.stock_on_hand - v_item.quantity,
             reserved_quantity = i.reserved_quantity - v_item.quantity,
             updated_at = now()
       where i.variant_id = v_item.variant_id
         and i.reserved_quantity >= v_item.quantity
         and i.stock_on_hand >= v_item.quantity;
      if not found then
        raise exception using errcode = 'P0001', message = 'INVENTORY_COMMIT_FAILED';
      end if;
    end loop;
    new.inventory_committed_at := now();
  end if;

  return new;
end;
$function$;

revoke all on function public.trx_finalize_order_inventory() from public, anon, authenticated;
drop trigger if exists trx_orders_finalize_inventory on public.trx_orders;
create trigger trx_orders_finalize_inventory
before update of status on public.trx_orders
for each row
execute function public.trx_finalize_order_inventory();
 then
    raise exception using errcode = '22023', message = 'INVALID_ORDER_REQUEST';
  end if;

  v_guest_session_id := p_order->>'guest_session_id';
  if v_guest_session_id is null or length(v_guest_session_id) > 128
     or nullif(trim(p_order->>'customer_name'), '') is null
     or nullif(trim(p_order->>'customer_phone'), '') is null
     or jsonb_typeof(p_order->'shipping_address') is distinct from 'object' then
    raise exception using errcode = '22023', message = 'INVALID_ORDER_DETAILS';
  end if;

  -- A unique request row serializes concurrent retries using the same idempotency key.
  insert into public.trx_order_requests (idempotency_key, guest_session_id)
  values (p_idempotency_key, v_guest_session_id)
  on conflict (idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;

  if v_inserted = 0 then
    select r.guest_session_id, r.order_id
      into v_existing_session_id, v_existing_order_id
    from public.trx_order_requests as r
    where r.idempotency_key = p_idempotency_key
    for update;

    if v_existing_session_id is distinct from v_guest_session_id then
      raise exception using errcode = 'P0001', message = 'IDEMPOTENCY_KEY_CONFLICT';
    end if;
    if v_existing_order_id is null then
      raise exception using errcode = 'P0001', message = 'IDEMPOTENT_ORDER_NOT_READY';
    end if;

    select * into v_order
    from public.trx_orders as o
    where o.id = v_existing_order_id;

    return jsonb_build_object(
      'id', v_order.id, 'order_number', v_order.order_number,
      'guest_session_id', v_order.guest_session_id, 'items', v_order.items,
      'subtotal_myr', v_order.subtotal_myr, 'discount_myr', v_order.discount_myr,
      'shipping_fee_myr', v_order.shipping_fee_myr, 'total_myr', v_order.total_myr,
      'currency', v_order.currency, 'status', v_order.status,
      'payment_status', v_order.payment_status, 'shipping_status', v_order.shipping_status,
      'created_at', v_order.created_at
    );
  end if;

  -- Aggregate duplicate variants and lock inventory rows in stable ID order.
  for v_item in
    select item.item_group_id, item.variant_id, sum(item.quantity)::integer as quantity
    from jsonb_to_recordset(p_items) as item(
      item_group_id text, variant_id text, quantity integer
    )
    group by item.item_group_id, item.variant_id
    order by item.variant_id
  loop
    if v_item.item_group_id is null or v_item.variant_id is null
       or v_item.quantity is null or v_item.quantity < 1 or v_item.quantity > 9900 then
      raise exception using errcode = '22023', message = 'INVALID_ORDER_ITEMS';
    end if;

    -- Conditional UPDATE obtains a row lock and rechecks available stock after lock waits.
    update public.trx_inventory as i
       set reserved_quantity = i.reserved_quantity + v_item.quantity,
           updated_at = now()
      from public.trx_products as p
     where i.variant_id = p.id
       and p.id = v_item.variant_id
       and p.item_group_id = v_item.item_group_id
       and i.stock_on_hand - i.reserved_quantity >= v_item.quantity
     returning p.id, p.item_group_id, p.title, p.brand, p.product_type,
               p.color, p.size, p.image_link, p.price, p.sale_price
          into v_product;

    if not found then
      select p.title into v_title
      from public.trx_products as p
      where p.id = v_item.variant_id
        and p.item_group_id = v_item.item_group_id;

      if not found then
        raise exception using errcode = 'P0001', message = 'PRODUCT_NOT_FOUND';
      end if;

      perform 1 from public.trx_inventory as i where i.variant_id = v_item.variant_id;
      if not found then
        raise exception using errcode = 'P0001', message = 'INVENTORY_NOT_CONFIGURED:' || coalesce(v_title, 'product');
      end if;

      raise exception using errcode = 'P0001', message = 'INSUFFICIENT_STOCK:' || coalesce(v_title, 'product');
    end if;

    begin
      v_unit_price := round(
        coalesce(nullif(trim(v_product.sale_price), '')::numeric,
                 nullif(trim(v_product.price), '')::numeric),
        2
      );
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception using errcode = 'P0001', message = 'INVALID_PRODUCT_PRICE';
    end;

    if v_unit_price is null or v_unit_price < 0 then
      raise exception using errcode = 'P0001', message = 'INVALID_PRODUCT_PRICE';
    end if;

    v_line_total := round(v_unit_price * v_item.quantity, 2);
    v_subtotal := v_subtotal + v_line_total;
    v_normalized_items := v_normalized_items || jsonb_build_array(jsonb_build_object(
      'item_group_id', v_product.item_group_id,
      'variant_id', v_product.id,
      'title', v_product.title,
      'brand', v_product.brand,
      'product_type', v_product.product_type,
      'color', v_product.color,
      'size', v_product.size,
      'image_link', v_product.image_link,
      'quantity', v_item.quantity,
      'unit_price_myr', v_unit_price,
      'line_total_myr', v_line_total
    ));
  end loop;

  insert into public.trx_orders (
    order_number, guest_session_id, customer_name, customer_email, customer_phone,
    shipping_address, items, subtotal_myr, discount_myr, shipping_fee_myr,
    total_myr, currency, status, payment_status, shipping_status
  )
  values (
    'TRX-' || to_char(now() at time zone 'Asia/Kuala_Lumpur', 'YYYYMMDD') || '-' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
    v_guest_session_id,
    trim(p_order->>'customer_name'),
    nullif(trim(p_order->>'customer_email'), ''),
    trim(p_order->>'customer_phone'),
    p_order->'shipping_address',
    v_normalized_items,
    v_subtotal,
    0,
    0,
    v_subtotal,
    'MYR',
    'pending',
    'pending',
    'pending'
  )
  returning * into v_order;

  update public.trx_order_requests
     set order_id = v_order.id
   where idempotency_key = p_idempotency_key;

  return jsonb_build_object(
    'id', v_order.id, 'order_number', v_order.order_number,
    'guest_session_id', v_order.guest_session_id, 'items', v_order.items,
    'subtotal_myr', v_order.subtotal_myr, 'discount_myr', v_order.discount_myr,
    'shipping_fee_myr', v_order.shipping_fee_myr, 'total_myr', v_order.total_myr,
    'currency', v_order.currency, 'status', v_order.status,
    'payment_status', v_order.payment_status, 'shipping_status', v_order.shipping_status,
    'created_at', v_order.created_at
  );
end;
$function$;

revoke all on function public.trx_create_order(jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.trx_create_order(jsonb, jsonb, text) to service_role;

create or replace function public.trx_finalize_order_inventory()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_item record;
begin
  if old.status in ('cancelled', 'completed') and new.status <> old.status then
    raise exception using errcode = 'P0001', message = 'FINAL_ORDER_STATUS_IS_TERMINAL';
  end if;

  if new.status = 'cancelled'
     and old.status is distinct from new.status
     and new.inventory_released_at is null then
    for v_item in
      select item.variant_id, sum(item.quantity)::integer as quantity
      from jsonb_to_recordset(new.items) as item(variant_id text, quantity integer)
      group by item.variant_id
      order by item.variant_id
    loop
      update public.trx_inventory as i
         set reserved_quantity = i.reserved_quantity - v_item.quantity,
             updated_at = now()
       where i.variant_id = v_item.variant_id
         and i.reserved_quantity >= v_item.quantity;
      if not found then
        raise exception using errcode = 'P0001', message = 'INVENTORY_RELEASE_FAILED';
      end if;
    end loop;
    new.inventory_released_at := now();
  end if;

  if new.status = 'completed'
     and old.status is distinct from new.status
     and new.inventory_committed_at is null then
    for v_item in
      select item.variant_id, sum(item.quantity)::integer as quantity
      from jsonb_to_recordset(new.items) as item(variant_id text, quantity integer)
      group by item.variant_id
      order by item.variant_id
    loop
      update public.trx_inventory as i
         set stock_on_hand = i.stock_on_hand - v_item.quantity,
             reserved_quantity = i.reserved_quantity - v_item.quantity,
             updated_at = now()
       where i.variant_id = v_item.variant_id
         and i.reserved_quantity >= v_item.quantity
         and i.stock_on_hand >= v_item.quantity;
      if not found then
        raise exception using errcode = 'P0001', message = 'INVENTORY_COMMIT_FAILED';
      end if;
    end loop;
    new.inventory_committed_at := now();
  end if;

  return new;
end;
$function$;

revoke all on function public.trx_finalize_order_inventory() from public, anon, authenticated;
drop trigger if exists trx_orders_finalize_inventory on public.trx_orders;
create trigger trx_orders_finalize_inventory
before update of status on public.trx_orders
for each row
execute function public.trx_finalize_order_inventory();
