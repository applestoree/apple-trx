# Final Supabase Integration Reconciliation v1.0 — Apple TRX

**Review date:** 2026-12-19  
**Repository:** `applestoree/apple-trx`  
**Repository base:** `main` at `c042897906ec0dc64420f4bb612911df8293b975`  
**Supabase project:** `apple-trx` (`kvqukqlyzhokwmkyntad`)  
**Project region:** `ap-southeast-2`  
**Project status:** `ACTIVE_HEALTHY`  
**Inspection mode:** Read-only; no production writes or deployments.

## 1. Executive result

| Finding | Result | Evidence / remaining gate |
|---|---|---|
| INT-01 — Exact migration reconciliation | **CLOSED** | All three alternate-version live migration statements match the repository SQL at SQL-token level after ignoring comments and formatting whitespace, while preserving quoted string literals. |
| INT-02 — Production API gateway verification | **PARTIAL** | Production gateway logs prove successful `trx-products` v7 and `trx_list_products` RPC requests. The current `trx-orders` v6 gateway path has no observed request in the inspected log sample; a safe live smoke test is still required. |
| INT-03 — Backup and restore readiness | **BLOCKED** | Backup availability, retention, backup timestamp, and a successful isolated restore were not verifiable through the connected read-only project tools. No restore was attempted. |

**Overall:** Final Supabase Integration Reconciliation is **NOT YET PASS**. INT-01 is closed; INT-02 and INT-03 remain explicit acceptance blockers. Do not mark the repository or production integration fully accepted based on this report.

## 2. INT-01 — Migration reconciliation

### 2.1 Live migration mapping

| Repository migration | Live version | Live migration name |
|---|---|---|
| `20261218134000_trx_order_rate_limits.sql` | `20261218151618` | `trx_order_rate_limits` |
| `20261218134500_commerce_contract_and_catalog_pagination.sql` | `20261218151637` | `commerce_contract_and_catalog_pagination` |
| `20261218135000_trx_products_least_privilege.sql` | `20261218151642` | `trx_products_least_privilege` |

All three live versions and names were returned by Supabase migration history.

### 2.2 SQL comparison method and result

For each mapping, the repository migration file was compared with the SQL statement recorded in `supabase_migrations.schema_migrations.statements`.

The comparison tokenized SQL while:
- ignoring SQL comments and formatting whitespace;
- preserving quoted string literals and quoted identifiers;
- preserving SQL identifiers, operators, punctuation, and statement order;
- parsing the contents of dollar-quoted function bodies rather than treating them as opaque text.

**Result: 3/3 SQL token streams match.** The files are not byte-for-byte identical because the migration history stores reformatted SQL; their SQL tokens and quoted literals match under the comparison above.

This closes the former timestamp/name reconciliation gap without rewriting migration history or replaying any migration.

### 2.3 Live schema/access corroboration

Prior read-only inspection also confirmed:
- `trx_products`, `trx_orders`, and `trx_order_rate_limits` exist with RLS enabled.
- No policies were returned for the inspected commerce tables.
- No table grants to `anon` or `authenticated` were returned for the inspected commerce tables.
- The commerce RPC EXECUTE grants inspected were limited to `service_role` and `postgres`.
- The inspected RPCs use SECURITY INVOKER and an empty `search_path`.

**INT-01 disposition: CLOSED.**

## 3. INT-02 — Production API gateway verification

### 3.1 Deployed function/source reconciliation

Read-only retrieval confirmed:

| Function | Live status | Live version | JWT verification | Repository source comparison |
|---|---|---:|---|---|
| `trx-products` | ACTIVE | 7 | false | `index.ts` content exactly matches `main` |
| `trx-orders` | ACTIVE | 6 | false | `index.ts` content exactly matches `main` |

No deployment was performed during this reconciliation.

### 3.2 Gateway log evidence

Supabase gateway and function logs returned these observations:

- `trx-products` version 7: **2 GET requests returned HTTP 200**, observed between 2026-12-18 15:19:41 and 15:31:31 UTC.
- The downstream `POST /rest/v1/rpc/trx_list_products` path returned **2 HTTP 200** responses in the same verification window.
- Earlier `trx-products` version 5 logs recorded **21 HTTP 500** responses. Function logs identify the cause as a stale PostgREST relationship request to the removed `trx_inventory` table.
- The current v7 successful requests show that the product function's newer path is operating through the production gateway. The old v5 failures are historical evidence and must not be presented as current v7 failures.
- A separate legacy direct REST request also attempted to embed `trx_inventory` from `trx_products` and received HTTP 400. This indicates an older client or integration path may still exist; it is not the current catalog function contract.

### 3.3 Remaining orders gateway test

The inspected function gateway logs contained successful requests for an older `trx-orders` version 4, but did not show a request served by the currently deployed version 6.

Therefore, current `trx-orders` production gateway behavior is **not proven** by the available log sample.

Required safe verification:
1. Send a read-only GET request to the current `trx-orders` endpoint without a guest-session header.
2. Verify the gateway reaches the deployed version 6 handler and returns the expected validation response (`400 INVALID_GUEST_SESSION`).
3. Confirm the test created no order and changed no database rows.
4. Capture the HTTP response and matching gateway/function log evidence.

No order-creation POST request is required or authorized for this smoke test.

**INT-02 disposition: PARTIAL — do not close yet.**

## 4. INT-03 — Backup and restore readiness

### 4.1 Evidence available

The Supabase project was confirmed `ACTIVE_HEALTHY` and PostgreSQL 17. The connected project tools did not expose:
- the project's active backup plan or PITR setting;
- available backup inventory;
- the latest successful backup timestamp;
- backup retention/restore window;
- a downloadable backup artifact;
- a completed restore execution record.

The official Supabase backup guide states that daily backup availability depends on plan, and database backups do not include Storage object contents. This means database recovery alone is not sufficient evidence for full application recovery.

Official references:
- https://supabase.com/docs/guides/platform/backups
- https://supabase.com/docs/guides/local-development/restoring-downloaded-backup

### 4.2 Required evidence to close INT-03

| Gate | Required proof | Current status |
|---|---|---|
| Backup availability | Dashboard/Management API evidence showing backup exists and is successful | NOT VERIFIED |
| Recovery window | Backup timestamp, retention, and PITR/daily-backup configuration recorded | NOT VERIFIED |
| Isolated restore | Restore a selected backup into a separate non-production target or isolated local PostgreSQL environment | NOT RUN |
| Data/schema verification | Compare expected schema, row counts, constraints, indexes, and representative records after restore | NOT RUN |
| Storage recovery | Separate evidence for Storage object backup/recovery; database backup alone does not include object bytes | NOT VERIFIED |
| Application recovery | Confirm Edge Function configuration/secrets and required external integrations can be re-established independently | NOT VERIFIED |

A production restore was deliberately not attempted: it is a potentially destructive recovery operation and may cause downtime or data loss. No separate paid Supabase development branch or project was created.

**INT-03 disposition: BLOCKED — restore evidence is still required.**

## 5. Additional operational observation

The production logs contain historical stale requests to the removed `trx_inventory` relation:
- old `trx-products` version 5 requests failed because that relationship no longer exists;
- a direct REST consumer also requested the removed relation and received HTTP 400.

The current `trx-products` v7 source matches repository `main` and has successful gateway log entries. Before production acceptance, identify and retire any old browser build, cached bundle, scheduled job, or external consumer still querying the legacy relation.

Do not recreate `trx_inventory` merely to satisfy stale clients; the current commerce architecture intentionally removed that table.

## 6. Final acceptance matrix

| Requirement | Status |
|---|---|
| Migration history reconciled against repository SQL | **PASS** |
| Live function source matches repository | **PASS** |
| Current catalog function production gateway evidence | **PASS — limited observed sample** |
| Current orders function production gateway evidence | **PENDING** |
| Backup inventory/retention evidence | **PENDING** |
| Isolated backup restore test | **PENDING** |
| Storage recovery evidence | **PENDING** |

**Final result: NOT READY FOR FINAL ACCEPTANCE.**

The remaining acceptance blockers are:
1. Complete the non-mutating `trx-orders` v6 gateway smoke test and retain its response/log evidence.
2. Obtain backup inventory and retention evidence from the Supabase Dashboard or authorized Management API.
3. Complete a restore drill in an isolated non-production target, including schema/data and Storage recovery checks.

## 7. Explicit non-actions

This reconciliation did not:
- apply or replay migrations;
- execute production DDL or DML;
- create, update, or delete production orders;
- deploy or replace Edge Functions;
- rotate or change secrets;
- change project settings or backup configuration;
- initiate a production restore;
- create a Supabase development branch/project;
- merge any GitHub branch or deploy the application.

