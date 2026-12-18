# Apple TRX GAP Closure Plan v1.0

**Status:** Approved for repository-only implementation  
**Repository:** `applestoree/apple-trx`  
**Implementation branch:** `fix/apple-trx-gap-closure-v1.0`  
**Baseline:** `main` at `c042897906ec0dc64420f4bb612911df8293b975`  
**Supabase project:** `kvqukqlyzhokwmkyntad`  
**Approval:** User approval recorded on 2026-12-19

## 1. Objective

Resolve GAP-01 through GAP-05 from the Apple TRX repository audit while preserving the existing commerce architecture and limiting all implementation to a separate Git branch.

## 2. Approved constraints

- All implementation commits target `fix/apple-trx-gap-closure-v1.0`.
- Do not merge this branch into `main`.
- Do not merge, close, convert, or otherwise mutate PR #4 as part of this work.
- Do not deploy or update any Supabase Edge Function.
- Do not apply, alter, or replay any live Supabase migration.
- Do not change production secrets or environment variables.
- Do not create production orders or mutate production data.
- Live Supabase inspection is read-only.
- Production rollout requires a separate explicit approval.

## 3. Required work packages

### GAP-01 — PR #4 acceptance review

- Inspect PR metadata, all changed files, review submissions, review threads, and CI evidence.
- Review checkout UI, order API, idempotency, HTTP handler, isolated PostgreSQL tests, and browser E2E.
- Record findings and an evidence-based review outcome.
- Preserve PR #4 as a Draft and leave it unmerged.

### GAP-02 — Live migration reconciliation

- Read live migration history.
- Compare migration names and versions with repository migration filenames.
- Inspect live commerce tables, RLS, grants, policies, RPC signatures, security mode, and search_path.
- Do not assume timestamp mismatch means a migration is missing.
- Record unresolved exact-SQL equivalence checks as production gates.

### GAP-03 — Documentation consistency

- Correct the PR #3 merged status.
- Correct migration status statements.
- Align Commerce Orders and Production Rollout documentation with verified live evidence.
- Add reconciliation, PR review, and production verification documents.

### GAP-04 — Environment configuration

- Make Supabase URL and publishable key explicit Vite environment inputs.
- Remove hardcoded project credentials from the frontend source.
- Reject missing/invalid URL configuration.
- Reject Supabase secret/service-role key prefixes in frontend configuration.
- Complete `.env.example` and local setup documentation.
- Keep the checkout feature flag false by default.

### GAP-05 — Production verification readiness

- Record live Edge Function versions and verification settings.
- Compare deployed Edge Function source with repository source.
- Publish a production verification checklist.
- Distinguish CI evidence, live read-only evidence, and checks that still require separate rollout authorization.

## 4. Branch and execution order

1. Audit current repository and connected project.
2. Create the implementation branch from the recorded main baseline.
3. Complete PR #4 review.
4. Complete read-only migration reconciliation.
5. Correct environment configuration.
6. Correct and add documentation.
7. Run repository validation.
8. Perform final branch review and publish the closure report.

## 5. Acceptance criteria

- Each GAP has a documented outcome and supporting evidence.
- No critical/high unresolved repository defect is introduced.
- Typecheck, build, lint, and relevant automated tests pass where executable.
- Environment configuration has no hardcoded Supabase project URL/key fallback.
- Documentation contains no known false statement about PR #3 or the observed migration history.
- Production verification checklist clearly identifies all unverified or approval-gated work.
- All changes remain on the implementation branch.

## 6. Production boundary

The plan authorizes repository changes and read-only inspection only. It does not authorize production rollout, live SQL, Edge Function deployment, secrets/environment mutation, real customer orders, or merge to `main`.
