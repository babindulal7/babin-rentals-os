# Notification security consolidated release gate — 2026-12-01

## Scope and ordering
This integration candidate combines #533, #534, #536, #538, #540, #543 plus the final launch hold and digest authorization candidate. Baseline verified CI: ownership 46487140826; digest claims 46549863310. The new head requires its own CI.

Review drafts in this exact order:
1. docs/security/push-rpc-least-privilege-draft.sql
2. docs/security/push-subscription-ownership-draft.sql
3. docs/security/notification-dispatch-claims-draft.sql
4. docs/security/expired-push-device-draft.sql
5. docs/security/morning-digest-access-draft.sql

The five source drafts remain as provenance. The Windows review branch materializes them in 0278 for disposable rehearsal. Historical applied SQL remains immutable.

## Canonical migration generation (approved Windows local checkout, no hosted connection)
1. Ensure the consolidated commit is checked out, working tree clean, and existing package lock unchanged. Run npm ci if necessary.
2. Check local binary version and help: npx --no-install supabase --version; npx --no-install supabase migration new --help.
3. Use npx --no-install supabase migration new notification_security_consolidated. Copy the five drafts in the listed order into the CLI-generated file, with a transaction and provenance comments; reconcile planner and migration ledger. Do not run db push, link, apply or deploy.
4. Once committed, adjust the draft rehearsal tests so they do not reapply already installed definitions; retain real grant and behavior assertions. Run npm run test, check:pglite, check:lifecycle, db:plan:selftest, check:security and build; record exact head and results. Test independent DB connections for claim uniqueness, renewal races, real JWTs and nine roles in approved staging.
5. Independently review source versus staged migrations, permissions and transport; no production rollout until explicit approval.

## Intentional hold
Push sends return 503; no mock success or arbitrary endpoint fetch. Existing registration and preferences stay separate. Do not re-enable until durable event identity is sourced from authoritative booking/return episode, booking-request ID, verified payment ID, or damage finding ID; payload and branch/shift recipient selection must be derived from those authoritative rows. Require encrypted Web Push (VAPID, payload encryption, safe provider origin allowlist and no redirects), versioned recipient snapshot, atomic claims and provider-reconciliation acceptance. No trusted caller may bypass this hold just by setting an environment flag.

Morning digest cross-user RPC is restricted to self or trusted service; active staff only. Company-wide branch filtering, manager manual send branch scope, HTML escaping and provider timeout recovery require independent verification before live sends. Claims are at-most-one automatic attempt, not proof of exactly-once delivery. No automatic claim reset.

No live database, provider call, deployment or merge authorized by this document.

## Local migration generator and HTML safety follow-up

Prior consolidated CI passed at cd15e127 (run 46554476546). The follow-up head needs fresh CI. The renderer now escapes database text and requires both the money-permission boolean and an allowed staff role; unverified footer contact details were removed. Local-only helper: `node scripts/prepare-notification-migration.mjs` previews the draft hash. `node scripts/prepare-notification-migration.mjs --generate` requires a clean checkout and the pinned installed CLI, generates a filename via `supabase migration new`, and fills the five drafts. It never applies the migration. Windows execution, ledger reconciliation and real migration acceptance remain pending.

## Parallel Windows runtime reconciliation

PR #541 at c272bdb2 independently reports 18 passing local gates and handler-level tests. This follow-up adopts its canonical Client enum filter, correct `p_error` argument to record_email_send, sanitized provider errors and explicit audit failure outcome, while retaining the consolidated durable claim, strict date guard, extracted HTML renderer, and push 503 hold. Runtime tests are adapted from #541 to exercise claim success, duplicate, error, missing provider, dry-run, audit failure and held push without network calls. This is a new head: prior CI at 6dc3c474 (46555564580) and #541 local receipts do not verify it. The credential-scanner change from #541 is separate and not imported here. #541 also mentions a local service-only migration 0274 rehearsal; reconcile that exact file with these drafts before generating the canonical migration. Branch-boundary and provider recovery acceptance remain open.

## Backend baseline synchronization

On 2026-12-01, PR #533 advanced to bdc82b74 (CI 46571394766), adding sequential invoice-number and credit-note persistence assertions and correcting the mathematical median of even-sized rental duration samples. The three changed source/test files matched the earlier #533 baseline exactly in #544 before synchronization, so these verified upstream changes are copied without overwriting any intervening local edit. Prior consolidated head fd47f1ac passed CI 46570396668; the synchronized head needs fresh CI. Windows migration rehearsal cba38a53 remains unavailable on GitHub; no competing migration generated. No live database, deploy or merge.

## P0 scope containment follow-up

Prior head b83e3016 passed CI 46596270764. The draft now permits the global digest RPC only from service_role and only for active Owner/Admin recipients. The Edge handler likewise limits manual triggers and recipient queries to Owner/Admin. Other roles are deliberately held rather than guessing per-section scope, and the browser live preview helper returns explicit unavailable; mock previews stay unchanged. This is temporary containment, not implementation of branch-specific/assigned-trip digests. The synthetic role matrix tests service and direct authenticated authorization; actual branch filtering, assigned-trip data, MFA/email policy, and provider acceptance remain blocked. The exact Windows 0274 rehearsal remains unavailable; no canonical migration generated. Do not activate outbound delivery on this basis alone.

## Batch 1 — 2026-12-02

Baseline containment 2585862a passed 46619652844. Imported exact non-overlapping source files from independently passing #532 (login recovery, 46185081801) and #545 (Vitest/coverage upgrade, 46560265459 and 46560265412); their PROGRESS.md is not copied to avoid overwriting progress history. Imported the separate scoped delivery SQL/test/docs at f37d7f0; it is still a review-only candidate, NOT wired to dispatch or canonical migration generation. Added a bounded Resend provider adapter, no redirects, deterministic idempotency key, strict acceptance receipt and conservative pending/uncertain audit on ambiguous outcomes; no automatic retry or claim reset. Provider acceptance is not inbox delivery. Resend documents 24-hour idempotency retention, so durable claims remain authoritative: https://resend.com/changelog/idempotency-keys. All new combined files require new CI. Windows 0274 remains unresolved; no hosted writes. Keep encrypted push and scoped digest activation on hold. Credential scanner Windows changes and migration promotion remain separate to avoid weakening working-tree scan or creating duplicate migration.

## Batch 2 — 2026-12-02

At f97f05a9, run 46860480548 passed 8,492 tests and 826 suites; the sole failed suite was scoped-delivery-digest fixture setup (clients_phone_format). Separate build isolation passed 46860480649. Fix the synthetic clients using unique canonical +97798 numbers (0005 requires format and uniqueness), not relaxed constraints. Transactional send-email follow-up: pure renderer escapes stored text/attribute values, HTTPS-only safe URL guard, rejects malformed POST and unauthorized methods, active-staff sender check, no anon fallback for privileged unsubscribe, sanitized backend/provider errors, no redirects and bounded timeout, genuine provider ID required for sent, uncertain acceptance recorded pending, and explicit audit failure. No general transactional idempotency or branch authorization claim; per-template recipient/branch permissions and unsubscribe gateway compatibility remain release blockers. Scoped delivery candidate is not active. #531 disposable 78-test receipt 46195606065 applies only to its existing test branch; main lacks the test file and its supporting disposable fixtures, so do not copy a standalone spec or alter CI triggers. Windows #496 hosted role acceptance and migration 0274 reconciliation remain blocked. New head needs full CI and mocked transactional handler acceptance before release.

## Batch 2 follow-up — client and handler truthfulness

Baseline fixture correction 18a2554e passed full CI 46861628485. The concurrent fixture uses unique canonical +97797 numbers. The frontend live email client previously defaulted missing response fields to success/sent; it now requires explicit true, sent and nonempty audit receipt, otherwise fails or returns pending/unconfirmed without retry. Added fake-transport handler tests and live-client mocked tests covering unauthorized/inactive roles, malformed requests, method restrictions, recipient binding, missing provider, accepted receipt, refusal, audit failure, and ambiguous transport/response outcomes. No provider calls. The transactional candidate needs CI on its exact combined head. Per-template/branch permissions, durable transactional claim and recovery, hosted acceptance and migration reconciliation remain blocked.

## Consolidated multi-workstream batch

Includes transactional email security and receipt tests from a455522e, legacy report numeric validation and safe aggregate totals, inventory damage lookup linearization (same eligibility rules), and fail-closed sync status when the outbox cannot be read or IndexedDB is unavailable. Changed the sync success copy to accurately describe recent records, not all database records. Added behavioral regression tests. No approved rental pricing, close gates or migration history changed. Existing #531 disposable browser evidence applies to its own branch; Windows #496 hosted acceptance, canonical migration reconciliation, full transactional branch/template authorization and encrypted push transport remain unverified. No hosted writes, external sends or deploy. Fresh exact-head CI required.

## Windows canonical candidate — 2026-12-02

The Windows review branch preserves the independently reserved 0274 bytes and makes the five-draft ordered candidate available as `supabase/migrations/0278_notification_security_consolidated.sql`. The installed lockfile Supabase CLI 2.114.0 created an empty local migration file. The repository ledger number replaced the temporary timestamp. `node scripts/prepare-notification-migration.mjs` and the file have the same SHA-256 `82c9deb6a5dad1dde441f73c2449387015bc0ae9684be28e88f1c7fea240a3f5`.

The canonical rehearsal loads migration files once. The separately scoped delivery candidate still has its own draft-only test. Both email handlers require effective active staff. Device registration refuses a marked account and the subscription view and unregister function use effective staff identity. Global digest recipients remain eligible active Owner and Admin only. The push dispatch hold remains in force. Separate migration 0279 adds requester branch checks for booking and explicit-recipient sends. Hosted and template acceptance remain open. Neither migration was applied outside disposable verification.
