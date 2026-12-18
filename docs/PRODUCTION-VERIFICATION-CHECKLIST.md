# Production Verification Checklist — Apple TRX Commerce

**Status:** Readiness checklist only — production rollout is not authorized  
**Supabase project:** `kvqukqlyzhokwmkyntad`

This checklist distinguishes already observed evidence from checks that must be repeated or completed under a separately approved production rollout.

## 1. Repository and release identity

- [ ] Confirm PR #4 acceptance decision and reviewed head commit.
- [ ] Confirm the exact release commit and branch.
- [ ] Confirm required GitHub Actions checks pass for that exact commit.
- [ ] Confirm environment configuration uses `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
- [ ] Confirm `VITE_TRX_ORDERS_ATOMIC_ENABLED=false` remains the default until separate approval.
- [ ] Confirm no frontend service-role or secret key is present.

## 2. Migration reconciliation

- [x] Read live migration history.
- [x] Identify the three forward migration names under alternate live timestamps.
- [x] Confirm expected commerce tables and key columns exist.
- [x] Confirm RLS and selected privilege/RPC execute controls.
- [ ] Prove exact SQL equivalence between repository migration files and the SQL recorded/applied under live version IDs.
- [ ] Re-check migration history immediately before any separately approved rollout.
- [ ] Confirm backup/recovery point and restore procedure.

Do not reapply migrations because their timestamps differ. Do not mutate migration history.

## 3. Edge Function reconciliation

Read-only snapshot on 2026-12-19:

| Function | Live version | Status | verify_jwt | Source comparison |
|---|---:|---|---:|---|
| `trx-products` | 7 | ACTIVE | false | Source identical to repository main |
| `trx-orders` | 6 | ACTIVE | false | index.ts and rateLimit.ts identical to repository main |

Before a future rollout:

- [ ] Re-check function version and status.
- [ ] Re-check deployed source and exact release commit.
- [ ] Verify required server-side secrets exist without exposing their values.
- [ ] Verify guest endpoint input validation and rate limiting.
- [ ] Verify guest-session-scoped order reads.
- [ ] Verify catalog pagination and detail contract.
- [ ] Verify CORS and platform-provided client IP behavior.
- [ ] Use an approved non-customer test strategy only.

## 4. Database security

- [x] RLS enabled on commerce tables at inspection.
- [x] No public policies returned for commerce tables at inspection.
- [x] Inspected anon/authenticated privilege checks deny direct commerce table access.
- [x] Service-role RPC execution is available for the three inspected commerce RPCs.
- [x] Inspected RPCs are SECURITY INVOKER with empty search_path.
- [ ] Repeat checks immediately before any rollout.
- [ ] Verify all grants, including non-SELECT privileges and inherited PUBLIC grants, against the exact live role graph.

## 5. Checkout behavior

- [x] Isolated checkout browser E2E passed in GitHub Actions run #168.
- [x] Isolated SQL/concurrency regression passed in run #168.
- [ ] Verify actual production Supabase API gateway/PostgREST behavior in a separately approved controlled test.
- [ ] Verify idempotent retry after network interruption using a non-customer test identity.
- [ ] Verify rate-limit allow, deny, and fail-closed paths against the approved environment.
- [ ] Verify no stock validation, reservation, or decrement is introduced.
- [ ] Confirm no payment collection is represented as complete when payment is manual.

## 6. Production approval gate

No production operation may begin until the owner explicitly approves a separate rollout plan. This checklist does not authorize SQL, deployments, secrets changes, environment changes, feature-flag changes, or customer orders.
