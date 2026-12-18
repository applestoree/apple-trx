# Commerce Orders — Technical Specification

## Architecture decisions

- Catalog source: `public.trx_products`.
- Order and idempotency source: `public.trx_orders`.
- Guest checkout remains available without Supabase Auth.
- No inventory ledger, stock validation, reservation, or stock decrement is implemented.
- `quantity_to_sell_on_facebook` remains a Meta feed attribute only.
- Product prices are read from the database and stored as immutable order item snapshots.
- Currency: MYR.
- Payment methods: `cash`, `bank_transfer`, `duitnow_qr`.
- Shipping method: `pickup`.
- Pickup location: L1.40, The Exchange TRX, Persiaran TRX, Tun Razak Exchange, Kuala Lumpur, Malaysia.

## Order creation

The public `trx-orders` Edge Function validates the guest session, idempotency key, customer fields, payment method, pickup method, and item structure. It calls `public.trx_create_order(jsonb,jsonb,text)` using the server-side service role.

The RPC:

1. Validates the order envelope and UUID idempotency key.
2. Serializes requests sharing the same key with a transaction-scoped advisory lock.
3. Returns the existing order when the key is reused by the same guest session.
4. Rejects the key when it is reused by a different guest session.
5. Loads each product and current price from `public.trx_products`.
6. Stores normalized item snapshots and totals in `public.trx_orders`.
7. Persists payment method, pickup method, and pickup location.

The browser must never submit authoritative prices.

## Order status lifecycle

The approved `trx_orders.status` values are:

- `pending`
- `confirmed`
- `processing`
- `shipped`
- `completed`
- `cancelled`

The legacy `delivered` value is not part of the order status contract. The separate `shipping_status` field remains governed by its own constraint.

## Idempotency contract

- `idempotency_key` is required and unique on `trx_orders`.
- Same key + same guest session: return the existing order.
- Same key + different guest session: return `IDEMPOTENCY_KEY_CONFLICT`.
- The client keeps the key stable across retries until it receives a successful order response.

## Public endpoint abuse protection

The order creation endpoint is public for guest checkout. Idempotency is not a rate limiter.

The PR implementation uses a database-backed fixed-window limiter. **The three least-privilege, rate-limit, and catalog/status forward migrations are not yet present in live Supabase**. Apply and verify all three before deploying the matching Edge Functions.

| Scope | Limit | Window |
|---|---:|---:|
| HMAC fingerprint of client IP | 20 attempts | 10 minutes |
| HMAC fingerprint of guest session | 5 attempts | 10 minutes |

The Edge Function derives fingerprints with HMAC-SHA256 using its server-side Supabase secret key. Raw IP addresses and raw guest session IDs are not stored in the rate-limit table. The function requires the platform-provided `cf-connecting-ip` header; it does not trust a browser-supplied `x-forwarded-for` value.

Rate-limit records older than two hours are pruned during requests. The rate-limit table and RPC are service-role only with RLS enabled and no public policies.

A request exceeding either limit returns HTTP 429 with a `Retry-After` header. A rate-limit backend failure fails closed with HTTP 503; it must not silently bypass protection.

## Migration sequence

The commerce migration slice is replayed in this order:

1. `20261218101138_create_trx_orders.sql` — already applied in live.
2. `20261218120257_trx_commerce_complete_v1.sql` — already applied in live.
3. `20261218123218_drop_trx_inventory.sql` — already applied in live.
4. `20261218123352_drop_trx_order_events.sql` — already applied in live.
5. `20261218131745_trx_orders_single_table_idempotency.sql` — already applied in live.
6. `20261218133636_remove_legacy_trx_inventory_and_order_events.sql` — already applied in live.
7. `20261218133713_drop_trx_orders_inventory_committed_at.sql` — already applied in live.
8. `20261218134000_trx_order_rate_limits.sql` — new forward migration; **not applied to live**.
9. `20261218134500_commerce_contract_and_catalog_pagination.sql` — new forward migration; **not applied to live**.
10. `20261218135000_trx_products_least_privilege.sql` — new forward migration; **not applied to live**.

The two cleanup migrations match the versions and names already recorded in the live Supabase migration history. They remove legacy triggers/functions and inventory marker columns while retaining the order status terminal-state guard under a neutral function name. The rate-limit migration is deliberately versioned after the current live migration head. The next forward migration removes the unsupported `delivered` order status and adds the service-role-only `trx_list_products` RPC so catalog filtering, grouping, sorting, counts, and pagination execute in PostgreSQL rather than loading the entire table into the Edge Function. The final forward migration revokes all direct table privileges on `trx_products` from `PUBLIC`, `anon`, and `authenticated`, retaining the required access for `service_role`. This matches the frontend's Edge Function-only catalog access path.

The shared Supabase project also contains WhatsApp backend migrations maintained outside this repository. The commerce migration replay is intentionally scoped to the commerce schema; this repository alone is not a complete reset/rebuild source for the entire shared project.

## Regression tests

The CI commerce job creates an isolated PostgreSQL database, replays the commerce migration slice, and runs:

- No legacy inventory/request/event table or marker column remains.
- Order creation with zero Meta feed quantity succeeds (no stock validation).
- Server-side price snapshot is used.
- Payment and pickup methods are persisted.
- Same-key retry returns the original order.
- Cross-session key reuse is rejected.
- Unsupported payment/shipping values are rejected.
- Terminal order status transitions are blocked.
- Session rate limit rejects the sixth request within one window.
- Concurrent same-key requests produce exactly one order.

- Product and rate-limit table RLS, anon/authenticated denial, service-role access, private RPC execution, and SECURITY INVOKER are asserted.
- Edge Function fail-closed behavior returns 503 for missing/error/malformed rate-limit dependencies; explicit denials return 429.
- The unsupported `delivered` order status is rejected.
- Legacy inventory and order-event triggers/functions are asserted absent.
- Catalog pagination is tested with more than 1,000 product groups, including the final page.
- Concurrent same-key requests produce exactly one order.

The tests run in an isolated PostgreSQL service and roll back fixtures where applicable. They do not create orders in the live store database.

## Production rollout gate

Keep `VITE_TRX_ORDERS_ATOMIC_ENABLED=false` until all of the following are verified:

1. The migration sequence is reviewed and applied to the selected Supabase project.
2. The legacy order event trigger/function is removed and the order guard is verified.
3. `trx-products` and `trx-orders` are deployed from the reviewed repository revision.
4. All three forward migrations (rate limiting, catalog/status contract, and product least-privilege) are applied and verified before deploying the matching Edge Functions.
5. CI and controlled end-to-end checks pass.
6. An explicit production rollout approval is given.

Never use production customer data for regression tests.
