# Inventory Reservation — Technical Notes

## Decision

Use a dedicated inventory ledger, not \`trx_products.quantity_to_sell_on_facebook\`, as the transactional source of truth. The catalog feed may be refreshed independently and must not overwrite reserved inventory. A new product or newly populated legacy quantity seeds a missing inventory row once; existing ledger rows are never overwritten by catalog refreshes.

Each variant has:
- \`stock_on_hand\`: physical units recorded by the store.
- \`reserved_quantity\`: units held by pending/in-progress orders.
- Available stock: \`stock_on_hand - reserved_quantity\`.

The database constraint prevents reserved quantity from exceeding on-hand quantity.

## Order creation transaction

\`trx_create_order(jsonb, jsonb, text)\` is callable only by \`service_role\`. It:
1. Validates the order payload and UUID idempotency key.
2. Creates a unique idempotency request row. Concurrent retries with the same key wait for the first transaction and return its order instead of creating a duplicate.
3. Aggregates duplicate variant IDs and updates inventory rows in stable variant-ID order.
4. Uses a conditional \`UPDATE\` on each inventory row. PostgreSQL row locks serialize concurrent reservations and re-check the available-stock predicate after lock waits.
5. Builds line items and prices from current server-side product rows, not browser price snapshots.
6. Inserts the order and links the idempotency request in the same transaction.

Any failure rolls back every reservation and the order insert.

## Reservation lifecycle

- \`pending\` → \`confirmed\` → \`processing\` → \`shipped\`: reservation remains held.
- Transition to \`cancelled\`: trigger releases the reserved quantity.
- Transition to \`completed\`: trigger decreases both on-hand and reserved quantity, finalizing the sale.
- \`cancelled\` and \`completed\` are terminal statuses to prevent double release/commit.

The order row records \`inventory_released_at\` or \`inventory_committed_at\` for auditability.

## Guest order access

The public \`trx-orders\` GET handler requires both the guest session UUID and, for a detail request, the order number. The UUID is a bearer capability stored in localStorage; users who clear browser data lose the local capability for those guest orders. Do not log guest session IDs or order PII.

## Stock bootstrap blocker

The production catalog was inspected read-only. All 199 current \`trx_products\` rows have a NULL \`quantity_to_sell_on_facebook\` value. The migration seeds only non-null values, so the new inventory ledger will initially have no rows. The backend deliberately returns \`INVENTORY_NOT_CONFIGURED\` until the store loads authoritative stock quantities. Do not set arbitrary defaults or infer quantities from the product availability text.

## Verification

The SQL regression script covers:
- one-time reservation across idempotent retry,
- reservation release on cancellation,
- insufficient-stock rollback,
- reservation finalization on completion.

Run it only on an isolated test database after applying the migration. Production validation still requires a controlled test using an approved test SKU and a safe stock quantity, plus concurrent request testing.

## Deployment order

1. Review and apply the migration.
2. Load approved inventory values.
3. Deploy \`trx-products\` so it joins \`trx_inventory\` and returns available quantity.
4. Deploy \`trx-orders\` with the atomic RPC and guest read behavior.
5. Run smoke tests and the SQL regression suite.
6. Set \`VITE_TRX_ORDERS_ATOMIC_ENABLED=true\` only in the frontend environment after all previous steps pass.

Production database and Edge Function changes require explicit authorization and are intentionally not performed by this branch change.


## Public endpoint abuse controls

The existing order function is configured with JWT verification disabled. The revised handler preserves that contract for guest checkout, but idempotency is not an anti-abuse mechanism: a caller can still submit many unique requests. No verified CAPTCHA, IP rate-limit, or bot-mitigation provider is configured in this repository. Treat public order creation as a production launch blocker until an approved abuse-control mechanism is added and tested. CORS is not an authorization boundary.
