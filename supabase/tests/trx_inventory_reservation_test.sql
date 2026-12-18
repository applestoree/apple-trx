-- Run only against an isolated test database after applying the migration.
-- The outer transaction is rolled back so the fixture never persists.

begin;

do $test$
declare
  v_order jsonb;
  v_retry jsonb;
  v_stock integer;
  v_order_id uuid;
  v_key text := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  v_session text := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  v_product_id text := 'trx-inventory-reservation-test';
begin
  insert into public.trx_products (
    id, item_group_id, title, brand, product_type, price, sale_price,
    image_link, quantity_to_sell_on_facebook
  ) values (
    v_product_id, 'trx-inventory-group-test', 'Inventory Reservation Test',
    'Apple', 'test', '100.00', null, 'https://example.invalid/test.png', 3
  );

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

  select quantity_to_sell_on_facebook into v_stock
  from public.trx_products where id = v_product_id;

  if v_stock <> 1 then
    raise exception 'Expected stock 1 after one reservation, received %.', v_stock;
  end if;

  v_order_id := (v_order->>'id')::uuid;
  update public.trx_orders set status = 'cancelled' where id = v_order_id;

  select quantity_to_sell_on_facebook into v_stock
  from public.trx_products where id = v_product_id;

  if v_stock <> 3 then
    raise exception 'Expected stock 3 after cancellation release, received %.', v_stock;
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
      if sqlerrm not like 'INSUFFICIENT_STOCK:%' then
        raise;
      end if;
  end;

  select quantity_to_sell_on_facebook into v_stock
  from public.trx_products where id = v_product_id;

  if v_stock <> 3 then
    raise exception 'Failed reservation changed stock; expected 3, received %.', v_stock;
  end if;
end;
$test$;

rollback;
