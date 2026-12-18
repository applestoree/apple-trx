# Production Rollout Plan — Apple TRX Commerce

**Status:** Proposal only — production rollout is not authorized  
**Repository branch:** `fix/gap-closure-v1.0`  
**Supabase project:** `kvqukqlyzhokwmkyntad`

## 1. Preconditions

- PR #3 has completed review and required checks.
- The exact reviewed branch commit is recorded.
- A current backup/recovery point is available and its restore path is known.
- Live migration history, table/column state, constraints, grants, and policies are re-checked.
- The `delivered` status precondition is re-evaluated immediately before migration 134500.
- No WhatsApp-owned schema or policies are included in the change set.
- The owner explicitly approves the production rollout.

## 2. Migration order

Apply one migration at a time, stopping on any unexpected result:

1. `20261218134000_trx_order_rate_limits.sql`
   - Verify the table exists and has RLS enabled.
   - Verify no anon/authenticated table privileges or RPC execute grants.
   - Verify service_role can execute the RPC.
   - Verify the function is SECURITY INVOKER with an empty search_path.
2. `20261218134500_commerce_contract_and_catalog_pagination.sql`
   - Re-check there are no `delivered` orders immediately before applying.
   - Verify the approved status constraint.
   - Verify `trx_list_products` signature and service_role-only execute grants.
   - Verify pagination, filters, sorting, and grouped variant response.
3. `20261218135000_trx_products_least_privilege.sql`
   - Verify anon/authenticated have no direct table privileges.
   - Verify service_role retains required access.
   - Confirm no product rows changed.

Do not use a full-project reset or replay WhatsApp migrations. The repository contains only the commerce migration slice.

## 3. Edge Function deployment order

After all three migrations pass verification:

1. Deploy `trx-products` from the exact reviewed commit.
2. Verify health, product detail lookup, catalog filtering, and first/final pagination pages.
3. Deploy `trx-orders` from the same reviewed commit.
4. Verify rate limit allow/deny/fail-closed behavior, guest order lookup, and idempotency using an approved non-customer test strategy.
5. Keep `VITE_TRX_ORDERS_ATOMIC_ENABLED=false` until the owner approves enabling the feature.

The functions are public guest endpoints (`verify_jwt=false`) by design. Their validation and rate limiting must be verified; disabling JWT is not itself treated as an authorization control.

## 4. Stop and recovery rules

Stop immediately if:

- A migration version is already applied with unexpected contents.
- A precondition fails or a schema object differs from the reviewed baseline.
- Any migration times out or partially applies.
- An RPC permission check fails.
- An Edge Function returns an unexpected 4xx/5xx or its response contract differs.
- Any production order or product data is unexpectedly modified.

Use the database provider's verified recovery process for migration failures. Do not run destructive down-migrations automatically. The rate-limit table may contain operational security counters; preserve it unless a separately reviewed cleanup procedure is approved.

## 5. Explicit exclusions

This proposal does not authorize:

- Applying SQL to live Supabase.
- Deploying or updating any Edge Function.
- Changing secrets or environment variables.
- Enabling the checkout feature flag.
- Creating real customer orders or changing product data.
- Merging PR #3.

A separate explicit production rollout approval is required after final review.
