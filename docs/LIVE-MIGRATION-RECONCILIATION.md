# Live Migration Reconciliation — Apple TRX

**Inspection date:** 2026-12-19  
**Supabase project:** `kvqukqlyzhokwmkyntad`  
**Project name:** `apple-trx`  
**Region:** `ap-southeast-2`  
**Project status:** `ACTIVE_HEALTHY`  
**Inspection mode:** Read-only

## 1. Executive result

The three commerce migrations previously described as absent from live migration history are present by migration name. Their live version timestamps differ from the repository migration filenames.

Do not replay these migrations based only on the timestamp discrepancy.

## 2. Migration mapping

| Repository migration filename | Live recorded version | Live migration name | Result |
|---|---|---|---|
| `20261218134000_trx_order_rate_limits.sql` | `20261218151618` | `trx_order_rate_limits` | Name present; version differs |
| `20261218134500_commerce_contract_and_catalog_pagination.sql` | `20261218151637` | `commerce_contract_and_catalog_pagination` | Name present; version differs |
| `20261218135000_trx_products_least_privilege.sql` | `20261218151642` | `trx_products_least_privilege` | Name present; version differs |

The live migration history also contains the earlier commerce migration names corresponding to the repository sequence. The exact SQL body equivalence between each repository file and the SQL applied under the alternate live version has not been proven by migration metadata alone.

## 3. Live schema snapshot

Read-only database inspection confirmed:

| Object | Present | RLS | Rows at snapshot |
|---|---:|---:|---:|
| `public.trx_products` | Yes | Enabled | 199 |
| `public.trx_orders` | Yes | Enabled | 0 |
| `public.trx_order_rate_limits` | Yes | Enabled | 0 |

The expected commerce columns were present, including:

- `trx_products.quantity_to_sell_on_facebook`
- `trx_orders.guest_session_id`
- `trx_orders.idempotency_key`
- `trx_order_rate_limits.fingerprint`
- `trx_order_rate_limits.request_count`

These row counts are a point-in-time observation and can change independently.

## 4. Access and policy snapshot

For the three commerce tables:

- RLS is enabled.
- No public policies were returned by `pg_policies`.
- `anon` has no SELECT, INSERT, UPDATE, DELETE, or TRUNCATE privileges in the inspected checks.
- `authenticated` has no SELECT privilege in the inspected checks.
- `service_role` retains SELECT access.

The following RPCs were present:

| RPC | SECURITY DEFINER | anon execute | authenticated execute | service_role execute |
|---|---:|---:|---:|---:|
| `trx_create_order(jsonb,jsonb,text)` | No | No | No | Yes |
| `trx_consume_order_rate_limit(text,text)` | No | No | No | Yes |
| `trx_list_products(...)` | No | No | No | Yes |

All three inspected functions had an empty `search_path` setting.

## 5. Interpretation and remaining proof

The live object shape, access controls, and RPC inventory are consistent with the intended commerce architecture. However, a matching migration name and resulting schema are not proof that the exact SQL bytes in a repository migration file were applied under the alternate version.

Before any future rollout, compare the exact SQL bodies from the source of truth and validate all resulting object definitions. If a difference is found, prepare a separately reviewed forward-only reconciliation plan. Do not delete or rewrite migration history.

## 6. Scope exclusions

This repository shares the Supabase project with WhatsApp services. This reconciliation did not inspect or change WhatsApp-owned policies or migrations beyond the broad table inventory. Do not use this repository as a full-project reset source.

## 7. Explicit non-actions

No migration was applied, no SQL DDL was executed, no table/data/permission was changed, no Edge Function was deployed, and no secret or environment variable was modified.
