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



## 8. Follow-up verification — 2026-12-19

This addendum records the follow-up requested after the initial reconciliation. It clarifies which checks were actually executable with the connected access.

### 8.1 trx-orders v6 GET handler review

The live deployed function was retrieved again and confirmed ACTIVE, version 6, verify_jwt=false. Its source contains a dedicated GET handler. GET validates x-guest-session-id as a UUID and returns 400 INVALID_GUEST_SESSION before creating a database client if the header is missing or invalid. With a valid guest session, GET only performs SELECT queries against trx_orders. The order-creation RPC and rate-limit consumption are reached only through the separate POST handler.

This is source-level evidence that a headerless GET is non-mutating.

**The live HTTP GET itself was NOT executed.** The connected Supabase tools expose function source and logs but no Edge Function invocation/HTTP request action. The available browser tool is read-only tab inspection, and web retrieval could not access the function endpoint. No substitute POST or order-creation request was sent. Therefore the production gateway smoke test remains NOT EXECUTED, and INT-02 remains PARTIAL.

Authorized HTTP client request:

```http
GET https://kvqukqlyzhokwmkyntad.supabase.co/functions/v1/trx-orders
apikey: <publishable-or-anon-key>
```

Do not include x-guest-session-id. Expected result is HTTP 400 with JSON error code INVALID_GUEST_SESSION. Capture response headers/body and matching version-6 gateway/function log. Then compare order counts/rows before and after using read-only SQL. Do not send POST.

### 8.2 Backup plan and evidence availability

Live organization metadata returned plan free (tier_free). Supabase's current official Database Backups guide states that automatic daily backups are provided for Pro, Team, and Enterprise projects; it recommends Free projects regularly export data with supabase db dump and maintain off-site backups. The Production Checklist also states database backups are not available for download on Free Plan projects.

Consequently, there is no basis to claim that this project has a Supabase-managed daily backup inventory or retention window. ACTIVE_HEALTHY does not prove a backup exists.

Official documentation:
- https://supabase.com/docs/guides/platform/backups
- https://supabase.com/docs/guides/deployment/going-into-prod

INT-03 backup gate remains BLOCKED pending a successful manual logical export (or another independently verifiable backup artifact), with timestamp, checksum, storage location, and secure access evidence. Storage object bytes must be exported separately; the database dump alone does not contain Storage object contents.

### 8.3 Isolated restore drill feasibility

No backup artifact is available in the connected context, and no PostgreSQL client, pg_restore, Supabase CLI, or Docker runtime is installed in the execution environment. The connected Supabase tools do not provide a backup-download or restore-to-new-target operation. The only exposed project restore action targets a project by ID and is not safe to invoke against production.

No isolated target was created: the standing constraint against paid Supabase development branches remains in force, and a new Supabase project could incur cost and requires explicit target/cost approval. No production restore was attempted.

**Restore drill status: NOT RUN.** Required inputs are a verified manual database dump, a separate Storage object export, and an approved isolated local PostgreSQL/Supabase target. The drill should restore schema/data, validate migrations/constraints/indexes/representative records, restore Storage objects and metadata, and record timings plus recovery gaps. It must not point at production.

### 8.4 Updated dispositions

| Item | Updated disposition |
|---|---|
| INT-01 migration reconciliation | CLOSED |
| INT-02 current trx-orders v6 live GET smoke test | PARTIAL — source reviewed; HTTP invocation unavailable and not executed |
| INT-03 backup evidence | BLOCKED — organization is Free tier; automatic daily backup inventory cannot be assumed; manual export required |
| INT-03 isolated restore drill | BLOCKED — no verified backup artifact or isolated restore runtime/target |

**Overall remains NOT READY FOR FINAL ACCEPTANCE.** No production database writes, order creation, deployments, secret/config changes, restore operations, paid branch/project creation, or merges were performed during this follow-up.


## 9. Restore-drill execution attempt — 2026-12-19 02:52 +08:00

### 9.1 Artifact and runtime preflight

The requested local restore drill was attempted as a readiness/preflight task. The active execution environment was checked before any restore operation:

| Check | Observed result |
|---|---|
| Mounted working directory `/mnt/data` | Empty; no database dump or Storage export present |
| `psql` | Not installed / not on PATH |
| `pg_restore` | Not installed / not on PATH |
| `postgres` server binary | Not installed / not on PATH |
| `docker` | Not installed / not on PATH |
| `podman` | Not installed / not on PATH |
| `supabase` CLI | Not installed / not on PATH |
| Verified database backup artifact | Not available in the active execution context |
| Verified Storage object export | Not available in the active execution context |

The connected Postman tools available in this session expose collection/environment/monitor management but no direct one-shot HTTP request execution action. Therefore they cannot be represented as having produced the required live `trx-orders` GET response. No HTTP request was sent during this attempt.

### 9.2 Restore execution and measured outcome

**Restore drill: NOT RUN — BLOCKED AT PREFLIGHT.**

No PostgreSQL instance was started, no SQL dump was restored, no Storage object was uploaded, and no source or target database was modified. Consequently, there are no valid restore timings, row-count comparisons, schema-diff results, object-count comparisons, or checksum results to report. Reporting numerical restore results in this state would be fabricated.

| Validation | Result | Measurement |
|---|---|---|
| Restore schema | NOT RUN | No SQL artifact / PostgreSQL runtime |
| Restore data | NOT RUN | No SQL artifact / PostgreSQL runtime |
| Validate migration history | NOT RUN | No restored target |
| Compare tables, columns, constraints, indexes | NOT RUN | No restored target |
| Compare representative rows / row counts | NOT RUN | No restored target |
| Restore Storage object bytes | NOT RUN | No Storage export |
| Verify Storage object metadata/content types | NOT RUN | No Storage export or restored target |
| End-to-end recovery timing | NOT MEASURED | Restore did not start |

### 9.3 Required inputs to resume

Provide the following artifacts in this conversation so the drill can run in a genuinely isolated local environment:

1. Database logical exports: roles, schema, and data dumps, plus a manifest with export timestamp and SHA-256 checksums.
2. Storage bucket inventory and object export, including a separate record of bucket/object metadata needed for recovery.
3. The exact HTTP GET response (status, headers, body) for the headerless `trx-orders` v6 request, if that test has been run externally. Do not include API keys or other secrets.

Once these inputs are present, the next run must first verify checksums and dump compatibility, then provision only an isolated local PostgreSQL target, restore schema and data, run structural/data checks, and restore Storage into an isolated destination. Production must not be used as either source for restore writes or target.

**Updated disposition:** INT-03 remains BLOCKED; isolated restore drill remains NOT RUN. Overall result remains **NOT READY FOR FINAL ACCEPTANCE**. This addendum records a failed preflight, not a restore success. No merge, deployment, production database write, production order creation, or production restore was performed.


## 10. INT-02 production gateway smoke-test evidence — 2026-12-19

### 10.1 Execution method

A temporary, branch-scoped GitHub Actions workflow executed a single non-mutating HTTP method against the deployed \`trx-orders\` endpoint. The request used GET only and intentionally omitted \`x-guest-session-id\`, \`Authorization\`, and \`apikey\` headers. No POST request or order-creation payload was sent.

The workflow was restricted to the reconciliation branch and the smoke-test workflow file path. It did not run against or modify the production repository's application code or Supabase configuration.

### 10.2 HTTP response

Two independent executions completed successfully:

| Evidence | Result |
|---|---|
| GitHub Actions PR run | \`50369467383\` — completed, success |
| GitHub Actions push run | \`50369488315\` — completed, success |
| HTTP method | GET |
| Guest-session header | Omitted |
| Authorization / API key headers | Omitted |
| HTTP status | **400** |
| JSON error code | **INVALID_GUEST_SESSION** |
| Response | \`success=false\`; no data; expected validation error |

The first run's captured response was:

\`\`\`json
{"success":false,"data":null,"meta":{},"error":{"code":"INVALID_GUEST_SESSION","message":"A valid guest session is required to access orders."}}
\`\`\`

### 10.3 Supabase gateway/function log correlation

Supabase logs were queried for the test execution window (2026-12-18 19:16:00–19:17:00 UTC). They returned two matching gateway records:

| UTC timestamp | Method | HTTP | Function version | Deployment |
|---|---|---:|---:|---|
| 2026-12-18 19:16:21.263 | GET | 400 | **6** | \`trx-orders\` v6 |
| 2026-12-18 19:16:26.625 | GET | 400 | **6** | \`trx-orders\` v6 |

Both records use function ID \`53f4f2a4-9182-4730-879e-3a76ac1756cf\` and deployment ID ending in \`_6\`. The corresponding function logs show successful boot events for version 6 with matching request IDs.

### 10.4 Non-mutation verification

The live version-6 handler was compared byte-for-byte with repository \`main\` source immediately before the smoke test (9,921 characters in each; exact string equality). In the handler, GET validates the guest-session UUID and returns \`400 INVALID_GUEST_SESSION\` before \`getAdminClient()\` is called. The test omitted the guest-session header, so execution returned at this validation branch before any database client or query was created.

No POST was sent, no order was created, and no production database write or configuration change was performed.

### 10.5 Disposition

**INT-02: CLOSED.** The live HTTP gateway response, deployed function version, matching logs, and source-level early-return path now provide the required evidence for the headerless GET behavior.

The test harness was temporary and is not intended to become a permanent production smoke-test dependency. Its captured workflow and gateway evidence are retained in this reconciliation record.

---

## 11. Updated reconciliation disposition

| Item | Updated disposition |
|---|---|
| INT-01 migration reconciliation | CLOSED |
| INT-02 \`trx-orders\` v6 gateway smoke test | **CLOSED — live HTTP and matching version-6 logs verified** |
| INT-03 backup evidence | BLOCKED — no downloadable managed backup inventory or verified manual dump artifact |
| INT-03 isolated restore drill | BLOCKED — requires a verified database dump, Storage object export, and isolated restore runtime |

**Overall remains NOT READY FOR FINAL ACCEPTANCE.** INT-03 remains the outstanding acceptance blocker. No merge, deployment, production database write, order creation, production restore, paid Supabase branch/project creation, or production configuration change was performed.


## 12. INT-03 backup acquisition — current inventory and remaining export gate

### 12.1 Organization and platform backup availability

The current organization metadata was rechecked:
- Organization: \`applestore malaysia\`
- Plan: \`free\` (\`tier_free\`)
- Project: \`apple-trx\`, PostgreSQL \`17.12.0.002\`, region \`ap-southeast-2\`, status \`ACTIVE_HEALTHY\`.

Supabase's current Database Backups documentation states that automatic daily backups are provided for Pro, Team, and Enterprise projects. Free-tier projects are advised to create regular logical exports with the Supabase CLI and keep off-site copies.

No downloadable managed backup inventory, backup artifact, or restore-point timestamp was exposed by the connected project tools. No automatic daily backup or recovery window is claimed.

Official references:
- https://supabase.com/docs/guides/platform/backups
- https://supabase.com/docs/reference/cli/supabase-db-dump
- https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore

### 12.2 Live database inventory captured read-only

The connected read-only database tools returned the following inventory:

| Inventory | Observed |
|---|---:|
| PostgreSQL major version | 17 |
| Database migrations | 28 |
| Installed extensions | 7 |
| Tables across inspected schemas | 66 |
| Tables in \`public\` | 13 |
| Active Edge Functions | 8 |

The 7 installed extensions were \`pg_cron\`, \`pgcrypto\`, \`uuid-ossp\`, \`supabase_vault\`, \`pg_net\`, \`pg_stat_statements\`, and \`plpgsql\`.

This is a metadata inventory, not a database backup. Estimated table row statistics are not used as restore acceptance counts.

### 12.3 Storage inventory captured read-only

A read-only query of \`storage.buckets\` and \`storage.objects\` returned:

| Bucket | Visibility | Objects | Recorded bytes |
|---|---|---:|---:|
| \`images\` | public | 1 | 192,072 |
| \`whatsapp-media\` | private | 3 | 301,975 |
| **Total** | 2 buckets | **4** | **494,047** |

Bucket configuration and object metadata are stored in the database, but object bytes are stored separately. The available connected Supabase tools do not expose a bulk object download/export operation. No object bytes were downloaded and no content checksum was calculated.

Official reference: https://supabase.com/docs/guides/storage/management/download-objects

### 12.4 Manual export constraints

The current Supabase CLI reference states that \`supabase db dump\` runs \`pg_dump\` with Supabase-specific exclusions, including managed schemas such as \`auth\`, \`storage\`, and extension-created schemas. The default dump also omits data and custom roles unless the corresponding flags are supplied.

The documented export sequence for the application database is:

\`\`\`bash
supabase db dump --db-url "$DATABASE_URL" -f roles.sql --role-only
supabase db dump --db-url "$DATABASE_URL" -f schema.sql
supabase db dump --db-url "$DATABASE_URL" -f data.sql --use-copy --data-only
\`\`\`

This export alone must not be represented as a complete backup of the managed Supabase project. Managed schemas, Storage object bytes, project settings, Edge Function configuration/source, and secrets require separate recovery handling. Do not use a raw unfiltered dump as a substitute for the Supabase CLI without reviewing the managed-schema and privilege implications.

### 12.5 Current blocker and safe continuation path

The connected session does not expose the database password/connection credential, a backup-download operation, a Storage bulk-download operation, or a local PostgreSQL/Docker runtime. The GitHub Actions runner is available for CI and isolated PostgreSQL tests, but production database exports must not be routed into public repository commits or public workflow artifacts.

Required secure inputs to continue:
1. A verified database export package created outside the public repository, including roles, schema, data, export timestamp, and SHA-256 manifest.
2. A separate Storage export containing all 4 object bytes plus bucket/object metadata and per-object checksums.
3. A recovery manifest describing any managed-schema exclusions, extensions, Edge Function source/configuration, and secret re-provisioning requirements. Secret values must not be committed to Git or uploaded in plaintext.

Once the artifacts are supplied through a secure channel, they can be checksum-verified and restored into an isolated PostgreSQL 17 target using an ephemeral GitHub Actions runner or another local isolated runtime. The production project will not be used as a restore target.

**INT-03 disposition: PARTIAL INVENTORY COMPLETE / BACKUP EXPORT BLOCKED.** No database dump, Storage object export, isolated restore, or production change has been performed.


## 13. Roadmap execution trace — 2026-12-19

| Phase | Result | Evidence |
|---|---|---|
| Phase 0 — Repository/environment re-audit | COMPLETE | PR #5 open; base \`main\`; branch unchanged except reconciliation documentation; CI workflow inventory and Supabase project/tool inventory rechecked |
| Phase 1 — INT-02 gateway verification | COMPLETE | Two headerless GET requests returned HTTP 400 / \`INVALID_GUEST_SESSION\`; both correlated to deployed \`trx-orders\` v6 logs |
| Phase 2 — Backup acquisition | PARTIAL / BLOCKED | Database schema, migrations, extensions, and Storage inventory captured read-only; no export credential or downloadable backup/object operation available |
| Phase 3 — Isolated restore drill | NOT STARTED | Requires verified export package before restore |
| Phase 4 — GAP closure | IN PROGRESS | INT-02 closed; INT-03 export blocker documented |
| Phase 5 — CI and Final Review | IN PROGRESS | CI run \`50369733918\` passed for preceding branch commit \`0bb6a8e2c718028ced43146bf2c61553a1a83f8a\`; a new run is required for this final documentation commit |
| Phase 6 — Acceptance decision | NOT STARTED | INT-03 remains open |

The temporary INT-02 workflow was deleted after its two successful executions. The final PR file set contains only the reconciliation report; the temporary test workflow is not retained in the repository tree.

No merge, deployment, production DDL/DML, order creation, secret/configuration change, production restore, paid Supabase branch/project creation, or production backup restore was performed.


## 14. Backup toolkit prepared — 2026-12-19

To reduce the remaining manual work, a reusable private-export toolkit was added to this audit branch:

| File | Purpose |
|---|---|
| \`scripts/backup/export-database.sh\` | Export roles, schema, and data using the Supabase CLI |
| \`scripts/backup/export-storage.mjs\` | Enumerate buckets and nested objects, download object bytes, and write per-object SHA-256 metadata |
| \`scripts/backup/verify-storage.mjs\` | Verify every downloaded object against the Storage manifest |
| \`scripts/backup/README.md\` | Requirements, environment variables, execution, verification, and security boundaries |
| \`.github/workflows/backup-toolkit-check.yml\` | Static validation only; does not access production or require secrets |
| \`.gitignore\` | Excludes \`private-backups/\` and \`backups/\` from Git |

The scripts do not embed credentials and do not upload backup content to GitHub, CI artifacts, or another Supabase project. Local backup directories use restrictive permissions. The Storage export aborts on listing, download, or file-write errors instead of silently treating a partial export as complete.

### Toolkit validation status

The static validation workflow is configured to run shell syntax validation, Node.js syntax checks, and ESLint on the backup scripts. Its result must be confirmed from the workflow run before the toolkit is marked CI-validated.

### Why no backup files are attached to this PR

The source repository is public. Database exports and Storage object bytes may contain customer/order information and private WhatsApp media; committing them or uploading them as public workflow artifacts would be unsafe.

The connected Supabase integration exposes read-only SQL and project metadata, but it does not expose the source database connection password or a bulk Storage download operation. The browser Dashboard context is also not available in this execution session. The publishable API key is not sufficient to export private Storage objects or bypass database access controls.

Consequently, the scripts are prepared, but no source database dump or Storage object bytes have been acquired in this session. The scripts require credentials to be supplied securely in a private execution environment. Do not add those credentials to this public repository or its workflow secrets unless a separately reviewed private artifact destination and access policy are established.

**INT-03 remains PARTIAL / BLOCKED.** Toolkit preparation is not evidence of a completed backup. Isolated restore remains unstarted until actual export artifacts pass checksum and completeness verification.
