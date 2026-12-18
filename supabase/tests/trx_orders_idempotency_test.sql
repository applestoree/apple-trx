-- Run only on an isolated PostgreSQL database after replaying commerce migrations.
begin;
do $test$
declare
  v_first jsonb;
  v_retry jsonb;
  v_conflict boolean := false;
  v_invalid_payment boolean := false;
  v_invalid_shipping boolean := false;
  v_terminal_guard boolean := false;
  v_session text := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  v_key text := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  v_product text := 'trx-commerce-idempotency-test';
begin
  if to_regclass('public.trx_inventory') is not null
     or to_regclass('public.trx_order_requests') is not null
     or to_regclass('public.trx_order_events') is not null then
    raise exception 'Legacy inventory/request/event tables must not exist after migration replay.';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='trx_orders'
      and column_name in ('inventory_released_at','inventory_committed_at')
  ) then
    raise exception 'Legacy inventory columns must not exist after migration replay.';
  end if;

  insert into public.trx_products (
    id,item_group_id,title,brand,product_type,price,image_link,quantity_to_sell_on_facebook
  ) values (
    v_product,'trx-commerce-test-group','Commerce Idempotency Test','Apple','test',
    '100.00','https://example.invalid/commerce-test.png',0
  );

  v_first := public.trx_create_order(
    jsonb_build_object(
      'guest_session_id',v_session,'customer_name','Commerce Test',
      'customer_phone','+60123456789',
      'shipping_address',jsonb_build_object('address','L1.40, The Exchange TRX','city','Kuala Lumpur','country','Malaysia'),
      'payment_method','duitnow_qr','shipping_method','pickup'
    ),
    jsonb_build_array(jsonb_build_object(
      'item_group_id','trx-commerce-test-group','variant_id',v_product,'quantity',100
    )),
    v_key
  );

  if v_first->>'order_number' is null then raise exception 'Order creation did not return an order number.'; end if;
  if v_first->>'payment_method' is distinct from 'duitnow_qr'
     or v_first->>'shipping_method' is distinct from 'pickup' then
    raise exception 'Payment or shipping method was not persisted in the response.';
  end if;
  if (v_first->'items'->0->>'unit_price_myr')::numeric <> 100 then
    raise exception 'Order price was not derived from the server-side product record.';
  end if;
  if (v_first->'items'->0->>'quantity')::integer <> 100 then
    raise exception 'No-stock-validation behavior did not preserve the requested quantity.';
  end if;

  v_retry := public.trx_create_order(
    jsonb_build_object(
      'guest_session_id',v_session,'customer_name','Changed Retry Payload',
      'customer_phone','+60111111111','shipping_address',jsonb_build_object('address','Different payload'),
      'payment_method','cash','shipping_method','pickup'
    ),
    jsonb_build_array(jsonb_build_object(
      'item_group_id','trx-commerce-test-group','variant_id',v_product,'quantity',1
    )),
    v_key
  );
  if v_retry->>'id' is distinct from v_first->>'id'
     or v_retry->>'order_number' is distinct from v_first->>'order_number' then
    raise exception 'Idempotent retry created a second order.';
  end if;

  begin
    perform public.trx_create_order(
      jsonb_build_object(
        'guest_session_id','cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        'customer_name','Conflict Test','customer_phone','+60123456789',
        'shipping_address',jsonb_build_object('address','Test'),
        'payment_method','cash','shipping_method','pickup'
      ),
      jsonb_build_array(jsonb_build_object(
        'item_group_id','trx-commerce-test-group','variant_id',v_product,'quantity',1
      )),
      v_key
    );
  exception when sqlstate 'P0001' then
    if sqlerrm = 'IDEMPOTENCY_KEY_CONFLICT' then v_conflict := true; else raise; end if;
  end;
  if not v_conflict then raise exception 'Cross-session idempotency key reuse was not rejected.'; end if;

  begin
    perform public.trx_create_order(
      jsonb_build_object(
        'guest_session_id',v_session,'customer_name','Invalid Payment',
        'customer_phone','+60123456789','shipping_address',jsonb_build_object('address','Test'),
        'payment_method','crypto','shipping_method','pickup'
      ),
      jsonb_build_array(jsonb_build_object(
        'item_group_id','trx-commerce-test-group','variant_id',v_product,'quantity',1
      )),
      'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
    );
  exception when sqlstate '22023' then
    if sqlerrm = 'INVALID_PAYMENT_METHOD' then v_invalid_payment := true; else raise; end if;
  end;
  if not v_invalid_payment then raise exception 'Invalid payment method was not rejected.'; end if;

  begin
    perform public.trx_create_order(
      jsonb_build_object(
        'guest_session_id',v_session,'customer_name','Invalid Shipping',
        'customer_phone','+60123456789','shipping_address',jsonb_build_object('address','Test'),
        'payment_method','cash','shipping_method','delivery'
      ),
      jsonb_build_array(jsonb_build_object(
        'item_group_id','trx-commerce-test-group','variant_id',v_product,'quantity',1
      )),
      'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
    );
  exception when sqlstate '22023' then
    if sqlerrm = 'INVALID_SHIPPING_METHOD' then v_invalid_shipping := true; else raise; end if;
  end;
  if not v_invalid_shipping then raise exception 'Unsupported shipping method was not rejected.'; end if;

  update public.trx_orders set status='completed' where id=(v_first->>'id')::uuid;
  begin
    update public.trx_orders set status='cancelled' where id=(v_first->>'id')::uuid;
  exception when sqlstate 'P0001' then
    if sqlerrm = 'FINAL_ORDER_STATUS_IS_TERMINAL' then v_terminal_guard := true; else raise; end if;
  end;
  if not v_terminal_guard then raise exception 'Terminal order status transition was not blocked.'; end if;

  if exists (
    select 1 from pg_trigger
    where tgrelid='public.trx_orders'::regclass and not tgisinternal
      and tgname='trx_orders_log_events'
  ) then raise exception 'Legacy order event trigger remains installed.'; end if;
end
$test$;
rollback;

-- Rate-limit tests run inside the existing rollback-only transaction.
do $rate_test$
declare
  v_result jsonb;
  i integer;
begin
  for i in 1..5 loop
    v_result := public.trx_consume_order_rate_limit(
      'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
    );
    if (v_result->>'allowed')::boolean is not true then
      raise exception 'Session limit blocked before the fifth request.';
    end if;
  end loop;
  v_result := public.trx_consume_order_rate_limit(
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
  );
  if (v_result->>'allowed')::boolean is not false then
    raise exception 'Session rate limit did not block the sixth request.';
  end if;

  for i in 1..14 loop
    v_result := public.trx_consume_order_rate_limit(
      'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      lpad(to_hex(i),64,'0')
    );
    if (v_result->>'allowed')::boolean is not true then
      raise exception 'IP limit blocked before the twentieth request.';
    end if;
  end loop;
  v_result := public.trx_consume_order_rate_limit(
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    repeat('c',64)
  );
  if (v_result->>'allowed')::boolean is not false then
    raise exception 'IP rate limit did not block the twenty-first request.';
  end if;
end
$rate_test$;
