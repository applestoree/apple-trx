# GAP Closure Plan v1.2 — PR #3 Reconciliation Corrections

**Status:** Repository changes committed; CI passed; Final Review completed  
**Repository:** `applestoree/apple-trx`  
**Branch:** `fix/gap-closure-v1.0`  
**PR:** #3  
**Supabase project reference:** `kvqukqlyzhokwmkyntad`  
**Scope:** PR branch only. No live database mutation, Edge Function deployment, secret change, or merge.

## 1. Purpose

This revision corrects the v1.1 reconciliation plan using the latest read-only inspection of PR #3 and Supabase live. It resolves the previously missed catalog migration and closes the excessive direct grants on `trx_products`.

The Supabase project is shared with the WhatsApp backend. This repository remains responsible only for the commerce migration slice.

## 2. Corrected live baseline

At the audit snapshot on 2026-12-18:

- Commerce migration versions through `20261218133713` were recorded as applied.
- `trx_products` existed with 199 rows; `trx_orders` existed with 0 rows.
- `trx_inventory`, `trx_order_requests`, `trx_order_events`, and `trx_order_rate_limits` were absent.
- No live `delivered` orders were found. This is a point-in-time precondition and must be rechecked before rollout.
- `trx_create_order(jsonb,jsonb,text)` existed, SECURITY INVOKER, with execute privileges for service_role and postgres.
- `trx_list_products` and `trx_consume_order_rate_limit(text,text)` were absent.
- Live `trx-products` v5 still queried the removed `trx_inventory` relation.
- Live `trx-orders` v4 did not use the branch's rate-limit RPC.

### Corrected forward migration inventory

| Version | Purpose | Live state at audit |
|---|---|---|
| 20261218134000 | Rate-limit table and RPC | Not applied |
| 20261218134500 | Catalog pagination RPC and order status constraint | Not applied |
| 20261218135000 | Restrict direct product table privileges | Not applied |

The v1.1 statement that only the rate-limit migration was unapplied was incomplete. Both 134000 and 134500 were absent; this revision also adds 135000 for least-privilege enforcement.

## 3. Database access decision

The live `trx_products` table had RLS enabled and no policies, but anon and authenticated had broad table grants including CRUD, TRUNCATE, REFERENCES, and TRIGGER. RLS currently blocks direct row access without a policy, but the grants are broader than the approved application architecture requires.

The frontend catalog API calls the `trx-products` Edge Function. The Edge Function uses server-side service-role credentials. Therefore:

- Revoke all privileges on `trx_products` from PUBLIC, anon, and authenticated.
- Retain required privileges for service_role.
- Keep RLS enabled and do not create a public product policy.
- Test all relevant privileges in isolated PostgreSQL CI.

The live `trx_orders` table has no anon/authenticated grants and no policies; it remains server-side only.

The live WhatsApp tables have public-read policies for anon on `trx_whatsapp_contacts` and `trx_whatsapp_messages`, each with predicate `true`. These are recorded for owner review in `DATABASE-ACCESS-MATRIX.md` but are explicitly not changed by this commerce PR.

## 4. Correct migration and deployment sequence

Apply only after a separate production rollout approval:

1. `20261218134000_trx_order_rate_limits.sql`
   - Creates rate-limit storage and RPC.
   - Verify RLS, service_role-only access, and SECURITY INVOKER.
2. `20261218134500_commerce_contract_and_catalog_pagination.sql`
   - Re-check no legacy `delivered` orders immediately before applying.
   - Adds `trx_list_products` and the approved order status constraint.
   - Verify RPC permissions, catalog grouping, filters, sorting, and pagination.
3. `20261218135000_trx_products_least_privilege.sql`
   - Removes direct catalog grants from PUBLIC/anon/authenticated.
   - Retains service_role access and does not modify product rows.

Only after all migrations pass verification:

4. Deploy `trx-products` from the reviewed branch commit.
5. Verify product detail, filters, and first/final pagination pages.
6. Deploy `trx-orders` from the same reviewed commit.
7. Verify rate-limit allow/deny/fail-closed behavior and guest order access using an explicitly approved non-customer test strategy.
8. Keep `VITE_TRX_ORDERS_ATOMIC_ENABLED=false` until separately approved.

## 5. Repository work completed in this revision

- Added migration `20261218135000_trx_products_least_privilege.sql`.
- Added `docs/DATABASE-ACCESS-MATRIX.md`.
- Added `docs/LIVE-RECONCILIATION-MATRIX.md`.
- Added `docs/PRODUCTION-ROLLOUT-PLAN.md`.
- Updated `docs/COMMERCE-ORDERS.md` with the complete three-migration sequence and access model.
- Updated CI migration replay to include migration 135000.
- Extended isolated SQL regression tests to assert product-table grants, RLS, and the absence of a public product policy.
- Retained the existing no-inventory, guest checkout, server-side pricing, idempotency, rate-limit, and catalog pagination contracts.

## 6. Scope and safety controls

- No SQL was executed against live schema for mutation.
- No live data, product, or order was modified.
- No Edge Function was deployed.
- No secret or environment variable was changed.
- No production feature flag was enabled.
- No WhatsApp migration, table, policy, or function was changed.
- PR #3 remains open and unmerged.

## 7. Acceptance checklist

- [x] Correct all three forward migration dependencies in the rollout matrix.
- [x] Add a least-privilege migration for `trx_products`.
- [x] Document live grants, RLS, and shared WhatsApp policy boundary.
- [x] Extend isolated regression assertions for product access.
- [x] Include all forward migrations in CI replay.
- [x] GitHub CI passes on the updated PR head (run #153, commit `8adc148d4e14acca43b95677e6b89050bc3f5d7f`).
- [x] Final Review found no remaining blocker within the approved commerce reconciliation scope.
- [x] Live database and deployed functions remain untouched.
- [x] PR remains unmerged.

GitHub Actions run #153 completed successfully. The isolated PostgreSQL migration replay, commerce regression tests, concurrent idempotency test, dependency audit, typecheck, build, lint, Deno checks, and rate-limit unit tests all passed.
