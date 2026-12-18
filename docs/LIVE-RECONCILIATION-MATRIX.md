# Live Reconciliation Matrix — Apple TRX

**Repository:** `applestoree/apple-trx`  
**Branch:** `fix/gap-closure-v1.0`  
**Supabase project:** `kvqukqlyzhokwmkyntad`  
**Baseline:** read-only live inspection performed 2026-12-18

## 1. Migration history

| Version | Migration | Live state |
|---|---|---|
| 20261218101138 | create_trx_orders | Applied |
| 20261218120257 | trx_commerce_complete_v1 | Applied |
| 20261218123218 | drop_trx_inventory | Applied |
| 20261218123352 | drop_trx_order_events | Applied |
| 20261218131745 | trx_orders_single_table_idempotency | Applied |
| 20261218133636 | remove_legacy_trx_inventory_and_order_events | Applied |
| 20261218133713 | drop_trx_orders_inventory_committed_at | Applied |
| 20261218134000 | trx_order_rate_limits | Not applied |
| 20261218134500 | commerce_contract_and_catalog_pagination | Not applied |
| 20261218135000 | trx_products_least_privilege | Not applied |

The three forward migrations are repository changes only. They have not been applied to live.

## 2. Schema and data baseline

| Object / measure | Live observation |
|---|---|
| `public.trx_products` | Present; 199 rows at audit time |
| `public.trx_orders` | Present; 0 rows at audit time |
| `public.trx_inventory` | Absent |
| `public.trx_order_requests` | Absent |
| `public.trx_order_events` | Absent |
| `public.trx_order_rate_limits` | Absent |
| `trx_orders.status = 'delivered'` | 0 rows at audit time |
| `trx_create_order(jsonb,jsonb,text)` | Present; SECURITY INVOKER |
| `trx_list_products(...)` | Absent |
| `trx_consume_order_rate_limit(text,text)` | Absent |

The row counts are point-in-time observations, not rollout guarantees. Re-check the `delivered` precondition and relevant object state immediately before any production migration.

## 3. Edge Function deployment baseline

| Function | Live version at audit | Repository behavior |
|---|---:|---|
| `trx-products` | 5 | Catalog reads use `trx_products`; paginated list calls `trx_list_products` |
| `trx-orders` | 4 | POST calls `trx_consume_order_rate_limit` before `trx_create_order` |

The deployed product function still references the removed `trx_inventory` relation. The deployed order function does not call the new rate limiter. Do not deploy the branch functions until their database dependencies have been applied and verified.

## 4. Dependency and rollout matrix

| Forward migration | Provides | Required before |
|---|---|---|
| 20261218134000 | Rate-limit table and RPC | Deploying updated `trx-orders` |
| 20261218134500 | Catalog RPC, status constraint, indexes | Deploying updated paginated `trx-products` |
| 20261218135000 | Removes direct client grants on products | Completing least-privilege rollout |

Recommended migration order: 134000 → 134500 → 135000. After all migrations are verified, deploy the reviewed `trx-products` and `trx-orders` versions, then run controlled checks.

## 5. Scope boundary

This repository owns the commerce migration slice only. It does not own or recreate the shared project's WhatsApp schema, migrations, policies, secrets, or deployed WhatsApp functions. The public-read WhatsApp policies are recorded in `DATABASE-ACCESS-MATRIX.md` for separate owner review and are not changed here.
