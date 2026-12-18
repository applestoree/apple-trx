# Production Rollout Plan — Apple TRX Commerce

**Status:** Proposal only — production rollout is not authorized  
**Repository:** `applestoree/apple-trx`  
**Supabase project:** `kvqukqlyzhokwmkyntad`

## 1. Preconditions

- PR #3 is merged; PR #4 remains a separate draft pending acceptance.
- The exact reviewed repository commit is recorded.
- A current backup/recovery point is available and its restore path is known.
- Live migration history, table/column state, constraints, grants, and policies are re-checked.
- The migration timestamp discrepancy documented in [Live Migration Reconciliation](LIVE-MIGRATION-RECONCILIATION.md) is resolved by comparing exact SQL and live object definitions.
- No WhatsApp-owned schema or policies are included in the change set.
- The owner explicitly approves the production rollout.

## 2. Migration handling

The live migration history read on 2026-12-19 already contains the three forward migration names under version timestamps different from the repository filenames:

| Repository file | Live version | Name |
|---|---|---|
| 20261218134000 | 20261218151618 | trx_order_rate_limits |
| 20261218134500 | 20261218151637 | commerce_contract_and_catalog_pagination |
| 20261218135000 | 20261218151642 | trx_products_least_privilege |

**Do not apply these migrations again solely because the version timestamps differ.** First verify exact SQL equivalence and all expected objects/constraints/privileges. If any discrepancy exists, prepare a separately reviewed forward-only reconciliation migration; do not rewrite migration history or run a full-project reset.

The live project is shared with WhatsApp backend services. Never replay the complete repository migration directory against the shared project.

## 3. Live object verification recorded on 2026-12-19

Read-only checks confirmed:

- `trx_products`, `trx_orders`, and `trx_order_rate_limits` exist and have RLS enabled.
- The three tables have no listed public RLS policies.
- `anon` and `authenticated` have no direct SELECT privilege on those tables; `anon` also has no INSERT, UPDATE, DELETE, or TRUNCATE privileges checked.
- `service_role` retains SELECT access.
- `trx_create_order`, `trx_consume_order_rate_limit`, and `trx_list_products` exist as SECURITY INVOKER functions with empty search_path and service_role execute access; anon/authenticated execute access is false.
- The current live product table contains 199 rows; the current live order and rate-limit tables contained zero rows at the read-only snapshot.

These are point-in-time observations, not a guarantee that state remains unchanged.

## 4. Edge Function reconciliation

The live project reported active functions:

- `trx-products`: version 7, `verify_jwt=false`.
- `trx-orders`: version 6, `verify_jwt=false`.

Read-only source comparison on 2026-12-19 found the deployed `trx-products/index.ts` source identical to the repository `main` source and the deployed `trx-orders/index.ts` and `rateLimit.ts` identical to the repository `main` sources.

This is a source-content comparison, not a deployment action. The public guest endpoints still require validation, rate limiting, and guest-session scoping. Verify deployed settings and behavior again before any rollout.

## 5. Stop and recovery rules

Stop immediately if:

- A migration name/version or SQL body differs from the reviewed baseline.
- A required schema object, constraint, grant, policy, or function signature is missing.
- A production precondition fails.
- An RPC permission check fails.
- An Edge Function response contract differs from the reviewed code.
- Any production order or product data is unexpectedly modified.

Use the provider's verified recovery process. Do not run destructive down-migrations automatically.

## 6. Explicit exclusions

This proposal does not authorize applying SQL to live Supabase, deploying or updating Edge Functions, changing secrets or environment variables, enabling checkout, creating real customer orders, changing product data, or merging the current GAP closure branch. Separate explicit production rollout approval is required.
