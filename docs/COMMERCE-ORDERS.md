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

The approved `trx_orders.status` values are `pending`, `confirmed`, `processing`, `shipped`, `completed`, and `cancelled`. The legacy `delivered` value is not part of the order status contract. The separate `shipping_status` field retains its own lifecycle and constraint.

## Idempotency contract

- `idempotency_key` is required and unique on `trx_orders`.
- Same key + same guest session: return the existing order.
- Same key + different guest session: return `IDEMPOTENCY_KEY_CONFLICT`.
- The client persists a stable key in browser storage and retains it across retries until it receives a successful order response.
- If neither local nor session storage can persist the key, the client blocks submission rather than sending a request that cannot be safely retried after reload.
- The database unique constraint and RPC remain the final idempotency authority.

## Public endpoint abuse protection

The order creation endpoint is public for guest checkout. Idempotency is not a rate limiter.

The implementation uses a database-backed fixed-window limiter.

| Scope | Limit | Window |
|---|---:|---:|
| HMAC fingerprint of client IP | 20 attempts | 10 minutes |
| HMAC fingerprint of guest session | 5 attempts | 10 minutes |

The Edge Function derives fingerprints with HMAC-SHA256 using its server-side Supabase secret key. Raw IP addresses and raw guest session IDs are not stored in the rate-limit table. The function requires the platform-provided `cf-connecting-ip` header; it does not trust a browser-supplied `x-forwarded-for` value.

Rate-limit records older than two hours are pruned during requests. The rate-limit table and RPC are service-role only with RLS enabled and no public policies.

A request exceeding either limit returns HTTP 429 with a `Retry-After` header. The frontend surfaces the wait duration when the header is present and does not automatically retry. A rate-limit backend failure fails closed with HTTP 503; it must not silently bypass protection.

## Migration history and reconciliation

The repository migration files use these canonical filenames:

1. `20261218101138_create_trx_orders.sql`
2. `20261218120257_trx_commerce_complete_v1.sql`
3. `20261218123218_drop_trx_inventory.sql`
4. `20261218123352_drop_trx_order_events.sql`
5. `20261218131745_trx_orders_single_table_idempotency.sql`
6. `20261218133636_remove_legacy_trx_inventory_and_order_events.sql`
7. `20261218133713_drop_trx_orders_inventory_committed_at.sql`
8. `20261218134000_trx_order_rate_limits.sql`
9. `20261218134500_commerce_contract_and_catalog_pagination.sql`
10. `20261218135000_trx_products_least_privilege.sql`

Read-only live migration history on 2026-12-19 showed the last three commerce migrations recorded under different version timestamps but matching migration names:

| Repository filename version | Live recorded version | Live migration name |
|---|---|---|
| 20261218134000 | 20261218151618 | trx_order_rate_limits |
| 20261218134500 | 20261218151637 | commerce_contract_and_catalog_pagination |
| 20261218135000 | 20261218151642 | trx_products_least_privilege |

Therefore these migrations are **present in live history by name**, not absent. The timestamps differ. Do not replay them based only on the repository filename versions. Confirm SQL equivalence and the full schema/object state before any future rollout. See [Live Migration Reconciliation](LIVE-MIGRATION-RECONCILIATION.md).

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

The checkout PR additionally adds isolated browser-to-PostgreSQL verification using the actual checkout UI and Edge Function handler with a test-only local PostgREST-compatible bridge. It does not use production credentials or the production Supabase Data API.

## Production rollout gate

Keep `VITE_TRX_ORDERS_ATOMIC_ENABLED=false` until all of the following are verified and separately approved:

1. The migration reconciliation confirms the exact live state and no duplicate/replay risk.
2. A recoverable backup/recovery point and restore path are confirmed.
3. The deployed Edge Function source and configuration are reconciled with the reviewed repository commit.
4. Controlled non-customer verification passes.
5. An explicit production rollout approval is given.

Never use production customer data for regression tests. CI success and matching migration names do not by themselves authorize production rollout.
