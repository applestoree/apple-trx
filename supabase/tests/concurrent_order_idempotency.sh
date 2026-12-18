#!/usr/bin/env bash
set -euo pipefail

product_id="trx-commerce-idempotency-concurrency"
session_id="11111111-1111-4111-8111-111111111111"
idempotency_key="33333333-3333-4333-8333-333333333333"

psql -v ON_ERROR_STOP=1 <<'SQL'
insert into public.trx_products (
  id,item_group_id,title,brand,product_type,price,image_link,quantity_to_sell_on_facebook
) values (
  'trx-commerce-idempotency-concurrency',
  'trx-commerce-idempotency-concurrency-group',
  'Concurrent Idempotency Test','Apple','test','25.00',
  'https://example.invalid/concurrency.png',0
);
SQL

run_order() {
  psql -v ON_ERROR_STOP=1 -tA -c "
    select public.trx_create_order(
      jsonb_build_object(
        'guest_session_id','${session_id}',
        'customer_name','Concurrent Test',
        'customer_phone','+60123456789',
        'shipping_address',jsonb_build_object('address','The Exchange TRX'),
        'payment_method','bank_transfer','shipping_method','pickup'
      ),
      jsonb_build_array(jsonb_build_object(
        'item_group_id','trx-commerce-idempotency-concurrency-group',
        'variant_id','${product_id}','quantity',2
      )),
      '${idempotency_key}'
    )->>'order_number';
  "
}

run_order > /tmp/trx-idempotency-a.log 2>&1 &
pid_a=$!
run_order > /tmp/trx-idempotency-b.log 2>&1 &
pid_b=$!

wait "$pid_a"
wait "$pid_b"

order_a="$(tr -d '\r\n' < /tmp/trx-idempotency-a.log)"
order_b="$(tr -d '\r\n' < /tmp/trx-idempotency-b.log)"
if [[ -z "$order_a" || "$order_a" != "$order_b" ]]; then
  echo "Concurrent retries did not return the same order number."
  cat /tmp/trx-idempotency-a.log /tmp/trx-idempotency-b.log
  exit 1
fi

count="$(psql -v ON_ERROR_STOP=1 -tA -c "select count(*) from public.trx_orders where idempotency_key='${idempotency_key}'")"
if [[ "$count" != "1" ]]; then
  echo "Expected one order for concurrent idempotency key; got ${count}."
  exit 1
fi

psql -v ON_ERROR_STOP=1 <<SQL
delete from public.trx_orders where idempotency_key='${idempotency_key}';
delete from public.trx_products where id='${product_id}';
SQL

echo "Concurrent idempotency passed: both requests returned ${order_a} and exactly one order was persisted."
