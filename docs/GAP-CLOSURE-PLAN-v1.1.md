> **Superseded:** This document is retained as the v1.1 history. The corrected baseline, access-control findings, three-migration forward sequence, and rollout dependencies are defined in [GAP Closure Plan v1.2](./GAP-CLOSURE-PLAN-v1.2.md).

# GAP Closure Plan v1.1 — Supabase Live Reconciliation

**Status:** Implementation in PR #3 (not merged)  
**Repository:** `applestoree/apple-trx`  
**Target branch:** `fix/gap-closure-v1.0`  
**Supabase project reference:** `kvqukqlyzhokwmkyntad`  
**Scope:** Repository reconciliation only. No live database mutation or Edge Function deployment.

## 1. Objective

Bring the commerce migration chain, Edge Functions, frontend contract, tests, and documentation into alignment with the verified live Supabase state while keeping production rollout approval-gated.

The live Supabase project is shared with the WhatsApp backend. The migration chain in this repository is therefore a **commerce migration slice**, not a full-project reset or a replacement for WhatsApp migrations.

## 2. Verified live baseline

Migration history currently includes these commerce migrations:

| Version | Name | Live state |
|---|---|---|
| `20261218101138` | `create_trx_orders` | Applied |
| `20261218120257` | `trx_commerce_complete_v1` | Applied |
| `20261218123218` | `drop_trx_inventory` | Applied |
| `20261218123352` | `drop_trx_order_events` | Applied |
| `20261218131745` | `trx_orders_single_table_idempotency` | Applied |
| `20261218133636` | `remove_legacy_trx_inventory_and_order_events` | Applied |
| `20261218133713` | `drop_trx_orders_inventory_committed_at` | Applied |

Verified final commerce state:

- `public.trx_orders` is the single order and idempotency ledger.
- `trx_orders.idempotency_key` is NOT NULL and unique.
- `trx_inventory`, `trx_order_requests`, and `trx_order_events` do not exist.
- `inventory_released_at` and `inventory_committed_at` do not exist.
- The legacy event/inventory triggers and functions have been removed; `trx_orders_guard_updates` remains.
- `trx_create_order(jsonb,jsonb,text)` is present and restricted to `service_role`.
- Payment methods are `cash`, `bank_transfer`, and `duitnow_qr`; shipping is `pickup`.
- The live `trx_order_rate_limits` table and `trx_consume_order_rate_limit(text,text)` RPC do **not** exist yet.
- Live Edge Functions are older than the implementation in PR #3. In particular, live `trx-products` still references the removed inventory table; live `trx-orders` does not yet use the planned rate limiter.

## 3. Work packages

### GAP-01 — Migration history reconciliation

1. Keep all already-applied migration versions and names unchanged.
2. Replace the un-applied combined cleanup migration with two repository migration files matching the two migrations already recorded in Supabase:
   - `20261218133636_remove_legacy_trx_inventory_and_order_events.sql`
   - `20261218133713_drop_trx_orders_inventory_committed_at.sql`
3. Preserve the historical migration that originally created inventory objects; it is part of the applied history and is neutralized by later migrations.
4. Place the new rate-limit migration after the current live migration head, at `20261218134000_trx_order_rate_limits.sql`.
5. Do not edit or recreate the WhatsApp migration history.

**Acceptance:** repository migration versions/names match the live commerce history, and only the rate-limit migration is an unapplied forward migration.

### GAP-02 — Product function reconciliation

- Keep `trx-products` free of `trx_inventory` reads and joins.
- Use `public.trx_products` as the catalog source.
- Keep `quantity_to_sell_on_facebook` as a Meta feed attribute only; it must not become checkout stock enforcement.
- Preserve the existing API response and filtering contract unless a live schema mismatch proves a change is required.

**Acceptance:** no runtime reference to `trx_inventory`; function TypeScript check passes.

### GAP-03 — Order rate-limit migration and function dependency

- Add `trx_order_rate_limits` and `trx_consume_order_rate_limit(text,text)` as a new forward migration.
- Keep the table RLS-enabled and inaccessible to `anon` and `authenticated`; grant access only to `service_role`.
- Store HMAC fingerprints, not raw IP addresses or guest session identifiers.
- Enforce 20 requests per IP fingerprint and 5 per session fingerprint per 10-minute window.
- Keep rate-limit failure closed (HTTP 503); return HTTP 429 with `Retry-After` when limited.
- The Edge Function must not be deployed before this migration is separately reviewed and applied.

**Acceptance:** migration replay and isolated regression tests prove limits, service-role boundary, and fail-closed behavior.

### GAP-04 — Order function and checkout contract

- Use the live RPC signature `trx_create_order(jsonb,jsonb,text)`.
- Keep the single-table idempotency contract: same key + same guest session returns the original order; same key + different guest session is rejected.
- Preserve server-side product price lookup and immutable order item snapshots.
- Support guest checkout, the three approved payment methods, and pickup only.
- Do not add inventory validation, reservation, or stock decrement.
- Keep service-role credentials server-side.

**Acceptance:** Edge Function and frontend agree on request/response fields; typecheck and build pass.

### GAP-05 — Tests and documentation

- Update CI's isolated PostgreSQL replay order to use the exact live migration versions followed by the new rate-limit migration.
- Assert that legacy tables, marker columns, triggers, and functions are absent after replay.
- Test idempotency, payment/pickup, server-side pricing, no-stock-validation, rate limiting, terminal order guard, and concurrent duplicate submissions.
- Document the shared-project migration boundary and the production deployment dependency order.

**Acceptance:** all repository CI jobs pass; no test creates real customer orders or changes live product data.

## 4. Deployment order (not authorized by this plan)

When a separate production rollout approval is granted, the order must be:

1. Review and apply `20261218134000_trx_order_rate_limits.sql` to the selected Supabase project.
2. Verify the rate-limit table, RPC permissions, and function behavior.
3. Deploy `trx-products` from the reviewed PR revision.
4. Deploy `trx-orders` only after its rate-limit dependency is available.
5. Run controlled, explicitly approved end-to-end checks.
6. Enable the atomic checkout feature flag only after acceptance.

This document does not authorize any of these deployment steps.

## 5. Explicit exclusions and safety controls

- No SQL migration is applied to the live Supabase project.
- No live tables, columns, functions, policies, triggers, or records are changed.
- No Edge Function is deployed or updated.
- No Supabase secrets or environment variables are changed.
- No real customer order or live product record is created or modified.
- No production checkout flag is enabled.
- PR #3 remains open and unmerged.

## 6. Final acceptance checklist

- [ ] Migration versions/names match the live commerce migration history.
- [ ] Only the rate-limit migration is new and unapplied.
- [ ] Product Edge Function has no inventory-table dependency.
- [ ] Order Edge Function calls the rate-limit RPC and the migration precedes deployment.
- [ ] Order RPC, idempotency, payment, pickup, and frontend contracts agree.
- [ ] No stock validation or decrement is present.
- [ ] CI migration replay and regression tests pass.
- [ ] PR diff and updated description are reviewed.
- [ ] Live database and deployed functions remain untouched.
- [ ] PR is not merged.
