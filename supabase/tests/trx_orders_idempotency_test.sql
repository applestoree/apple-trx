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
  v_invalid_delivered boolean := false;
  v_catalog_page jsonb;
  v_catalog_last_page jsonb;
  v_legacy_name text;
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

  -- More than the Data API's default 1,000-row cap: SQL pagination must remain complete.
  insert into public.trx_products (
    id,item_group_id,title,brand,product_type,price,image_link,quantity_to_sell_on_facebook
  )
  select
    'trx-page-test-' || i::text,
    'trx-page-group-' || i::text,
    'Catalog Pagination Test ' || lpad(i::text,4,'0'),
    'Apple',
    'pagination-test',
    '10.00',
    'https://example.invalid/catalog-test.png',
    0
  from generate_series(1,1001) as i;

  v_catalog_page := public.trx_list_products(
    null,null,null,null,null,null,null,'title_asc',1,100
  );
  v_catalog_last_page := public.trx_list_products(
    null,null,null,null,null,null,null,'title_asc',11,100
  );
  if (v_catalog_page->>'total')::integer <> 1002
     or jsonb_array_length(v_catalog_page->'products') <> 100 then
    raise exception 'Database-side catalog pagination returned an incorrect first page or total.';
  end if;
  if jsonb_array_length(v_catalog_last_page->'products') <> 2 then
    raise exception 'Database-side catalog pagination omitted products beyond row 1,000.';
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

  begin
    update public.trx_orders set status='delivered' where id=(v_first->>'id')::uuid;
  exception when check_violation then
    v_invalid_delivered := true;
  end;
  if not v_invalid_delivered then
    raise exception 'The unsupported delivered order status was accepted.';
  end if;

  update public.trx_orders set status='completed' where id=(v_first->>'id')::uuid;
  begin
    update public.trx_orders set status='cancelled' where id=(v_first->>'id')::uuid;
  exception when sqlstate 'P0001' then
    if sqlerrm = 'FINAL_ORDER_STATUS_IS_TERMINAL' then v_terminal_guard := true; else raise; end if;
  end;
  if not v_terminal_guard then raise exception 'Terminal order status transition was not blocked.'; end if;

  -- Assert every legacy trigger and function created by the historical commerce migration is gone.
  foreach v_legacy_name in array array[
    'trx_products_seed_inventory',
    'trx_products_prevent_delete_with_reservations',
    'trx_orders_finalize_inventory',
    'trx_orders_log_events'
  ] loop
    if exists (
      select 1 from pg_trigger
      where not tgisinternal and tgname = v_legacy_name
    ) then
      raise exception 'Legacy trigger remains installed: %', v_legacy_name;
    end if;
  end loop;

  foreach v_legacy_name in array array[
    'trx_finalize_order_inventory',
    'trx_seed_inventory_from_product',
    'trx_prevent_product_delete_with_reservations',
    'trx_log_order_event'
  ] loop
    if to_regprocedure('public.' || v_legacy_name || '()') is not null then
      raise exception 'Legacy function remains installed: %', v_legacy_name;
    end if;
  end loop;
end
$test$;

-- Catalog table must only be accessed by the server-side Edge Function service role.
do $catalog_privilege_test$
begin
  if not (select relrowsecurity from pg_class where oid='public.trx_products'::regclass) then
    raise exception 'Product catalog must keep RLS enabled.';
  end if;
  if has_table_privilege('anon','public.trx_products','SELECT')
     or has_table_privilege('anon','public.trx_products','INSERT')
     or has_table_privilege('anon','public.trx_products','UPDATE')
     or has_table_privilege('anon','public.trx_products','DELETE')
     or has_table_privilege('anon','public.trx_products','TRUNCATE')
     or has_table_privilege('anon','public.trx_products','REFERENCES')
     or has_table_privilege('anon','public.trx_products','TRIGGER')
     or has_table_privilege('authenticated','public.trx_products','SELECT')
     or has_table_privilege('authenticated','public.trx_products','INSERT')
     or has_table_privilege('authenticated','public.trx_products','UPDATE')
     or has_table_privilege('authenticated','public.trx_products','DELETE')
     or has_table_privilege('authenticated','public.trx_products','TRUNCATE')
     or has_table_privilege('authenticated','public.trx_products','REFERENCES')
     or has_table_privilege('authenticated','public.trx_products','TRIGGER') then
    raise exception 'anon/authenticated must not access the product catalog table directly.';
  end if;
  if not has_table_privilege('service_role','public.trx_products','SELECT')
     or not has_table_privilege('service_role','public.trx_products','INSERT')
     or not has_table_privilege('service_role','public.trx_products','UPDATE')
     or not has_table_privilege('service_role','public.trx_products','DELETE') then
    raise exception 'service_role must retain product catalog access.';
  end if;
  if exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='trx_products'
  ) then
    raise exception 'No direct public product policy is expected for the Edge Function-only access model.';
  end if;
end
$catalog_privilege_test$;

-- Rate-limit storage and RPC must remain private to service_role.
do $rate_privilege_test$
declare
  v_function_oid oid := to_regprocedure('public.trx_consume_order_rate_limit(text,text)');
begin
  if not (select relrowsecurity from pg_class where oid='public.trx_order_rate_limits'::regclass) then
    raise exception 'Rate-limit table must have RLS enabled.';
  end if;
  if has_table_privilege('anon','public.trx_order_rate_limits','SELECT')
     or has_table_privilege('anon','public.trx_order_rate_limits','INSERT')
     or has_table_privilege('anon','public.trx_order_rate_limits','UPDATE')
     or has_table_privilege('anon','public.trx_order_rate_limits','DELETE')
     or has_table_privilege('authenticated','public.trx_order_rate_limits','SELECT')
     or has_table_privilege('authenticated','public.trx_order_rate_limits','INSERT')
     or has_table_privilege('authenticated','public.trx_order_rate_limits','UPDATE')
     or has_table_privilege('authenticated','public.trx_order_rate_limits','DELETE') then
    raise exception 'anon/authenticated must not access rate-limit storage.';
  end if;
  if not has_table_privilege('service_role','public.trx_order_rate_limits','SELECT')
     or not has_table_privilege('service_role','public.trx_order_rate_limits','INSERT')
     or not has_table_privilege('service_role','public.trx_order_rate_limits','UPDATE')
     or not has_table_privilege('service_role','public.trx_order_rate_limits','DELETE') then
    raise exception 'service_role must retain rate-limit storage privileges.';
  end if;
  if has_function_privilege('anon',v_function_oid,'EXECUTE')
     or has_function_privilege('authenticated',v_function_oid,'EXECUTE') then
    raise exception 'anon/authenticated must not execute the rate-limit RPC.';
  end if;
  if not has_function_privilege('service_role',v_function_oid,'EXECUTE') then
    raise exception 'service_role must execute the rate-limit RPC.';
  end if;
  if (select prosecdef from pg_proc where oid=v_function_oid) then
    raise exception 'Rate-limit RPC must remain SECURITY INVOKER.';
  end if;
  if has_function_privilege('anon','public.trx_list_products(text,text,text,text,text,numeric,numeric,text,integer,integer)','EXECUTE')
     or has_function_privilege('authenticated','public.trx_list_products(text,text,text,text,text,numeric,numeric,text,integer,integer)','EXECUTE') then
    raise exception 'anon/authenticated must not execute the catalog RPC.';
  end if;
  if not has_function_privilege('service_role','public.trx_list_products(text,text,text,text,text,numeric,numeric,text,integer,integer)','EXECUTE') then
    raise exception 'service_role must execute the catalog RPC.';
  end if;
end
$rate_privilege_test$;

-- Rate-limit tests run inside the same rollback-only transaction.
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
rollback;
