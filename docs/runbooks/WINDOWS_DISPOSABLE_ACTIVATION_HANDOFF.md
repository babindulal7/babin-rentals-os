# Windows disposable acceptance — activation handoff

Status: HOLD. Author-prepared, not independent approval. No production, hosted staging, deployment, merge, or paid service authorization.

## Evidence
- Windows 48558936048 / 149196105166: 87/87 tests, 280/280 migration identities, 15/15 intended static profile changes. No SQL executed.
- Mac 48553957863 / 149178043113: all three fresh in-memory PGlite behavior suites, 17/17 role checks, double-booking and finance tests passed.
- Windows Docker recovery attempt 48545149929 / 149190074913: ports free; disk C 10.99 GiB, D 117.23 GiB; both native and Node engine probes failed with empty output and Docker Desktop unable to start.
- The migration executor is review-only with no native default command runner. It pins exact local DB identity, validates the approved 280-entry plan and source blobs, refuses unreviewed seed inputs, stops at first failure, revokes temporary historical grants when ownership still holds and quarantines on ambiguous ownership. New tests pending.

## Seed privacy decision and dependencies
The existing November 17 review of 0012 describes staff contacts and financial identifiers of unverified provenance; the checked-in create-synthetic-staging-0012.mjs prepares a non-deployable redacted candidate. It is not approval of a replacement. The generated 0047 uses sample and algorithmically generated contacts, but deliverable-looking domains and phone strings, and does not establish full synthetic provenance.

Latest read-only scan: 0012 has 6 distinct non-reserved email patterns and 6 phone patterns; 0047 has 44 and 40. These are pattern counts, not customer counts. Five further migrations have contact overlap: 0060 and 0128 contain executable identity references; 0061, 0092, 0094 matches are comments only. Review all four executable files together:
- 0012: use the existing redaction generator as a starting point; validate staff/branch/financial fields, constraints and preserved keys.
- 0047: replace customer and staff contacts consistently across generated values and lookups; review names, addresses, PAN, bank/payment fields, provenance and all identifiers. Preserve schema, amounts, dates, stable keys and relationships needed by behavioral fixtures.
- 0060: real-looking owner staff row is a separate executable insertion. Use a synthetic identity, non-deliverable contact and non-transactable placeholders; verify all UUID and natural-key dependencies, including derived IDs. Do not copy a live auth identity to the disposable stack.
- 0128: reconcile creator lookup with the reviewed synthetic actor; preserve inventory behavior and validate attribution.
- Confirm other migrations and logs do not reintroduce real identities. Three comment-only matches must not be reproduced in logs. Additional executable findings require revising the approved manifest and execution contract.

Do not automatically replace strings throughout original migrations: that can change derived IDs, FK lookups, or business behavior. Generate separate reviewed local-only files, run full offline PGlite checks on that exact variant, have the independent reviewer record each original blob, variant SHA-256, approved plan SHA-256 and synthetic provenance. Do not activate the migration executor with original seed files or fabricate approval receipts.

## Handoff sequence (do not skip)
1. OpenCode/Windows operator returns recovery receipt: WSL health, storage/junction/VHDX stability, local Linux engine, required ports, disk headroom, actual Docker inventory. No volume reset, prune or deletion without approval.
2. Independent reviewer signs off the exact head, synthetic variant plan, pinned CLI and inactive config. Validate actual CLI parsing in an isolated checkout without starting services. Confirm minimal subprocess environment, no linked project, no real secrets, local-only network exposure and no outbound providers.
3. Owner chooses isolated disposable engine/storage or a separately supervised residual-resource procedure. Verify host-wide exclusivity, protected lock, continuous event evidence and exact ownership; native adapters remain to be integrated and reviewed. Never treat named-volume fingerprints as deletion authorization.
4. Owner explicitly authorizes disposable startup only after all preceding gates pass. No automatic activation by changing a workflow flag.
5. Start local-only stack, prove fresh DB and exact container identity. Execute the reviewed 280-entry migration plan with historical grants and verified revocation. Stop at first error; discard/quarantine partial target, no resume against unknown state.
6. Execute catalogue ACL gates, actual synthetic Auth/REST money-role checks, real cancellation races, booking and payment behavior, and responsive Playwright. Record exact commit, pass/fail counts and sanitized evidence. Four sizes: 390x844, 768x1024, 1024x768, 1440x900.
7. Independently verify cleanup and baseline restoration. Never prune, stop unknown processes, remove unproven volumes or expose real credentials. Report residuals and keep quarantine when uncertain.
8. Hosted staging and any preview deployment are separate owner decisions.

No additional offline test count can replace the live, privacy, isolation and independent review gates above.
