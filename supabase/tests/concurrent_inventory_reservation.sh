#!/usr/bin/env bash
set -euo pipefail

psql -v ON_ERROR_STOP=1 <<'SQL'
insert into public.trx_products (
  id, item_group_id, title, brand, product_type, price, image_link
) values (
  'trx-inventory-concurrency-test',
  'trx-inventory-concurrency-group',
  'Inventory Concurrency Test',
  'Apple',
  'test',
  '100.00',
  'https://example.invalid/concurrency.png'
);

insert into public.trx_inventory (variant_id, stock_on_hand, reserved_quantity)
values ('trx-inventory-concurrency-test', 5, 0);
SQL

run_order() {
  local session_id="$1"
  local key="$2"
  local customer="$3"
  psql -v ON_ERROR_STOP=1 <<SQL
select public.trx_create_order(
  jsonb_build_object(
    'guest_session_id', '\${session_id}',
    'customer_name', '\${customer}',
    'customer_phone', '+60123456789',
    'shipping_address', jsonb_build_object('address', 'Concurrency test', 'city', 'Kuala Lumpur', 'postcode', '50000')
  ),
  jsonb_build_array(jsonb_build_object(
    'item_group_id', 'trx-inventory-concurrency-group',
    'variant_id', 'trx-inventory-concurrency-test',
    'quantity', 4
  )),
  '\${key}'
);
SQL
}

run_order "11111111-1111-4111-8111-111111111111" "33333333-3333-4333-8333-333333333333" "Race A" > /tmp/trx-race-a.log 2>&1 &
pid_a=$!
run_order "22222222-2222-4222-8222-222222222222" "44444444-4444-4444-8444-444444444444" "Race B" > /tmp/trx-race-b.log 2>&1 &
pid_b=$!

set +e
wait "$pid_a"
status_a=$?
wait "$pid_b"
status_b=$?
set -e

if [[ "$status_a" -eq 0 && "$status_b" -ne 0 ]]; then
  grep -q "INSUFFICIENT_STOCK" /tmp/trx-race-b.log
elif [[ "$status_b" -eq 0 && "$status_a" -ne 0 ]]; then
  grep -q "INSUFFICIENT_STOCK" /tmp/trx-race-a.log
else
  echo "Expected exactly one concurrent reservation to succeed."
  cat /tmp/trx-race-a.log
  cat /tmp/trx-race-b.log
  exit 1
fi

state="$(psql -v ON_ERROR_STOP=1 -tA -c "
select i.stock_on_hand || '|' || i.reserved_quantity || '|' ||
       (select count(*) from public.trx_orders
        where guest_session_id in (
          '11111111-1111-4111-8111-111111111111',
          '22222222-2222-4222-8222-222222222222'
        ))
from public.trx_inventory i
where i.variant_id = 'trx-inventory-concurrency-test';
")"

if [[ "$state" != "5|4|1" ]]; then
  echo "Unexpected concurrent inventory result: $state (expected 5|4|1)."
  exit 1
fi

echo "Concurrent reservation passed: one order reserved 4 of 5 units; the competing order was rejected."
