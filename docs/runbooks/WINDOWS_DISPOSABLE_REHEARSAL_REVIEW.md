# Windows disposable rehearsal — review and activation contract

Status: draft only. No stack start, hosted database access, or deployment authorized by this document.

Base: release integration commit a71cba1535c44e13b42b6b45b6988b1097008dbb. Readiness evidence: GitHub run 48410213900, job 148947607160, passed. The previous Windows check was read-only and does not establish disposable ownership or end-to-end compatibility.

The accompanying .workflow.yml is intentionally outside .github/workflows and has a hard-disabled rehearsal job. It is not an executable GitHub workflow. Do not activate by removing the condition alone.

## Independent reviewer gate
- Verify the exact reviewed release SHA, private repository, runner BABIN-WIN-01, Windows X64, local Docker Desktop Linux pipe and absence of hosted environment overrides. Checkout with no persisted credentials; use no deployment or hosted secrets.
- Carry over the reviewed preflight guards and verify effective configuration, including all enabled service ports, local-only endpoints, synthetic fixtures, disabled remote providers and external notification delivery. Inspect tracked local seed content and reject unexpected host references; presence checks alone are not sufficient.
- Confirm exclusive runner/host ownership for the duration, including protection against other local processes or workflows. Snapshot all container, volume and network IDs/names/labels; reject any existing project/Supabase resources. Recheck immediately before any write. A workflow concurrency group does not by itself establish host exclusivity.
- Confirm free space on C: and D:; draft thresholds 10 GiB and 20 GiB respectively are conservative review thresholds, not vendor requirements. Confirm Docker data VHDX is actually on D:. The reported C: space (~4.7 GiB) does not meet the draft gate.
- Install exact lockfile dependencies with scripts disabled where compatible, verify repo-local Supabase CLI 2.114.0 and use its direct Windows binary or proven equivalent. Never install a global CLI or use an unpinned download.
- Prove the bootstrap on an isolated disposable target, including historical defaults only inside the newly created canonical DB container. Pin its full ID and the approved endpoint. Use existing migration guard and local-only API guard tests. No hosted migration, linked project, db push, or credentials.
- Start the stack only after independent approval and a separate explicit owner authorization. Require precise cleanup ownership proof: record newly created project resource IDs and labels, use only project-specific stop without backup after revalidating target, and verify snapshot equality afterward. If ownership is uncertain, stop and report; do not delete unknown resources, prune, kill processes, or alter existing Docker settings. Cleanup must run on failure and cancellation where safe, with an explicit residual-resource report.
- Execute the repository local migration script with --include-held-back, capture filenames/counts and fail at the first error. Revoke historical default grants after apply and verify the explicit anonymous-view allowlist.
- Test money-blind role boundaries, cancellation branch scoping and all three cancelled-booking guards, partner-stock read projection and cost masking, reminder RPC permissions and absence of false email sends, sign-in immutability and payment issuance hold.
- Run local disposable Playwright auth and role acceptance using synthetic records only; verify Windows process lifecycle and cleanup independently. No external emails, real payments, customer data, production/staging database changes or deployment.
- Store sanitized receipts with exact commit SHA and command outcomes; never log credentials, local session tokens, real records or full environment dumps.

## Activation order
1. Review the inert template and implement the exclusive ownership, bootstrap, cleanup and acceptance steps in a separate reviewed change.
2. Test failure paths offline; independently review the exact executable workflow and agree disk thresholds.
3. Obtain owner authorization for a disposable local stack start; promote reviewed workflow to the active directory only as approved. No merge or dispatch during the draft phase.
4. Run on BABIN-WIN-01 only; report actual pass/fail, including cleanup verification.
5. Separately approve any hosted staging migration or updated preview; neither is covered here.

## Draft implementation progress (December 10)
- `scripts/windows-disposable-host-lock.mjs`: atomic cooperative file lease, no stale-lock takeover, release verifies ownership. A reviewer must provision a protected host-wide path and demonstrate all relevant workflows cooperate; non-cooperating host processes are not excluded.
- `scripts/windows-disposable-orchestration.mjs`: dependency-injected lifecycle controller; preflight and baseline recheck before start, independently sourced creation receipts and local status before exercise, exact identity recheck before each cleanup, baseline restoration and lock quarantine on cleanup failure.
- Offline test suites cover lock contention, stale locks, success, denied preflight, partial start, resource drift, failed cleanup and missing adapters. No live adapter or CLI entry point is provided yet.
- The existing `run-disposable-playwright.mjs` explicitly requires GitHub-hosted Linux. Do not relax its guard merely to make Windows pass. A reviewed Windows-specific bootstrap is required.
- Actual Docker snapshot/creation-evidence/remove adapters, pinned CLI startup with local-only effective config and exclusive host enforcement remain blocking. A name diff is not creation evidence; Docker volume identity is especially ambiguous. Do not implement generic prune or unconditional project stop. The inactive workflow continues to hard-disable execution.

## Volume and live integration decision — review required
The 78 offline tests passed on BABIN-WIN-01 (run 48538425966, job 149124043405). They do not certify real Docker cleanup or browser acceptance. The Windows fixture adapter reuses the extracted fixture function while preserving the hosted Linux entry guard; this refactor has syntax and mock coverage but not real fixture execution on either platform.

New live readiness lane reads free space, port state and two actual Docker resource inventories. It does not create resources or prove exclusive access. It must never be treated as a stack-start approval.

Keep automatic named-volume deletion disabled. Supabase CLI-created volumes do not currently have a verified per-run immutable identity. Neither a name, project label, creation timestamp, snapshot fingerprint nor event match establishes sufficient ownership. Choose one of the following only after independent review:
1. Prefer a dedicated disposable engine/isolated storage boundary with independently demonstrated exclusive access and a fully reviewed destruction lifecycle. Do not change the current Docker context, engine, or storage settings to achieve this without owner authorization.
2. If the existing engine must be used, obtain a separate owner-approved supervised cleanup procedure that proves the exact run owns the volume, verifies no existing data or attachments, and leaves residual resources quarantined when proof is incomplete. Do not authorize automatic volume deletion or bypass the existing cleanupReady gate.

Current CLI event capture explicitly reports streamContinuous=false because subscription readiness has not been independently proven. Host exclusivity and volume ownership remain activation blockers. Do not turn these flags true on the basis of CI passing. The legacy project-wide stop instruction in the earlier section is not approved for this shared engine; use exact-ID removal only for independently receipted containers/networks after review.

Next review deliverable: real read-only inventory receipt, reviewed effective local configuration (including disabling outbound providers and verifying seed source), storage-isolation decision, and an independent review of all adapters. No stack startup until those requirements are satisfied.

## Completion boundary and acceptance matrix (December 10)
Verified Windows offline run 48551955542 / job 149172382548: 87 tests passed, 0 failures/skips, exact 280 tracked SQL migration identities matched. These are mock safety contracts and tracked-inventory checks, not executed PostgreSQL migrations. The subsequent manifest enhancement also checks working-tree filenames and content; its CI receipt is pending.

Reuse existing behavior harnesses, rather than inventing duplicate tests:
- Nine-role isolation, money masking, cross-client refusal and write refusal: scripts/test-role-permissions-isolated.mjs, fresh PGlite.
- Physical serial double-booking and rescheduling: scripts/test-reschedule-double-booking.mjs, fresh PGlite. This is not a two-session PostgreSQL race.
- Financial ledger, discounts, VAT, invoice totals and cancellation settlement preservation: scripts/test-booking-financial-integrity.mjs, fresh PGlite.
- Actual two-connection cancellation/pickup races: scripts/test-cancellation-two-session.mjs, separate Windows entry now requires actual Windows runner identity, local URL and reviewed owned-stack callback; original Linux entry guard remains. Real execution still pending.
- Actual Auth/PostgREST money visibility: shared disposable fixture now checks the same synthetic invoice/payment with Owner positive controls and Warehouse empty-or-denied responses. Actual execution pending; this is not proof for every role.
- Catalogue checks: exact anon view allowlist, seven RPC ACLs, four active lifecycle/audit triggers, partner projection ACL. Real execution pending.
- Actual browser acceptance: existing desktop/iPad/mobile Playwright specs, local app port 4179. Separate four-size responsiveness acceptance remains required.

New Mac workflow runs existing PGlite behavior harnesses in CI only, no Docker, no hosted database. Windows remains the only approved live disposable acceptance host. Do not infer independent review from author review or CI.

Open holds: Docker Linux engine recovery, effective local-only config and seed/outbound verification, host exclusivity, event subscription readiness, native adapter integration, safe volume isolation/cleanup, independent review, explicit owner start approval. No stack start may occur while any hold remains. All review-only modules must stay inert until then. Port 5173 is outside this lane; leave its process running.

## Verified offline results and local-config review
- Windows 48554036562 / 149178929421: PASS 87/87; tracked and working-file manifest 280/280 including 0062.
- Mac 48553957863 / 149178043113: PASS all three PGlite suites. Nine-role harness 17/17; reschedule and double-booking invariant suite passed; financial integrity suite passed. This is not native PostgreSQL concurrency or authenticated browser acceptance.
- Port scope correction verified by live diagnostic 48545149929 / 149147203517: all required ports free, C: 17.41 GiB and D: 120.03 GiB. Docker engine returned "Docker Desktop is unable to start"; read-only recheck requested after recovery. No intervention on port 5173.

### Effective config and seed privacy review — HOLD
The committed supabase/config.toml (blob c32d9339506f33882ec4a7debc688a644c22edfd) is a developer configuration, not an approved disposable profile:
- db.migrations.enabled=false is correct for the repository's legacy migration ordering. Keep the reviewed 280-file migration sequence, including 0062. Do not reset or replay a partially migrated persistent target.
- db.seed.enabled=true references ./seed.sql, which is absent from the reviewed Git tree. The checked-in 0012 and 0047 SQL migrations already seed reference records. Any disposable configuration must explicitly reconcile the separate seed path before startup.
- edge_runtime.enabled=true and send-email, morning-digest and push-send are configured; studio and experimental S3-related settings reference environment values. Prepare a reviewed local-only effective configuration, disable unnecessary external-function execution, exclude real provider credentials and independently prove outbound delivery cannot occur. A disabled edge runtime by itself does not establish egress isolation.
- Seed source inspection: 0012 and generated 0047 contain email-form strings outside reserved example/test domains. This is not proof they represent real customers, but their synthetic status is not established by the file names or headers. Do not reproduce their contents in logs, connect them to providers or expose the rehearsal externally. Independent privacy review must verify seed origin, contact fields, identifiers and any real records; if necessary create a separately reviewed synthetic variant with explicit provenance and re-pin its manifest. No silent edits to reviewed SQL.
- Do not use hosted database credentials, production/staging snapshots, real mail/SMS/payment providers or copied customer records in this lane. Until storage isolation, effective configuration and seed review pass, no local stack startup is authorized.

## Review of windows-disposable-config.review.toml (10 Dec 2026)

Commit `7bf634b0` adds a 424-line inert draft derived from the committed config blob quoted above. A line-by-line comparison against `supabase/config.toml` shows the draft only turns things off. It does not widen any access:

| Setting | Committed config | Review draft | Effect |
| --- | --- | --- | --- |
| `db.seed.enabled` / `sql_paths` | `true` / `["./seed.sql"]` | `false` / `[]` | Removes the missing seed file. The draft is still not a live config, because the migrations themselves carry seed data (see the HOLD above). |
| `db.migrations.enabled` | `false` | `false` | Unchanged, and correct. Migrations run only through `scripts/apply-migrations-local.mjs`. |
| `studio.enabled` | `true` | `false` | Studio is off, so its port no longer needs guarding. |
| `studio.openai_api_key` | `env(OPENAI_API_KEY)` | `""` | No provider value is named. |
| `storage.analytics.enabled` | `true` | `false` | Analytics is off. |
| `auth.sms.twilio.auth_token` | `env(SUPABASE_AUTH_SMS_TWILIO_AUTH_TOKEN)` | `""` | No provider value is named. |
| `auth.external.apple.secret` | `env(SUPABASE_AUTH_EXTERNAL_APPLE_SECRET)` | `""` | No provider value is named. |
| `edge_runtime.enabled` | `true` | `false` | Edge functions cannot run. This alone does not prove outbound delivery is impossible (see the HOLD above). |
| `[functions.send-email]`, `[functions.morning-digest]`, `[functions.push-send]` | present | removed | The three functions are not named at all. |
| `[experimental]` S3 host, region and keys | `env(S3_*)` | `""` | No storage provider value is named. |

Findings for the reviewer:

1. The draft passes the loopback config gate (`scripts/windows/disposable-guards.mjs config`), which refuses any non-loopback URL and requires the local ports 54321, 54322 and 54323. It contains no URL outside loopback.
2. The draft keeps `db.migrations.enabled = false`, keeps the local ports, and matches the `project_id` of this repository. Nothing in it points at a hosted project.
3. The draft is still **inert**. It must not be copied into `supabase/config.toml`. An empty string where the committed config reads an environment value is safe only because the enclosing feature is also disabled; a reviewer must still confirm that no enabled service reads those empty values in a way that reaches a real provider.
4. The seed question is **not** settled by this draft. Turning the CLI seed off removes one path, but migrations `0012` and `0047` still seed reference records, and their contact strings still need the privacy review described above.
5. Host isolation and egress controls are still HOLD. A disabled edge runtime and empty provider values do not prove that a started stack cannot reach the network.

Conclusion: the draft is a safe review artefact and a correct direction (everything off by default), but it is not approval to start a stack. The storage decision, the seed privacy review, the host-exclusivity proof and the independent review all still block activation, and Docker activation stays disabled.

## Canonical architecture (10 Dec 2026)

The two Windows implementations are now one lane. `scripts/windows/lane.mjs` holds the single ordered gate table: runner identity, environment overrides (the union of both blocked-name lists and families), Docker target, Linux engine, free space, data-disk location, effective config, pinned CLI, pre-existing resource inventory, local status and residuals. PR #581's lifecycle controller (`scripts/windows-disposable-orchestration.mjs`) is the adapter contract, driven by `runCanonicalLane`, which refuses to run without reviewed adapters and re-checks the facts before start without lowering any gate.

- One offline test list: `scripts/windows/offline-tests.mjs` (136 tests). Both proof workflows and the main workflow call it.
- All three Windows workflows are manual-only (`workflow_dispatch`). Nothing starts on a push or a pull request.
- The canonical host lock (`scripts/windows/host-lock.mjs`) now requires the acquire token on release, which was PR #581's ownership check. The PR #581 lease module, the engine probe and the live-readiness module are kept as reviewed evidence and listed in `SUPERSEDED_MODULES`; they are not wired as a second execution path.
- Docker stays disabled. No stack start, no reproduction of the historical default-grant step on a live target, and no carried-over `supabase start` step in the canonical path until a reviewer and the owner approve activation.

