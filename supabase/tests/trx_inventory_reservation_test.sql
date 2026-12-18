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
begin
  insert into public.trx_products (
    id, item_group_id, title, brand, product_type, price, sale_price, image_link
  ) values (
    v_product_id, 'trx-inventory-group-test', 'Inventory Reservation Test',
    'Apple', 'test', '100.00', null, 'https://example.invalid/test.png'
  );

  insert into public.trx_inventory (variant_id, stock_on_hand, reserved_quantity)
  values (v_product_id, 3, 0);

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
