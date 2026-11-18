# T1-17 — Security review findings (local, 18 November 2026)

**Status: NEEDS WORK.** The enrollment and reset findings below apply to this T1-17 worktree at `335de817`; the newer local `main` at `44300a17` does not contain that enrollment migration or reset function. This is a source review, not staging acceptance. The card's design review remains required before further implementation. No factor, credential, database or third-party resource was changed.

## High — enrollment metadata can report an unverified factor

`supabase/migrations/0221_two_step_sign_in.sql:169` grants authenticated users a security-definer `record_mfa_enrollment`. It verifies the caller's role and the syntax of `p_factor_id` but does not prove that the ID belongs to the caller or represents a verified TOTP factor in Auth. It then upserts that ID and logs `MFA enrolled` as success. `src/lib/queries/mfa.ts` presents the row as the staff member's enrollment state. A password-only money-role session can therefore submit a fabricated identifier and appear enrolled; an existing recorded identifier can also be overwritten. This is not evidence that the separate `auth_can_view_money()` AAL2/freshness gate can be bypassed; it is an integrity failure in rollout readiness and recovery data.

`supabase/functions/reset-staff-mfa/index.ts:67` considers the requested factor absent when it cannot find that ID and returns success after updating matching metadata, without checking whether a different verified factor remains. With incorrect metadata, staff can be told a reset succeeded while the actual factor is still present. The update also does not verify that a metadata row matched. The audit record is written as `Pending` before the Auth call; no terminal success or failure event is recorded in this function, so the audit does not itself establish the outcome.

## High — factor reset checks AAL2 but not the 30-day freshness rule

The reset Edge Function checks a verified JWT's `aal` but does not check the timestamped TOTP `amr` used by `auth_has_fresh_mfa()` in migration 0221. If Auth issues a valid AAL2 token whose last TOTP assertion is older than 30 days, the database gate rejects money operations while the reset function would still authorize an otherwise eligible Owner/Admin. Validate the actual staging token and refresh behavior; do not assume token issuance eliminates this mismatch.

## Required remediation after the design review

- Apply one consistent, verified freshness rule to the privileged reset endpoint and the database, with tests for stale, absent, malformed, future and fresh TOTP claims.
- Bind enrollment status to the authenticated user's actual verified Auth factor through a trusted server-side check; do not accept the client-provided identifier as evidence. Prevent an AAL1 caller from manufacturing or overwriting the roster's verified state. Preserve existing money-read/write fail-closed enforcement.
- Distinguish a retry of a previously completed reset from a request naming a nonexistent or mismatched factor. Verify the intended factor's state and authoritative metadata, record a terminal audited outcome without losing retry idempotency, and avoid reporting a reset of the account when a different verified factor remains. Define behavior for multiple factors and partial Auth/database failure in the reviewed design.
- Add tests for fabricated/wrong-user/unverified factor IDs, AAL1 metadata tampering, a wrong reset ID with a real factor present, no matching metadata, successful reset, duplicate retry and failure between Auth deletion and metadata/audit update. Exercise actual Auth enrollment and reset on isolated staging after local gates pass.

## Other known release blockers

Migration `0221_two_step_sign_in.sql` collides with T2-17’s `0221_guard_unit_identity_edits.sql` on the local Track 3 integration branch and must be reconciled after prerequisite merges, without applying anything to live Supabase. Existing progress records a failing `check:security`, incomplete ordered gates, unreviewed design, and missing staging and responsive acceptance. Do not report the card complete from this source review.

## Newer local main — partial boundary only (19 November)

Local main contains `c7332389` (PR #203), which adds `src/lib/mfaBoundary.ts`, its unit tests, and an ADR; it does not ship the database policy, real TOTP enrolment, or factor-reset function from this older branch. Therefore the findings above must not be presented as vulnerabilities in code deployed from that main commit. The card remains incomplete even though a partial PR is merged.

The new helper accepts a caller-supplied `trustedDeviceUntilUtc` and can allow an `aal1` context when the policy is armed. The card explicitly requires armed money reads/writes to require an `aal2` database session. This helper is not currently referenced outside its own tests; it is not evidence of a live bypass. It must not become an authorization boundary without server-verified trust and the required Postgres AAL2 enforcement. Its default policy is off, and staging enrollment, expiry, new-device, factor reset and database authorization are still unverified. Review the ADR and reconcile the two approaches before implementing or merging the older branch.
