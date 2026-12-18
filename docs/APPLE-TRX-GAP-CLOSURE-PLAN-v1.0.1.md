# Apple TRX GAP Closure Plan v1.0.1

**Status:** Approved for implementation by the user's execution request  
**Repository:** `applestoree/apple-trx`  
**Target branch:** `fix/apple-trx-gap-closure-v1.0` (existing branch; do not create another branch)  
**Starting HEAD:** `39d2a3b9da2af152895c19d21f4f952edbec8d94`  
**Scope:** Final Review findings FR-01 through FR-03 only

## 1. Objective

Close the three findings from Final Review v1.0, validate the resulting branch with GitHub Actions, and perform another evidence-based Final Review.

## 2. Non-negotiable constraints

- Commit only to the existing branch `fix/apple-trx-gap-closure-v1.0`.
- Do not create a replacement branch.
- Do not merge or change `main`.
- Do not merge, approve, close, or change PR #4.
- Do not deploy Edge Functions or frontend artifacts.
- Do not apply or change live migrations or execute production SQL mutations.
- Do not change production secrets, environment variables, feature flags, or production data.
- Supabase live access, if needed, is read-only. FR-01 through FR-03 do not require live access.

## 3. Work packages

### FR-01 — Strict Supabase URL host validation

- Extract environment parsing into a pure, independently testable module.
- Accept HTTPS URLs whose hostname is a subdomain of `supabase.co` (for example, `<project-ref>.supabase.co`).
- Permit HTTP/HTTPS localhost and 127.0.0.1 for local development only.
- Reject arbitrary public hosts, suffix lookalikes, credentials, paths other than `/`, query strings, and fragments.
- Preserve current public-key validation: modern `sb_publishable_` or legacy JWT role `anon`; reject secret/service-role keys.
- Keep the Supabase client initialized only after successful validation.

### FR-02 — Automated environment validation tests

- Add isolated Deno tests for missing variables, malformed URLs, non-HTTPS public URLs, allowed Supabase project URLs, local development URLs, malicious lookalike hosts, credentials/path/query/fragment, missing keys, modern publishable keys, legacy anon JWTs, secret keys, and service-role JWTs.
- Add the test command to the existing CI validation job.
- Keep tests independent of live Supabase credentials and network access.

### FR-03 — Report and evidence synchronization

- Update GAP Closure Report v1.0 to reference the actual final branch HEAD and latest successful CI run.
- Add a Final Review v1.0.1 report recording findings, exact evidence, residual limitations, and acceptance decision.
- Ensure documentation clearly separates repository acceptance from production rollout gates.

## 4. Execution sequence

1. Record this plan on the existing target branch.
2. Implement FR-01 and FR-02.
3. Add the isolated test suite and CI invocation.
4. Update the GAP Closure Report and create the v1.0.1 Final Review report.
5. Push commits only to the existing branch through GitHub repository operations.
6. Wait for CI triggered by the final code commit; inspect each job and failed step, if any.
7. Re-read final branch HEAD, compare with main, inspect changed files, and perform Final Review.
8. If CI fails, fix only FR-01 to FR-03 scope on the same branch and rerun.

## 5. Acceptance criteria

- Public production URLs are restricted to HTTPS Supabase project subdomains.
- Localhost/127.0.0.1 remains usable for local development.
- URL parsing rejects host suffix spoofing and unsafe URL components.
- Public key validation rejects secret/service-role keys and malformed credentials.
- All environment tests pass in CI.
- Existing typecheck, build, lint, Deno checks, dependency audit, and commerce regression checks pass.
- Report SHA and CI run evidence match the final code branch head.
- No new unresolved critical/high issue is introduced.
- All changes remain on the existing target branch.

## 6. Explicitly deferred

- Exact SQL equivalence of alternate live migration version IDs.
- Production Supabase API gateway E2E.
- Production backup/restore verification.
- PR #4 owner acceptance.
- Any production rollout or release activity.

These are outside FR-01 through FR-03 and remain separate approval gates.
