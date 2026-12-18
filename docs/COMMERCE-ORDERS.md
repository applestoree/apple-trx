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

## Migration sequence

The commerce migration slice is replayed in this order:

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

The shared Supabase project also contains WhatsApp backend migrations maintained outside this repository. The commerce migration replay is intentionally scoped to the commerce schema; this repository alone is not a complete reset/rebuild source for the entire shared project.

## Regression and isolated HTTP tests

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

A Deno HTTP handler test starts an isolated local HTTP server and injects a test database adapter. It verifies the Edge Function request/response envelope, order retrieval scoped to the guest session, invalid email rejection, and HTTP 429/`Retry-After`.

A separate Playwright browser E2E starts the actual React checkout UI, the actual `trx-orders` Edge Function handler, and an isolated PostgreSQL database replayed from the commerce migration chain. A local PostgREST-compatible test bridge maps the handler's RPC and order-read calls to the PostgreSQL test database; it is not the production Supabase Data API and has no credentials or network route to the production project. The browser submits a seeded test product, the database executes the real `trx_consume_order_rate_limit` and `trx_create_order` SQL functions, and the browser retrieves the persisted order through the HTTP handler. The test then independently inspects PostgreSQL to assert one row, server-derived price, item quantity, payment method, and pickup method. The browser E2E does not call the production endpoint or create production orders. Database transaction, price snapshot, idempotency, and concurrency guarantees remain covered by the isolated PostgreSQL regression job.

Frontend checkout utility tests cover optional email validation, `Retry-After` parsing, stable key recovery from browser storage, fallback storage, storage-unavailable blocking, and key cleanup.

## Production rollout record

The following rollout was completed on 18 December 2026 for Supabase project `kvqukqlyzhokwmkyntad` from repository commit `c042897906ec0dc64420f4bb612911df8293b975`:

- The three forward migrations `20261218134000`, `20261218134500`, and `20261218135000` were applied and verified.
- `trx-products` was deployed as version 7.
- `trx-orders` was deployed as version 6.
- Deployed function source was verified against the corresponding files in repository `main` at that rollout revision.
- The production verification observed 199 rows in `trx_products`, zero rows in `trx_orders`, and zero delivered orders.
- No production checkout order was created during that rollout verification.

These facts record migration and deployment state only. They do not prove a successful live HTTP checkout or browser-to-database end-to-end transaction.

## Production checkout gate

`VITE_TRX_ORDERS_ATOMIC_ENABLED=false` remains the required state until checkout acceptance is complete.

Before activation:

1. The reviewed repository revision must pass CI, isolated HTTP/database regression tests, and the browser-to-PostgreSQL E2E described above.
2. The frontend build environment must be independently verified; Vite `VITE_*` values are embedded at build time.
3. The deployed Edge Function source and database migration state must be verified for the intended release.
4. A controlled checkout acceptance test must be explicitly authorized and performed in a non-production environment, or a separately approved production test procedure must be documented.
5. A final production readiness review and explicit rollout approval are required.

Never use production customer data for regression tests. Do not enable the feature flag, alter production configuration, or deploy as part of the repository-only remediation work.
