-- Run only against an isolated test database after applying the migration.
-- The outer transaction is rolled back so all fixtures and orders are removed.

begin;

do $test$
declare
  v_order jsonb;
  v_retry jsonb;
  v_stock integer;
  v_reserved integer;
  v_order_id uuid;
  v_key text := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  v_session text := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  v_product_id text := 'trx-inventory-reservation-test';
  v_second_product_id text := 'trx-inventory-reservation-test-b';
  v_unknown_product_id text := 'trx-inventory-unconfigured-test';
  v_seeded_product_id text := 'trx-inventory-feed-seed-test';
begin
  insert into public.trx_products (
    id, item_group_id, title, brand, product_type, price, sale_price, image_link
  ) values (
    v_product_id, 'trx-inventory-group-test', 'Inventory Reservation Test',
    'Apple', 'test', '100.00', null, 'https://example.invalid/test.png'
  );

  insert into public.trx_inventory (variant_id, stock_on_hand, reserved_quantity)
  values (v_product_id, 3, 0);

  insert into public.trx_products (
    id, item_group_id, title, brand, product_type, price, image_link
  ) values
    (v_second_product_id, 'trx-inventory-group-test', 'Inventory Reservation Test B', 'Apple', 'test', '100.00', 'https://example.invalid/test-b.png'),
    (v_unknown_product_id, 'trx-inventory-group-test', 'Inventory Not Configured Test', 'Apple', 'test', '100.00', 'https://example.invalid/test-c.png');

  insert into public.trx_inventory (variant_id, stock_on_hand, reserved_quantity)
  values (v_second_product_id, 1, 0);

  insert into public.trx_products (
    id, item_group_id, title, brand, product_type, price, image_link, quantity_to_sell_on_facebook
  ) values (
    v_seeded_product_id, 'trx-inventory-group-test', 'Inventory Feed Seed Test',
    'Apple', 'test', '100.00', 'https://example.invalid/test-d.png', 7
  );

  update public.trx_products
     set quantity_to_sell_on_facebook = 99
   where id = v_seeded_product_id;

  select stock_on_hand into v_stock
  from public.trx_inventory where variant_id = v_seeded_product_id;

  if v_stock <> 7 then
    raise exception 'Catalog refresh overwrote ledger stock; expected 7, received %.', v_stock;
  end if;

  v_order := public.trx_create_order(
    jsonb_build_object(
      'guest_session_id', v_session,
      'customer_name', 'Inventory Test',
      'customer_phone', '+60123456789',
      'shipping_address', jsonb_build_object('address', 'Test address', 'city', 'Kuala Lumpur', 'postcode', '50000')
    ),
    jsonb_build_array(jsonb_build_object(
      'item_group_id', 'trx-inventory-group-test',
      'variant_id', v_product_id,
      'quantity', 2
    )),
    v_key
  );

  v_retry := public.trx_create_order(
    jsonb_build_object(
      'guest_session_id', v_session,
      'customer_name', 'Inventory Test',
      'customer_phone', '+60123456789',
      'shipping_address', jsonb_build_object('address', 'Test address', 'city', 'Kuala Lumpur', 'postcode', '50000')
    ),
    jsonb_build_array(jsonb_build_object(
      'item_group_id', 'trx-inventory-group-test',
      'variant_id', v_product_id,
      'quantity', 2
    )),
    v_key
  );

  if v_order->>'order_number' is distinct from v_retry->>'order_number' then
    raise exception 'Idempotent retry returned a different order.';
  end if;

  begin
    delete from public.trx_products where id = v_product_id;
    raise exception 'Expected product deletion to be blocked while stock is reserved.';
  exception
    when sqlstate 'P0001' then
      if sqlerrm <> 'PRODUCT_HAS_RESERVED_INVENTORY' then raise; end if;
  end;

  select stock_on_hand, reserved_quantity into v_stock, v_reserved
  from public.trx_inventory where variant_id = v_product_id;

  if v_stock <> 3 or v_reserved <> 2 then
    raise exception 'Expected on-hand 3 and reserved 2 after one reservation; got % and %.', v_stock, v_reserved;
  end if;

  v_order_id := (v_order->>'id')::uuid;
  update public.trx_orders set status = 'cancelled' where id = v_order_id;

  select stock_on_hand, reserved_quantity into v_stock, v_reserved
  from public.trx_inventory where variant_id = v_product_id;

  if v_stock <> 3 or v_reserved <> 0 then
    raise exception 'Expected cancellation to release reservation; got on-hand % and reserved %.', v_stock, v_reserved;
  end if;

  begin
    perform public.trx_create_order(
      jsonb_build_object(
        'guest_session_id', v_session,
        'customer_name', 'Inventory Test',
        'customer_phone', '+60123456789',
        'shipping_address', jsonb_build_object('address', 'Test address', 'city', 'Kuala Lumpur', 'postcode', '50000')
      ),
      jsonb_build_array(jsonb_build_object(
        'item_group_id', 'trx-inventory-group-test',
        'variant_id', v_product_id,
        'quantity', 4
      )),
      'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
    );
    raise exception 'Expected insufficient stock error.';
  exception
    when sqlstate 'P0001' then
      if sqlerrm not like 'INSUFFICIENT_STOCK:%' then raise; end if;
  end;

  select stock_on_hand, reserved_quantity into v_stock, v_reserved
  from public.trx_inventory where variant_id = v_product_id;

  if v_stock <> 3 or v_reserved <> 0 then
    raise exception 'Failed reservation changed inventory; got on-hand % and reserved %.', v_stock, v_reserved;
  end if;


  -- A later line-item failure must roll back earlier variant reservations.
  begin
    perform public.trx_create_order(
      jsonb_build_object(
        'guest_session_id', v_session,
        'customer_name', 'Inventory Test',
        'customer_phone', '+60123456789',
        'shipping_address', jsonb_build_object('address', 'Test address', 'city', 'Kuala Lumpur', 'postcode', '50000')
      ),
      jsonb_build_array(
        jsonb_build_object('item_group_id', 'trx-inventory-group-test', 'variant_id', v_product_id, 'quantity', 1),
        jsonb_build_object('item_group_id', 'trx-inventory-group-test', 'variant_id', v_second_product_id, 'quantity', 2)
      ),
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
    );
    raise exception 'Expected multi-item insufficient stock error.';
  exception
    when sqlstate 'P0001' then
      if sqlerrm not like 'INSUFFICIENT_STOCK:%' then raise; end if;
  end;

  select reserved_quantity into v_reserved
  from public.trx_inventory where variant_id = v_product_id;
  if v_reserved <> 0 then
    raise exception 'Partial multi-item reservation was not rolled back; reserved %.', v_reserved;
  end if;

  -- Missing inventory is not interpreted as unlimited or zero-initialized stock.
  begin
    perform public.trx_create_order(
      jsonb_build_object(
        'guest_session_id', v_session,
        'customer_name', 'Inventory Test',
        'customer_phone', '+60123456789',
        'shipping_address', jsonb_build_object('address', 'Test address', 'city', 'Kuala Lumpur', 'postcode', '50000')
      ),
      jsonb_build_array(jsonb_build_object(
        'item_group_id', 'trx-inventory-group-test',
        'variant_id', v_unknown_product_id,
        'quantity', 1
      )),
      'ffffffff-ffff-4fff-8fff-ffffffffffff'
    );
    raise exception 'Expected inventory not configured error.';
  exception
    when sqlstate 'P0001' then
      if sqlerrm not like 'INVENTORY_NOT_CONFIGURED:%' then raise; end if;
  end;

  v_order := public.trx_create_order(
    jsonb_build_object(
      'guest_session_id', v_session,
      'customer_name', 'Inventory Test',
      'customer_phone', '+60123456789',
      'shipping_address', jsonb_build_object('address', 'Test address', 'city', 'Kuala Lumpur', 'postcode', '50000')
    ),
    jsonb_build_array(jsonb_build_object(
      'item_group_id', 'trx-inventory-group-test',
      'variant_id', v_product_id,
      'quantity', 1
    )),
    'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
  );

  update public.trx_orders set status = 'completed' where id = (v_order->>'id')::uuid;

  select stock_on_hand, reserved_quantity into v_stock, v_reserved
  from public.trx_inventory where variant_id = v_product_id;

  if v_stock <> 2 or v_reserved <> 0 then
    raise exception 'Expected completion to consume one reserved unit; got on-hand % and reserved %.', v_stock, v_reserved;
  end if;
end;
$test$;

rollback;
