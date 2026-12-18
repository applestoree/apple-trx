# Database Access Matrix — Apple TRX

**Audit target:** Supabase project `kvqukqlyzhokwmkyntad`  
**Audit mode:** Read-only inspection of live grants, RLS flags, and policies  
**Repository scope:** Commerce tables owned by `applestoree/apple-trx`

## 1. Commerce access model

The frontend catalog client calls the `trx-products` Edge Function. The function uses server-side credentials to read `public.trx_products`. The frontend does not query the table directly. Order reads and writes are also routed through `trx-orders`, which uses the server-side service role.

| Table | Live RLS | Live policies | Live anon/authenticated grants | Intended access |
|---|---|---|---|---|
| `trx_products` | Enabled | None | Both roles had broad CRUD, REFERENCES, TRIGGER, TRUNCATE | `service_role` through Edge Function only |
| `trx_orders` | Enabled | None | No table grants found | `service_role` through Edge Function only |
| `trx_whatsapp_config` | Enabled | None | No anon/authenticated grants found | Service-side only; outside commerce migration ownership |

RLS enabled with no applicable policy denies ordinary direct API access. It does not make excessive table grants acceptable: grants are still removed as defense in depth and to keep the table contract explicit.

## 2. Commerce least-privilege migration

Forward migration `20261218135000_trx_products_least_privilege.sql`:

- Revokes all table privileges from `PUBLIC`, `anon`, and `authenticated`.
- Retains the required CRUD privileges for `service_role`.
- Leaves RLS enabled and does not add a public policy.
- Does not alter product records, columns, or the public Edge Function contract.

This is safe for the current frontend architecture because catalog requests use `TRX_PRODUCTS_ENDPOINT`; no direct `.from("trx_products")` browser query is required by the reviewed catalog API module.

## 3. Shared WhatsApp tables — explicitly out of scope

The live project is shared with the WhatsApp backend. The following live policies and grants were observed:

| Table | RLS policy | Role | Command | Predicate |
|---|---|---|---|---|
| `trx_whatsapp_contacts` | `public read contacts for local app` | anon | SELECT | `true` |
| `trx_whatsapp_messages` | `public read messages for local app` | anon | SELECT | `true` |

These policies permit anonymous reads of the rows covered by those tables. Their business purpose and data classification must be reviewed by the WhatsApp backend owner. This Apple TRX commerce PR does not modify, revoke, or replace them because doing so would exceed its repository and migration ownership boundary.

## 4. Function privileges

Live inspection confirmed:

- `trx_create_order(jsonb,jsonb,text)`: SECURITY INVOKER, empty search_path, execute grants to `service_role` and postgres.
- `trx_guard_order_updates()`: SECURITY INVOKER, empty search_path, execute grants to `service_role` and postgres.
- `trx_list_products(...)`: not present in live; created by the catalog contract forward migration.
- `trx_consume_order_rate_limit(text,text)`: not present in live; created by the rate-limit forward migration.

Both new RPCs revoke execute from PUBLIC/anon/authenticated and grant execute only to `service_role`.

## 5. Verification requirements

The isolated migration regression test must verify:

- RLS remains enabled on `trx_products`.
- anon/authenticated have no SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, or TRIGGER privilege on `trx_products`.
- service_role retains required catalog access.
- anon/authenticated cannot execute either private commerce RPC.
- No public product policy is introduced.

Production rollout must re-check live grants and policy definitions immediately before applying migrations. No live permission was changed during this repository audit.
