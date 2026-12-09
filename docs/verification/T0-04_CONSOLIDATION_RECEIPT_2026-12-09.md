# T0-04 — PR and branch consolidation receipt

Audit: 9 December 2026. Baseline main: `9cc6cb9a81768dfc84a252b1ea938cbb22cde0e0`.
Status: IN PROGRESS / cleanup not authorized / release integration not accepted.
Scope: original T0-04 only. No T11 or new roadmap card. No application, workflow, database, deployment, settings or release change. This document is a fresh inventory supplement to PR #553, not a competing release candidate.

## Verified inventory (before this receipt branch)
- 640 unique branch names, all seven paginated branch-search pages exhausted.
- 106 distinct open PRs: 88 drafts, 18 non-drafts, from disjoint GitHub searches below their result caps.
- Prior full-SHA inventory: PR #553, head 78be038f315b557411a023178a250dea94e9c2a4, file docs/verification/ROADMAP_95_BRANCH_INVENTORY_2026-12-03.csv, 584 rows.
- 469 names retained, 171 names new to comparison, 115 previous names absent; 140 of the new names begin recovered/. Of the 114 previously zero-ahead names, 113 are absent; the remaining name refactor/queries-cast-helpers is now diverged (1 ahead / 1 behind). This proves name/ancestry observations, not who deleted or renamed any branch.
- Fresh compares against immutable main also found recovered/ag/repair-pr-93 (2 ahead / 742 behind), recovered/ag/repair-pr-101 (3/742), recovered/ag/repair-pr-103 (2/742), recovered/ag/repair-pr-104 (2/742), recovered/apply_pr150_patch (2/639). Retain all. No newly verified deletion candidates.
- Branch names alone are not current tip SHAs or evidence of ancestry. The appendix labels historical classifications as historical only. No exhaustive fresh per-tip ancestry/PR-head/worktree/protection/deployment linkage check has been completed. All unresolved names remain protected from cleanup.

## Consolidation decision proposal
1. Use existing #552 (head 77ad99932df77210480094cd0abee60273365732) as the preferred integration baseline, not a new competing application PR. [CI 47489094669](https://github.com/babindulal7/babin-rentals-os/actions/runs/47489094669) verified typecheck, full tests, migrations, financial/security/lifecycle checks, build and coverage; [isolated site builds 47489094607](https://github.com/babindulal7/babin-rentals-os/actions/runs/47489094607) passed. Main-only CI job skipped as designed. No combined #552/#570 acceptance.
2. #567 (3c62adfc68957e3612ab5bab7f65939f1a7fcaf3) already selects the two checkout files from #563 (f41939a2d08e7f235599493c5075e9e90b97c914). Confirmed identical Git blobs in both: src/booking/__tests__/checkoutMissingBackend.test.ts = 6fae4c2bed00bd5160e4af3de69d291f4de322f2; src/booking/lib/catalogueApi.ts = f5c574b317d1c0ae42cc9bb312974f274826ceb1. Do not duplicate that fix. No exact-head pull_request workflow runs found for either. Follow-up event search: #567 exact-head manual-dispatch [CI 47553199464](https://github.com/babindulal7/babin-rentals-os/actions/runs/47553199464) and [isolated builds 47553202669](https://github.com/babindulal7/babin-rentals-os/actions/runs/47553202669) succeeded; #563 had no push or manual-dispatch runs either. Manual runs do not certify the combined PR merge tree. Existing #567 receipt documents broader #563 gaps: bypassed guard, invalid draft SQL delimiter, missing aggregate and shared locking checks, unapproved freshness policy, absent adapter/scheduler. Preserve those holds.
3. #570 (f3630a028b93250268a237bf0e0843a677d5cd10) passed [CI 48251671489](https://github.com/babindulal7/babin-rentals-os/actions/runs/48251671489) and [disposable Playwright 48251671335](https://github.com/babindulal7/babin-rentals-os/actions/runs/48251671335). Seven changed paths overlap #552: .github/workflows/playwright-disposable.yml, PROGRESS.md, docs/plans/T7_ONLINE_BOOKING.md, docs/plans/T9_CUTOVER.md, scripts/run-disposable-playwright.mjs, tests/e2e/helpers.ts, tests/e2e/operations-p0-acceptance.spec.ts. 47 other paths unique relative to #552's changed path list. Preserve role restrictions and distinguish UI restrictions from backend RLS acceptance. Do not blindly combine or merge.
4. #561 changes only two paths also changed by #552. Migration 0279 exact blob matches (8cedd59236f972a4ea4b6602733bf08b8809dd52); test blobs differ (#552 b1bd6e7c75c5ffd8d6ff893873ba26c59baccace vs #561 3559dd255cb8e262e8dc73a39774a63f7c365328). Read test source: #552 covers deactivated Owner/Coordinator and an additional inactive target; do not replace it with the narrower older test. No exact-head pull_request run found for #561; exact-head manual-dispatch [CI 47476801693](https://github.com/babindulal7/babin-rentals-os/actions/runs/47476801693) succeeded.
5. #533 (bdc82b74c78a07a07bef5540eb7bbb1a6e23e11b) [CI 46571394766](https://github.com/babindulal7/babin-rentals-os/actions/runs/46571394766) passed. All 17 changed paths overlap #552. This is path-level evidence, not proof of identical file contents: compare exact blobs/diffs and preserve unique security assertions before any supersession.
6. #553 is existing infrastructure audit and prior full inventory. Preserve its evidence, #551 required-check work, #566 pricing tests, and all unreviewed PRs. Exclude developing skin/new scope from this task. #531 is not currently mergeable against its declared base; do not force merge. No existing PR is closed, retargeted, deleted, or certified superseded by this audit.

## Remaining exit checks (T0-04)
- Windows authorized worktree: refresh main, git ls-remote --heads origin, all paginated open PR heads and exact tips; capture worktree attachments, effective protections and linked deployments/workflows. Compare every tip against pinned main with git rev-list --count main..head; classify current active, merged, unmerged, protected/recovery or unresolved. Independently verify every candidate. Do not delete based on age, prior names or path overlap.
- Reconcile existing #552/#567/#570 on a single authorized isolated integration worktree, compare #533 and #561 contents and other overlapping PRs; retain unique changes and security assertions. Full npm run gates and independent exact-head Mac CI plus approved disposable browser verification. No paid fallback, no weaker gates, no live connections.
- Present exact SHA-specific retention/archive/deletion list and independent review to Babin. Only after explicit approval and verified durable retention may an authorized operator perform cleanup and re-list remote heads. No owner approval for deletion currently.
- Keep T0-04 doing and original 155-card roadmap unchanged. Do not start Task 02 until this task is resolved. This audit did not run application tests; it independently read existing GitHub workflow/job receipts. No new release dates.

## Appendix A — open PR inventory
| PR | State | Title |
|---|---|---|
| [#407](https://github.com/babindulal7/babin-rentals-os/pull/407) | draft | audit: Stage 2 Browser UAT evidence reconciliation and route/control inventory |
| [#408](https://github.com/babindulal7/babin-rentals-os/pull/408) | draft | docs(factory): Babin Software Factory v1 — launch-first pilot |
| [#410](https://github.com/babindulal7/babin-rentals-os/pull/410) | draft | fix(e2e): staging-only safety guards and authenticated smoke reliability |
| [#411](https://github.com/babindulal7/babin-rentals-os/pull/411) | non-draft | Fix sign-in loop; add Playwright E2E suite against staging |
| [#415](https://github.com/babindulal7/babin-rentals-os/pull/415) | draft | fix(inventory): repair partner stock read contract |
| [#418](https://github.com/babindulal7/babin-rentals-os/pull/418) | draft | feat(creation): wire New Expense to real Finance workflow |
| [#423](https://github.com/babindulal7/babin-rentals-os/pull/423) | draft | fix(ux): responsive Settings section navigation |
| [#424](https://github.com/babindulal7/babin-rentals-os/pull/424) | draft | fix(ux): compact solid semantic status indicators |
| [#425](https://github.com/babindulal7/babin-rentals-os/pull/425) | draft | fix(ux): accessible multi-select filter checkboxes |
| [#426](https://github.com/babindulal7/babin-rentals-os/pull/426) | draft | fix(ux): responsive rental card hierarchy |
| [#427](https://github.com/babindulal7/babin-rentals-os/pull/427) | draft | fix(ux): responsive bulk selection toolbar |
| [#428](https://github.com/babindulal7/babin-rentals-os/pull/428) | draft | integration(ux): responsive UI improvements on verified launch candidate |
| [#429](https://github.com/babindulal7/babin-rentals-os/pull/429) | draft | integration: verify payment hold and canonical expense creation on launch candidate |
| [#433](https://github.com/babindulal7/babin-rentals-os/pull/433) | draft | docs: Master Law Registry and conflict repair programme |
| [#434](https://github.com/babindulal7/babin-rentals-os/pull/434) | draft | fix(finance): reject non-finite discounts consistently |
| [#435](https://github.com/babindulal7/babin-rentals-os/pull/435) | draft | fix(rentals): reject invalid cancellation fee amounts |
| [#436](https://github.com/babindulal7/babin-rentals-os/pull/436) | draft | fix(rentals): label cancellation settlement as estimates |
| [#438](https://github.com/babindulal7/babin-rentals-os/pull/438) | draft | integration: verify discount and cancellation safeguards on green launch baseline |
| [#439](https://github.com/babindulal7/babin-rentals-os/pull/439) | draft | integration: launch candidate with law conflict repairs |
| [#442](https://github.com/babindulal7/babin-rentals-os/pull/442) | draft | test(security): reproduce cancellation branch authorization gap (#440) |
| [#451](https://github.com/babindulal7/babin-rentals-os/pull/451) | draft | test(security): prove cancelled bookings cannot advance custody stages (#440) |
| [#452](https://github.com/babindulal7/babin-rentals-os/pull/452) | draft | fix(ui): compact rental booking cards on narrow screens |
| [#453](https://github.com/babindulal7/babin-rentals-os/pull/453) | draft | fix(security): refuse stage transitions on cancelled bookings (#440) |
| [#454](https://github.com/babindulal7/babin-rentals-os/pull/454) | draft | test(security): real PostgreSQL cancellation vs stage concurrency (#440) |
| [#460](https://github.com/babindulal7/babin-rentals-os/pull/460) | non-draft | docs: owner-approved business rules simplification plan (BRS-01–14) |
| [#478](https://github.com/babindulal7/babin-rentals-os/pull/478) | draft | docs(brs): trace On Stop and manual Blocked enforcement (BRS-06) |
| [#480](https://github.com/babindulal7/babin-rentals-os/pull/480) | draft | test(operations): truthful cleaning QC and floor acceptance verification |
| [#483](https://github.com/babindulal7/babin-rentals-os/pull/483) | draft | test(finance): cancellation advance, invoice, reversal and deposit matrix (#445) |
| [#487](https://github.com/babindulal7/babin-rentals-os/pull/487) | draft | test(operations): finish partial pickup across two sessions without duplicate dispatch (#443) |
| [#488](https://github.com/babindulal7/babin-rentals-os/pull/488) | draft | test(e2e): verify clean return, inspection, reset and financial closure |
| [#489](https://github.com/babindulal7/babin-rentals-os/pull/489) | draft | fix(settings): accessible responsive category navigation |
| [#490](https://github.com/babindulal7/babin-rentals-os/pull/490) | non-draft | fix(ci): restore Law 17 copy and booking submit async assertions |
| [#491](https://github.com/babindulal7/babin-rentals-os/pull/491) | draft | fix(inventory): responsive equipment selection and safer bulk actions |
| [#493](https://github.com/babindulal7/babin-rentals-os/pull/493) | draft | fix(cloudflare): safe Workers SPA preview configuration (no production deploy) |
| [#497](https://github.com/babindulal7/babin-rentals-os/pull/497) | draft | fix(email): restrict privileged RPCs and stop false payment-reminder sends |
| [#498](https://github.com/babindulal7/babin-rentals-os/pull/498) | draft | wip: checkpoint app-audit-20261124 (27 Nov 2026) |
| [#499](https://github.com/babindulal7/babin-rentals-os/pull/499) | draft | wip: checkpoint babin-rentals-os-t2-17 (27 Nov 2026) |
| [#500](https://github.com/babindulal7/babin-rentals-os/pull/500) | draft | wip: checkpoint cadra-responsive-ui (27 Nov 2026) |
| [#501](https://github.com/babindulal7/babin-rentals-os/pull/501) | draft | wip: checkpoint codex-lane-side-todos-0dcf86 (27 Nov 2026) |
| [#502](https://github.com/babindulal7/babin-rentals-os/pull/502) | draft | wip: checkpoint guarded-branch-integration-20261024 (27 Nov 2026) |
| [#503](https://github.com/babindulal7/babin-rentals-os/pull/503) | draft | wip: checkpoint partial-pickup-quantity (27 Nov 2026) |
| [#504](https://github.com/babindulal7/babin-rentals-os/pull/504) | draft | wip: checkpoint t0-03-pr81-check (27 Nov 2026) |
| [#505](https://github.com/babindulal7/babin-rentals-os/pull/505) | draft | wip: checkpoint t1-14-desktop-performance (27 Nov 2026) |
| [#506](https://github.com/babindulal7/babin-rentals-os/pull/506) | draft | wip: checkpoint t2-12-id-collectors (27 Nov 2026) |
| [#507](https://github.com/babindulal7/babin-rentals-os/pull/507) | draft | wip: checkpoint t2-22-turnaround-design (27 Nov 2026) |
| [#508](https://github.com/babindulal7/babin-rentals-os/pull/508) | draft | wip: checkpoint t3-02-deposit-setup (27 Nov 2026) |
| [#509](https://github.com/babindulal7/babin-rentals-os/pull/509) | draft | wip: checkpoint t3-13-truthful-subrent (27 Nov 2026) |
| [#510](https://github.com/babindulal7/babin-rentals-os/pull/510) | draft | wip: checkpoint t3-14-draft-resync-integrity (27 Nov 2026) |
| [#511](https://github.com/babindulal7/babin-rentals-os/pull/511) | draft | wip: checkpoint t3-18-security-repair (27 Nov 2026) |
| [#512](https://github.com/babindulal7/babin-rentals-os/pull/512) | draft | wip: checkpoint t3-19-scan-unit-repair (27 Nov 2026) |
| [#513](https://github.com/babindulal7/babin-rentals-os/pull/513) | draft | wip: checkpoint t7-10-backend-verification (27 Nov 2026) |
| [#514](https://github.com/babindulal7/babin-rentals-os/pull/514) | draft | wip: checkpoint tds-rulings (27 Nov 2026) |
| [#515](https://github.com/babindulal7/babin-rentals-os/pull/515) | draft | wip: checkpoint verified-release-checkpoint (27 Nov 2026) |
| [#516](https://github.com/babindulal7/babin-rentals-os/pull/516) | draft | wip: checkpoint windows_batch_product_variants (27 Nov 2026) |
| [#518](https://github.com/babindulal7/babin-rentals-os/pull/518) | non-draft | test(security): BSEC-01 P0 Batch 1 — auth, PIN lockout, session freshness & revocation |
| [#519](https://github.com/babindulal7/babin-rentals-os/pull/519) | non-draft | test(security): BSEC-04 P0 Batch 2 — database integrity, FKs, uniqueness, Law 3 & orphans |
| [#520](https://github.com/babindulal7/babin-rentals-os/pull/520) | non-draft | test(security): BSEC-09 P0 Batch 3 — secrets, service-role exclusion, separation & redaction |
| [#521](https://github.com/babindulal7/babin-rentals-os/pull/521) | non-draft | fix(security): BSEC-05 P0 Batch 4 — Edge Function auth/role hardening & API security suite |
| [#522](https://github.com/babindulal7/babin-rentals-os/pull/522) | non-draft | test(security): BSEC-08 P0 Batch 5 — inventory serials, quantities, availability, ACLs & maintenance guards |
| [#523](https://github.com/babindulal7/babin-rentals-os/pull/523) | non-draft | test(security): BSEC-24 P1 Batch 6 — audit logs capture, diffs, immutability & secret exclusion |
| [#524](https://github.com/babindulal7/babin-rentals-os/pull/524) | non-draft | test(security): BSEC-26 P1 Batch 7 — Nepal date/time, 06:00 operational day & BS/AD conversions |
| [#525](https://github.com/babindulal7/babin-rentals-os/pull/525) | non-draft | test(security): BSEC-23 P1 Batch 8 — AI & Rental Intelligence role access, RLS, prompt injection & grounding |
| [#527](https://github.com/babindulal7/babin-rentals-os/pull/527) | non-draft | test(security): BSEC-25 P1 Batch 9 — offline isolation, fail-closed custody, idempotency & purge |
| [#528](https://github.com/babindulal7/babin-rentals-os/pull/528) | non-draft | test(security): BSEC-15 P1 Batch 10 — VAT, TDS masking, invoice uniqueness, credit notes & reconciliation |
| [#529](https://github.com/babindulal7/babin-rentals-os/pull/529) | non-draft | test(security): BSEC-27 P1 Batch 11 — reports reconciliation, utilization, day bounds & role gates |
| [#530](https://github.com/babindulal7/babin-rentals-os/pull/530) | non-draft | test(security): BSEC-13 P1 Batch 12 — rental lifecycle transitions, overrides, partial return & close gates |
| [#531](https://github.com/babindulal7/babin-rentals-os/pull/531) | draft | test(e2e): repair disposable operations acceptance assertions |
| [#532](https://github.com/babindulal7/babin-rentals-os/pull/532) | draft | fix(auth): recover from demo sign-in failures |
| [#533](https://github.com/babindulal7/babin-rentals-os/pull/533) | draft | Integration: twelve backend security and integrity batches |
| [#534](https://github.com/babindulal7/babin-rentals-os/pull/534) | draft | fix(security): restrict notification dispatch and active digest recipients |
| [#535](https://github.com/babindulal7/babin-rentals-os/pull/535) | draft | CI ONLY — combined backend and notification repair verification (#534; do not merge) |
| [#536](https://github.com/babindulal7/babin-rentals-os/pull/536) | draft | security: push RPC least-privilege candidate (migration review only) |
| [#537](https://github.com/babindulal7/babin-rentals-os/pull/537) | draft | CI ONLY — push RPC least-privilege verification (#536; do not merge) |
| [#538](https://github.com/babindulal7/babin-rentals-os/pull/538) | draft | security: prevent cross-account push subscription reassignment |
| [#539](https://github.com/babindulal7/babin-rentals-os/pull/539) | draft | CI ONLY — push subscription ownership verification (#538; do not merge) |
| [#540](https://github.com/babindulal7/babin-rentals-os/pull/540) | draft | security: durable morning digest duplicate-dispatch guard |
| [#541](https://github.com/babindulal7/babin-rentals-os/pull/541) | draft | Fix morning digest recipients and delivery audit outcomes |
| [#542](https://github.com/babindulal7/babin-rentals-os/pull/542) | draft | CI ONLY — notification duplicate-dispatch verification (#540; do not merge) |
| [#543](https://github.com/babindulal7/babin-rentals-os/pull/543) | draft | security: service-only expired push device deactivation candidate |
| [#544](https://github.com/babindulal7/babin-rentals-os/pull/544) | draft | security: consolidated notification launch safety and database rehearsal |
| [#545](https://github.com/babindulal7/babin-rentals-os/pull/545) | draft | fix(security): upgrade Vitest and its V8 coverage runner |
| [#547](https://github.com/babindulal7/babin-rentals-os/pull/547) | draft | fix(sync): fail closed when offline storage disappears (candidate follow-up) |
| [#548](https://github.com/babindulal7/babin-rentals-os/pull/548) | draft | fix(inventory): apply approved Skin r128 N7 equipment status colors |
| [#549](https://github.com/babindulal7/babin-rentals-os/pull/549) | draft | fix(crew): compact mobile roster metadata with existing finance gate |
| [#550](https://github.com/babindulal7/babin-rentals-os/pull/550) | draft | fix(rentals): dismiss phone search on tablet or desktop resize |
| [#551](https://github.com/babindulal7/babin-rentals-os/pull/551) | draft | ci: report required check for documentation-only changes (T0-09) |
| [#552](https://github.com/babindulal7/babin-rentals-os/pull/552) | draft | release: consolidate Windows fixes and verify release blockers |
| [#553](https://github.com/babindulal7/babin-rentals-os/pull/553) | draft | Release infrastructure verification and branch cleanup proposal |
| [#554](https://github.com/babindulal7/babin-rentals-os/pull/554) | draft | Consolidate notification security and email receipt safeguards |
| [#555](https://github.com/babindulal7/babin-rentals-os/pull/555) | draft | fix(email): deny inactive or deactivated staff recipients |
| [#556](https://github.com/babindulal7/babin-rentals-os/pull/556) | draft | security: server-only Turnstile Siteverify adapter (T7-09) |
| [#557](https://github.com/babindulal7/babin-rentals-os/pull/557) | draft | Verify the Booqable hold boundary and prepare T9 cutover evidence |
| [#558](https://github.com/babindulal7/babin-rentals-os/pull/558) | draft | security: draft durable rate limits and direct booking RPC hold (T7-09) |
| [#559](https://github.com/babindulal7/babin-rentals-os/pull/559) | draft | security: prepare verified booking intake and prevent false hosted success |
| [#560](https://github.com/babindulal7/babin-rentals-os/pull/560) | draft | fix(holds): align reservation boundaries and validate Booqable refresh snapshots |
| [#561](https://github.com/babindulal7/babin-rentals-os/pull/561) | draft | Reject transactional mail to offboarded staff |
| [#562](https://github.com/babindulal7/babin-rentals-os/pull/562) | draft | feat(holds): prepare secure calendar integration and atomic Booqable refresh |
| [#563](https://github.com/babindulal7/babin-rentals-os/pull/563) | draft | review: consolidate booking security and Booqable hold candidates |
| [#564](https://github.com/babindulal7/babin-rentals-os/pull/564) | draft | docs(progress): record Windows execution evidence |
| [#565](https://github.com/babindulal7/babin-rentals-os/pull/565) | draft | docs: owner rulings of 5 Dec 2026 and branch-scoped draft-PR exception (W74) |
| [#566](https://github.com/babindulal7/babin-rentals-os/pull/566) | non-draft | test(security): BSEC-14 P1 Batch 13 — pricing pipeline, discount stacking, D3 bounds & rounding |
| [#567](https://github.com/babindulal7/babin-rentals-os/pull/567) | draft | Refuse hosted booking requests without a backend |
| [#569](https://github.com/babindulal7/babin-rentals-os/pull/569) | draft | Docs: status check, UI/UX skin comparison, rulings R-7.1 to R-7.9 and plan T11 |
| [#570](https://github.com/babindulal7/babin-rentals-os/pull/570) | non-draft | Warehouse Settings gate, CI-verified follow-ups and the 7 Dec triage (draft) |
| [#571](https://github.com/babindulal7/babin-rentals-os/pull/571) | non-draft | Record O-31: label QR holds the bare SKU (owner ruling) |
| [#572](https://github.com/babindulal7/babin-rentals-os/pull/572) | draft | ST-01: Rental OS physical-unit label export to Sticker Studio |

## Appendix B — complete branch-name snapshot
Prior classification is not a current classification or deletion authorization. Fresh per-tip SHA checks outstanding except six negative ancestry samples above. The list excludes this evidence branch created after the snapshot.

| Branch | Prior snapshot classification (historical only) |
|---|---|
| `audit/dependencies-exact-lock-20261203` | unmerged |
| `audit/git-all-workstreams-20261121` | unmerged |
| `audit/ip-independence-2026-10-18` | unmerged |
| `audit/mac-8-card-audit-20261119` | unmerged |
| `audit/mac-mini-ci-pr-reconcile-20261110` | unmerged |
| `audit/sec01-int02-post-cutover-verification` | unmerged |
| `audit/stage-2-browser-uat-reconciliation-20261124` | active PR |
| `audit/supabase-migration-drift-20261123` | unmerged |
| `audit/supabase-security-acceptance-20261123` | unmerged |
| `audit/t1-02-migration-blocker-classification-20261120` | unmerged |
| `audit/t1-02-staging-manifest-20261123` | unmerged |
| `audit/t1-02-windows-hosted-acceptance-plan-20261120` | unmerged |
| `audit/windows-t1-02-ledger-fingerprints-20261121` | unmerged |
| `audit/47-acceptance-pending-register-20261120` | unmerged |
| `backup/main-before-babin-rentals-os-sync` | protected/recovery |
| `backup_migration_ledger_windows` | protected/recovery |
| `backup/pr70-f0b72db1` | protected/recovery |
| `bsec/p0-batch1-auth-pin-session` | active PR |
| `bsec/p0-batch2-db-integrity` | active PR |
| `bsec/p0-batch3-secrets-credentials` | active PR |
| `bsec/p0-batch4-api-security` | active PR |
| `bsec/p0-batch5-inventory-integrity` | active PR |
| `bsec/p1-batch6-audit-logs` | active PR |
| `bsec/p1-batch7-nepal-datetime` | active PR |
| `bsec/p1-batch8-ai-intelligence` | active PR |
| `bsec/p1-batch9-offline-sync` | active PR |
| `bsec/p1-batch10-vat-tds-accounting` | active PR |
| `bsec/p1-batch11-reports-analytics` | active PR |
| `bsec/p1-batch12-rental-lifecycle` | active PR |
| `bsec/p1-batch13-pricing-discounts` | new / unresolved |
| `cherrypick/astra-phase0` | unmerged |
| `chore/dependency-security-hardening` | unmerged |
| `chore/workstation-safe-sync-2026-11-09` | unmerged |
| `ci/mac03-lightweight-probe-20261109` | unmerged |
| `ci/mac-full-windows-light-20261110` | unmerged |
| `ci/mac-pr-smoke-20261109` | unmerged |
| `ci/route-full-pr-checks-to-mac-20261110` | unmerged |
| `ci/route-pr-full-mac-main-windows-20261110` | protected/recovery |
| `ci/windows-self-hosted-runner` | unmerged |
| `claude/bookable-design-analysis-ecb81e` | unmerged |
| `claude/booqable-babin-adoption-spec-de72fa` | unmerged |
| `claude/booqable-followups-port` | unmerged |
| `claude/clients-data-retire` | new / unresolved |
| `claude/coding-help-nontechnical-g7l9ie` | new / unresolved |
| `claude/cool-wozniak-dtw1ps` | unmerged |
| `claude/equipment-draft-preview-rename-a5f063` | unmerged |
| `claude/extend-rental-labels` | unmerged |
| `claude/fix-main-test-failures` | unmerged |
| `claude/focused-fermat-6hhow0` | new / unresolved |
| `claude/glass-theme-babin-v2-60f98c` | unmerged |
| `claude/hungry-gauss-e46f5d` | unmerged |
| `claude/intelligent-ptolemy-050b04` | unmerged |
| `claude/loving-einstein-0p3ume` | new / unresolved |
| `claude/main-branch-setup-5c3c4f` | unmerged |
| `claude/md-brief-gaps` | unmerged |
| `claude/modest-hypatia-b79e4e` | unmerged |
| `claude/modest-neumann-ccc071` | unmerged |
| `claude/nervous-swartz-57bbce` | unmerged |
| `claude/new-session-yrv8p9` | unmerged |
| `claude/peaceful-grothendieck-10d979` | unmerged |
| `claude/phase6-five-states` | unmerged |
| `claude/phase6-law16-reports` | unmerged |
| `claude/pr35-rider-link-security-8bf9b6` | unmerged |
| `claude/remaining-task-49862e` | unmerged |
| `claude/reorg-step1` | unmerged |
| `claude/reorg-step2` | unmerged |
| `claude/scale-test-cards` | unmerged |
| `claude/suspicious-wescoff-e2639e` | unmerged |
| `claude/unruffled-hugle-26ac0d` | unmerged |
| `claude/wizardly-mirzakhani-d66742` | unmerged |
| `claude/work-tree-feature-copy-2eb747` | unmerged |
| `claude/zen-swartz-228eaa` | unmerged |
| `codex/recovery-before-astra-phase0-20261019` | protected/recovery |
| `copilot/release-hold-reconcile-migrations` | unmerged |
| `docs/acceptance-register-2026-11-22` | unmerged |
| `docs/booqable-adoptions-verification-20261121` | unmerged |
| `docs/brs-enforcement-trace-20261126` | active PR |
| `docs/business-rules-simplification-20261125` | active PR |
| `docs/ci-merge-gate-20261117` | unmerged |
| `docs/hosted-staging-rehearsal-20261112` | unmerged |
| `docs/launch-plan-week4-certification` | unmerged |
| `docs/launch-rulings-2026-11-22` | unmerged |
| `docs/mac-t4-08-security-audit-20261120` | unmerged |
| `docs/master-law-registry-20261125` | active PR |
| `docs/migration-content-hash-audit-20261112` | unmerged |
| `docs/migration-lexical-triage-20261112` | unmerged |
| `docs/owner-launch-scope-defer-hardware-20261120` | unmerged |
| `docs/owner-rulings-2026-11-02` | unmerged |
| `docs/owner-rulings-2026-11-09` | unmerged |
| `docs/p0-launch-blocker-ledger-20261123` | unmerged |
| `docs/pr-ci-inventory-2026-11-10` | unmerged |
| `docs/reconcile-merged-t3-cards-20261115` | unmerged |
| `docs/reconcile-t3-merge-acceptance-20261120` | unmerged |
| `docs/reconcile-t3-merged-acceptance-20261117` | unmerged |
| `docs/rental-protection-sop-20261124` | unmerged |
| `docs/rules-consolidation-20261104` | unmerged |
| `docs/rulings-2026-11-10-ease-of-use` | unmerged |
| `docs/software-factory-v1-20261125` | active PR |
| `docs/staging-migration-readonly-preflight-20261112` | unmerged |
| `docs/staging-rehearsal-bundle-and-loop-hardening` | unmerged |
| `docs/staging-source-snapshot-20261120` | unmerged |
| `docs/status-truth-t1-17-t1-18-t0-09-20261122` | unmerged |
| `docs/t0-04-readonly-branch-inventory-20261121` | unmerged |
| `docs/t1-02-staging-safe-baseline-20261120` | unmerged |
| `docs/t1-04-live-anon-audit-20261120` | unmerged |
| `docs/t1-pr-review-status-20261116` | unmerged |
| `docs/ui-ux-reference-reconciliation-20261112` | unmerged |
| `docs/unified-launch-2026-11-12` | unmerged |
| `docs/ux-card4-register-dux` | unmerged |
| `docs/week-1-launch-progress-update` | unmerged |
| `docs/win-7-card-audit-20261119` | unmerged |
| `docs/win-b2-t9-07-staff-training` | unmerged |
| `docs/win-b3-t1-09-email-config` | unmerged |
| `docs/win-b3-t1-11-role-smoke-test` | unmerged |
| `docs/win-b3-t3-05-ird-ebilling` | unmerged |
| `docs/win-b3-t9-05-day-x-runbook` | unmerged |
| `docs/win-b3-t9-06-runoff-tracking` | unmerged |
| `docs/win-b3-t9-08-booqable-archive` | protected/recovery |
| `docs/win-cross-track-roadmap-reconciliation` | unmerged |
| `docs/win-t3-roadmap-reconciliation` | unmerged |
| `docs/windows-execution-evidence-20261205` | new / unresolved |
| `docs/2026-11-01-closed-pr-recovery-review` | protected/recovery |
| `docs/2026-11-01-recovery-current-main` | protected/recovery |
| `docs/2026-11-02-no-cloud-release-verification` | unmerged |
| `feat/canonical-expense-create-20261125` | active PR |
| `feat/intelligence-phase-t2-t3-children-and-guides` | unmerged |
| `feat/intelligence-real-data-pilot-acceptance` | unmerged |
| `feat/intelligence-shadow-evaluation` | unmerged |
| `feat/intelligence-smart-equipment-draft-entry` | unmerged |
| `feat/intelligence-training-center-eval-shell` | unmerged |
| `feat/interactive-kpi-charts` | unmerged |
| `feat/launch-sprint-a-os-p0-audit` | unmerged |
| `feat/launch-sprint-b-public-catalogue` | unmerged |
| `feat/launch-sprint-c-client-portal` | unmerged |
| `feat/manager-approvals-to-owner` | unmerged |
| `feat/reference-shell-ui-20261112` | protected/recovery |
| `feat/t2-23-product-overbooking-0245` | unmerged |
| `feat/t2-24-partner-stock` | unmerged |
| `feat/t3-31-counter-sale-atomic` | unmerged |
| `feat/t7-13-family-schema` | unmerged |
| `feat/t7-13-option-picker-ui` | unmerged |
| `feat/unified-crew-delivery-search` | unmerged |
| `feat/win-b2-t7-12-recommendations` | unmerged |
| `feat/win-b2-t7-13-product-variants` | unmerged |
| `feat/win-b2-t7-14-away-mode` | unmerged |
| `feat/win-b2-t7-17-legacy-links` | unmerged |
| `feat/win-b2-t9-01-import-dryrun` | unmerged |
| `feat/win-b2-t9-02-external-holds` | unmerged |
| `feat/win-b3-t7-07-refunds-model` | unmerged |
| `feat/win-b3-t7-08-my-bookings-view` | unmerged |
| `feat/win-b3-t7-15-payment-links` | unmerged |
| `feat/win-b3-t7-16-analytics` | unmerged |
| `feat/win-t7-02-booking-site-and-public-catalogue` | unmerged |
| `feat/win-t7-03-client-accounts-by-verified-email` | unmerged |
| `feat/win-t7-04-requests-and-staff-queue` | unmerged |
| `feat/windows-t2-23-product-overbooking` | unmerged |
| `feat/2026-10-16-rentals-selection-header` | unmerged |
| `feature/business-mail-workspace` | new / unresolved |
| `feature/today-smart-attention-option-a` | unmerged |
| `fix/T0-10-mock-safe-tests-current-main` | unmerged |
| `fix/T0-11-current-main-local-gates` | unmerged |
| `fix/T4-07-delivery-zone-money-rls-0205` | unmerged |
| `fix/acceptance-citations-2026-11-22` | unmerged |
| `fix/booking-intake-guard-20261205` | new / unresolved |
| `fix/booking-kathmandu-date-defaults-20261121` | unmerged |
| `fix/booqable-calendar-refresh-20261205` | new / unresolved |
| `fix/booqable-hold-boundary-20261205` | new / unresolved |
| `fix/calendar-p0-resource-reschedule` | unmerged |
| `fix/cancellation-boundary-promotion-440` | active PR |
| `fix/cancellation-finance-truthfulness-445` | active PR |
| `fix/cancellation-settlement-truth-20261125` | active PR |
| `fix/cancelled-custody-stage-440` | active PR |
| `fix/cancelled-handover-session-440` | active PR |
| `fix/cancelled-serial-unit-pickup-440` | active PR |
| `fix/checkbox-multi-filters-20261125` | active PR |
| `fix/ci-electron-local-guard-command-20261112` | unmerged |
| `fix/ci-jsx-duplicate-attributes-1005` | unmerged |
| `fix/ci-law17-client-copy-20261104` | unmerged |
| `fix/ci-law17-new-rental-submit-20261126` | active PR |
| `fix/ci-localization-assertions-20261106` | unmerged |
| `fix/ci-mac-setup-node-cache-hang-20261117` | unmerged |
| `fix/ci-main-after-t5-13-20261108` | protected/recovery |
| `fix/ci-main-i18n-assertions-20261105` | unmerged |
| `fix/ci-main-required-check-on-mac-20261111` | unmerged |
| `fix/ci-main-template-capability-20261109` | unmerged |
| `fix/ci-mock-tests-and-baseline-2026-10-14` | unmerged |
| `fix/ci-required-check-docs-only-20261204` | new / unresolved |
| `fix/ci-t5-13-six-assertions-20261108` | unmerged |
| `fix/ci-t104-doc-test-20261120` | unmerged |
| `fix/ci-windows-smoke-manual-20261112` | unmerged |
| `fix/clients-one-search` | unmerged |
| `fix/cloudflare-workers-preview-spa-config-20261126` | active PR |
| `fix/compact-status-pills-20261125` | active PR |
| `fix/crew-mobile-roster-compact-20261203` | active PR |
| `fix/custody-reconciled-440-20261125` | active PR |
| `fix/demo-login-recovery-20261129` | active PR |
| `fix/disposable-operations-assertions-20261129` | active PR |
| `fix/docs-t711-one-way-domain-cutover-20261121` | unmerged |
| `fix/email-inactive-recipient-20261204` | new / unresolved |
| `fix/email-rejection-fixture-20261202` | unmerged |
| `fix/email-rpc-least-privilege-mock-stop-20261126` | active PR |
| `fix/email-runtime-test-boundary-20261202` | unmerged |
| `fix/expired-push-device-guard-20261201` | active PR |
| `fix/handover-hydration-unsaved-navigation-443` | active PR |
| `fix/integration-runtime-regressions-20261202` | unmerged |
| `fix/inventory-n7-status-pills-20261203` | active PR |
| `fix/inventory-responsive-selection-20261126` | active PR |
| `fix/law-cancel-fee-validation-20261125` | active PR |
| `fix/law-discount-nonfinite-20261125` | active PR |
| `fix/main-green-20261103` | unmerged |
| `fix/mobile-bookings-layout-20261125` | active PR |
| `fix/mobile-dispatch-preview-20261125` | active PR |
| `fix/notification-dispatch-guards-20261130` | active PR |
| `fix/notification-replay-guard-20261201` | active PR |
| `fix/offline-durability-2026-10-19` | unmerged |
| `fix/offline-storage-status-20261202` | active PR |
| `fix/operations-cases-filter-isolation-20261125` | active PR |
| `fix/operations-shell-lifecycle-and-redirects` | unmerged |
| `fix/p0-sales-vat-truth-20261018` | unmerged |
| `fix/p0-t3-29-refund-credit-authorization-20261120` | unmerged |
| `fix/partner-stock-read-contract-20261125` | active PR |
| `fix/payment-hold-link-ui-20261125` | active PR |
| `fix/playwright-staging-safety-20261125` | active PR |
| `fix/push-rpc-least-privilege-20261130` | active PR |
| `fix/push-subscription-ownership-20261130` | active PR |
| `fix/rental-card-responsive-layout-20261125` | active PR |
| `fix/rental-navigation-links-2026-10-14` | unmerged |
| `fix/rentals-mobile-search-resize-20261203` | active PR |
| `fix/responsive-bulk-action-toolbar-20261125` | active PR |
| `fix/restore-evidence-fail-closed-20261203` | unmerged |
| `fix/rls-0241-clash-at-risk-least-privilege` | unmerged |
| `fix/scoped-delivery-digest-20261201` | unmerged |
| `fix/screenlock-native-confirm-20261104` | unmerged |
| `fix/security-electron-safe-storage-ipc-20261112` | unmerged |
| `fix/security-verified-staff-switch-20261112` | unmerged |
| `fix/security-vite-ghsa-p4f5-76q4-ffq7` | unmerged |
| `fix/session-evidence-fail-closed` | unmerged |
| `fix/settings-responsive-navigation-20261125` | active PR |
| `fix/settings-responsive-navigation-20261126` | active PR |
| `fix/shell-native-confirm` | unmerged |
| `fix/shell-native-confirm-current-main-20261103` | unmerged |
| `fix/staging-inventory-0255-digest` | unmerged |
| `fix/staging-inventory-cancellation-drift-20261125` | active PR |
| `fix/submit-request-paisa` | unmerged |
| `fix/t0-09-ci-gate-drift-20261121` | unmerged |
| `fix/t1-08-hosted-acceptance-truth-20261123` | unmerged |
| `fix/t1-17-migration-0267-status-truth-20261123` | unmerged |
| `fix/t1-17-real-mfa-security-repair-20261123` | unmerged |
| `fix/t2-07-reset-needed-next-fail-closed` | unmerged |
| `fix/t2-08-real-qr-and-code128-labels` | unmerged |
| `fix/t3-13-subrental-partner-validation` | unmerged |
| `fix/t3-17-fail-closed-extension-clash` | protected/recovery |
| `fix/t3-19-scanner-burst-and-conflict` | unmerged |
| `fix/t3-20-receivables-aging-basis` | unmerged |
| `fix/t3-23-monthly-pack-bill-photos` | unmerged |
| `fix/t4-09-route-branch-hardening-0209` | unmerged |
| `fix/t7-payment-intent-owner-auth-20261121` | unmerged |
| `fix/t7-request-view-tenant-isolation-20261121` | unmerged |
| `fix/t8-06-crew-overtime-actor-validation` | unmerged |
| `fix/t9-01-fail-closed-reconcile-20261122` | unmerged |
| `fix/t9-02-db-external-holds-20261122` | protected/recovery |
| `fix/t9-02-external-holds-repair-20261122` | unmerged |
| `fix/t703-private-id-document-permissions-20261121` | unmerged |
| `fix/t705-fonepay-verifier-fail-closed-20261121` | unmerged |
| `fix/t705-payment-allocation-service-only-20261121` | unmerged |
| `fix/t707-refunded-intent-terminal-20261121` | unmerged |
| `fix/tablet-login-hit-test-20261129` | unmerged |
| `fix/transactional-email-security-batch-20261202` | unmerged |
| `fix/turnstile-durable-limits-20261205` | new / unresolved |
| `fix/turnstile-siteverify-20261204` | new / unresolved |
| `fix/unit-tests-mock-env` | unmerged |
| `fix/ux-calendar-feed-url-20261106` | unmerged |
| `fix/ux-evidence-real-files-20261106` | unmerged |
| `fix/ux-filter-touch-targets-20261106` | unmerged |
| `fix/ux-freshness-timestamp-20261106` | unmerged |
| `fix/ux-push-subscription-truth-20261106` | unmerged |
| `fix/ux-real-qr-barcode-labels-20261106` | unmerged |
| `fix/ux-scanner-floor-outcome-20261106` | unmerged |
| `fix/week2-matrix-ts-unused-imports` | unmerged |
| `fix/2026-10-14-client-reports-live-only` | unmerged |
| `fix/2026-10-14-unified-button-positions` | unmerged |
| `fix/2026-10-15-phase1-header-action-gates` | unmerged |
| `fix/2026-10-18-baseline-and-audit-repairs` | unmerged |
| `fix/2026-11-01-ci-team-notes-delivery-tests` | unmerged |
| `fix/2026-11-01-driver-client-view-rls-regression` | unmerged |
| `fix/2026-11-01-driver-client-view-scope-0203` | unmerged |
| `fix/2026-11-01-equipment-preview-current-main` | unmerged |
| `fix/2026-11-01-extend-session-identity-branch` | unmerged |
| `fix/2026-11-01-invoice-resync-execute` | unmerged |
| `fix/2026-11-01-minimal-main-ci-repair` | unmerged |
| `fix/2026-11-01-reservation-fail-closed` | unmerged |
| `fix/2026-11-01-restore-equipment-unsaved-preview` | unmerged |
| `fix/2026-11-01-rider-crypto-and-regression-gates` | unmerged |
| `fix/2026-11-01-rider-l47-secure-issuance-test` | unmerged |
| `fix/2026-11-01-team-notes-all-internal-staff` | unmerged |
| `fix/2026-11-02-availability-fail-closed` | unmerged |
| `fix/2026-11-02-ci-coverage-timeout-35min` | unmerged |
| `fix/2026-11-02-ecc-invoice-extension-auth` | unmerged |
| `fix/2026-11-02-hold-auth-0204` | unmerged |
| `gh-pages` | unmerged |
| `integration/bsec-backend-12-batches-20261129` | active PR |
| `integration/custody-qc-signed-handover-20261126` | active PR |
| `integration/handover-physical-pickup-verified-20261125` | unmerged |
| `integration/handover-verified-candidate-20261125` | unmerged |
| `integration/launch-law-repairs-20261125` | active PR |
| `integration/launch-rule-safeguards-20261125` | active PR |
| `integration/notification-security-consolidated-20261201` | active PR |
| `integration/payment-expense-verification-20261125` | active PR |
| `integration/physical-pickup-after-handover-20261125` | unmerged |
| `integration/responsive-ui-20261125` | active PR |
| `lane-a/ST-01-unit-label-export` | new / unresolved |
| `lane-a/T0-03-open-pull-request-triage` | unmerged |
| `lane-a/T0-04-branch-inventory-20261204` | new / unresolved |
| `lane-a/T0-04-remote-branch-triage-20261116` | unmerged |
| `lane-a/T0-04-roadmap-infrastructure-20261203` | new / unresolved |
| `lane-a/T0-10-safe-mock-test-runner` | unmerged |
| `lane-a/T0-11-local-gates` | unmerged |
| `lane-a/T0-booking-holds-reconcile-20261205` | new / unresolved |
| `lane-a/T0-roadmap-95-integration-20261203` | new / unresolved |
| `lane-a/T0-roadmap-release-blockers-20261204` | new / unresolved |
| `lane-a/T0-security-notification-runtime` | active PR |
| `lane-a/T0-vitest-security-20261201` | active PR |
| `lane-a/T1-01-backup-verification-20261116` | protected/recovery |
| `lane-a/T1-02-free-staging-preflight-20261116` | unmerged |
| `lane-a/T1-02-staging-readiness-20261116` | unmerged |
| `lane-a/T1-03-ledger-reconciliation-20261116` | unmerged |
| `lane-a/T1-05-nine-role-staging-harness` | unmerged |
| `lane-a/T1-06-storage-privacy-isolation` | unmerged |
| `lane-a/T1-07-hosting-configuration` | unmerged |
| `lane-a/T1-08-safe-error-monitoring` | unmerged |
| `lane-a/T1-12-backups-and-recovery-as-a-routine` | protected/recovery |
| `lane-a/T1-12-routine-backup-recovery-20261116` | protected/recovery |
| `lane-a/T1-14-first-load-p0-warehouse` | new / unresolved |
| `lane-a/T1-14-loading-route-performance` | unmerged |
| `lane-a/T1-18-sign-in-events-and-new-device` | unmerged |
| `lane-a/T1-infra-wave-a-readiness` | unmerged |
| `lane-a/T2-17-unit-editor-permissions-preflight` | unmerged |
| `lane-a/T2-18-finish-evidence-capture-what-t2-16` | unmerged |
| `lane-a/T2-19-signature-at-return-when-flagged` | protected/recovery |
| `lane-a/T2-20-floor-adds-consumables-at-pack-and` | protected/recovery |
| `lane-a/T2-21-planned-downtime-with-a-reason` | unmerged |
| `lane-a/T5-email-active-recipient-20261204` | new / unresolved |
| `lane-a/T8-01-load-babin-s-plans` | unmerged |
| `lane-a/T8-05-member-benefits-at-booking` | unmerged |
| `lane-a/T8-06-crew-overtime-ui` | unmerged |
| `lane-a/T9-04-cutover-evidence-20261203` | new / unresolved |
| `lane-a/t1-09-email-evidence-20261122` | unmerged |
| `lane-a/t9-01-booqable-migration-reconciliation-20261122` | unmerged |
| `lane-b/T4-04-team-notes` | unmerged |
| `lane-b/T4-05-shift-handovers` | unmerged |
| `lane-b/assigned-cards-verification` | unmerged |
| `lane-b/card-1-duplicate-quick-actions` | unmerged |
| `lane-b/card-3-ui-clean-up` | unmerged |
| `lane-b/card-5-graphite-paper-repaint` | unmerged |
| `lane-b/card-6-technician-new-rental` | unmerged |
| `lane-b/card-7-reports-5-groups` | unmerged |
| `lane-b/card-8-inventory-clients-more` | unmerged |
| `lane-b/card-9-search-header-palette` | unmerged |
| `lane-b/card-10-settings-admin-group` | unmerged |
| `lane-b/card-e1-sidebar-per-role` | unmerged |
| `lane-b/card-e2-today-glance` | unmerged |
| `lane-b/card-e3-booking-detail-tabs` | unmerged |
| `lane-b/card-e4-floor-screens` | unmerged |
| `lane-b/card-e5-delivery-simplification` | unmerged |
| `lane-b/card-e6-calendar-simple-month` | unmerged |
| `lane-b/card-e7-finance-tabs` | unmerged |
| `lane-b/ux-polish-forgiveness-and-sync` | unmerged |
| `lane-c/T3-03-cancellation-fee-tiers` | unmerged |
| `lane-c/T3-06-invoice-and-agreement-documents` | unmerged |
| `lane-c/T3-07-expense-payment-authority` | protected/recovery |
| `lane-c/T3-19-scan-add-equipment` | unmerged |
| `lane-c/T3-20-who-owes` | protected/recovery |
| `lane-c/T3-24-quick-expense-bill-photo` | unmerged |
| `lane-c/T3-31-acceptance-checks` | unmerged |
| `lane-c/T3-31-counter-sale` | unmerged |
| `lane-c/T7-05-online-payment-fonepay-first` | unmerged |
| `lane-c/T7-06-esewa-and-khalti` | unmerged |
| `lane-c/T7-08-my-bookings` | unmerged |
| `lane-c/T7-09-bot-and-abuse-protection` | unmerged |
| `lane-c/T7-12-recommended-items` | unmerged |
| `lane-c/T7-13-products-with-options-on-one-page` | unmerged |
| `lane-c/T7-14-away-switch-for-online-booking` | unmerged |
| `lane-c/T7-15-payment-link-from-any-booking` | unmerged |
| `lane-c/T7-16-store-analytics-ga4-and-meta-pixel` | unmerged |
| `lane-c/T7-17-old-store-links-open-the-same` | unmerged |
| `lane-c/T7-full-stack-reconciliation` | unmerged |
| `lane-c/acceptance-evidence-t7-t3-20261122` | unmerged |
| `lane-c/card-2-booking-conflict-modal` | unmerged |
| `lane-c/settings-editable-permissions` | unmerged |
| `lane-c/141-secure-storage-ipc-sanitization` | protected/recovery |
| `lane-nemotron/nem-02-role-security` | unmerged |
| `mac/T2-20-floor-consumables` | unmerged |
| `mac/T3-10-after-hours-line` | unmerged |
| `mac/T3-29-clashing-extensions` | unmerged |
| `main` | default |
| `merge/codex-into-main-2026-10-12` | unmerged |
| `merge/codex-step1-into-main` | unmerged |
| `o-31-label-qr-record` | new / unresolved |
| `perf/ci-one-run-per-pr-offline-install` | unmerged |
| `perf/supabase-targeted-query-tuning-20261123` | unmerged |
| `playwright-booking-followon-20261206` | new / unresolved |
| `playwright-disposable-20261127` | protected/recovery |
| `playwright-disposable-combined-20261202` | unmerged |
| `playwright-disposable-roadmap-95-20261203` | new / unresolved |
| `playwright-disposable-role-boundaries-20261203` | unmerged |
| `pr-6` | unmerged |
| `pr-7` | unmerged |
| `pr-19` | unmerged |
| `rebase/pr-28` | unmerged |
| `rebase/ux-2026-11-03-filter-chip-touch-target-1100` | unmerged |
| `rebase/ux-2026-11-03-mobile-search-ime-0600` | unmerged |
| `rebase/ux-2026-11-03-quantity-stepper-ime` | unmerged |
| `rebase/ux-2026-11-03-service-warning-a11y` | unmerged |
| `reconcile/T0-11-on-main-20261102` | unmerged |
| `reconcile/T4-07-delivery-money-current-main-20261102` | unmerged |
| `reconcile_t3_cards` | protected/recovery |
| `recovered/ag/repair-pr-93` | new / unresolved |
| `recovered/ag/repair-pr-101` | new / unresolved |
| `recovered/ag/repair-pr-103` | new / unresolved |
| `recovered/ag/repair-pr-104` | new / unresolved |
| `recovered/apply_pr150_patch` | new / unresolved |
| `recovered/babin_rentals_scanner_t3_19` | new / unresolved |
| `recovered/backup/T4-05-shift-handover-db98d26c` | new / unresolved |
| `recovered/backup/T4-06-export-df3c877f` | new / unresolved |
| `recovered/backup/feat-t7-13-option-picker-ui-pre-rebase` | new / unresolved |
| `recovered/backup/feat-t7-14-20261122` | new / unresolved |
| `recovered/backup/lane-b-with-t5` | new / unresolved |
| `recovered/backup/pr-28-before-rebase` | new / unresolved |
| `recovered/backup/pr-255-before-reconcile` | new / unresolved |
| `recovered/backup/t7-07-pre-rebase` | new / unresolved |
| `recovered/backup-lane-c-t7` | new / unresolved |
| `recovered/claude/app-improvements-57a6e7` | new / unresolved |
| `recovered/claude/babin-rentals-os-verify-957d27` | new / unresolved |
| `recovered/claude/babin-rentals-spec-review-8d330f` | new / unresolved |
| `recovered/claude/extend-rental-labels` | new / unresolved |
| `recovered/claude/fix-main-gates-security-contracts` | new / unresolved |
| `recovered/claude/hungry-gauss-e46f5d` | new / unresolved |
| `recovered/claude/intelligent-ptolemy-050b04` | new / unresolved |
| `recovered/claude/loving-tesla-99d1de` | new / unresolved |
| `recovered/claude/main-branch-setup-5c3c4f` | new / unresolved |
| `recovered/claude/md-brief-gaps` | new / unresolved |
| `recovered/claude/modest-hypatia-b79e4e` | new / unresolved |
| `recovered/claude/modest-neumann-ccc071` | new / unresolved |
| `recovered/claude/nervous-swartz-57bbce` | new / unresolved |
| `recovered/claude/peaceful-grothendieck-10d979` | new / unresolved |
| `recovered/claude/rental-workspace-files-review-30ac3a` | new / unresolved |
| `recovered/claude/shadcn-ui-patterns-96cb4c` | new / unresolved |
| `recovered/claude/top-ten-ui-ux-problems-e99d4d` | new / unresolved |
| `recovered/claude/unruffled-hugle-26ac0d` | new / unresolved |
| `recovered/claude/verify-957d27-r4-generic-refusal` | new / unresolved |
| `recovered/claude/verify-ai-generated-files-330a02` | new / unresolved |
| `recovered/claude/work-tree-feature-copy-2eb747` | new / unresolved |
| `recovered/claude/zen-swartz-228eaa` | new / unresolved |
| `recovered/docs/live-migration-drift` | new / unresolved |
| `recovered/docs/reconcile-merged-t3-cards` | new / unresolved |
| `recovered/docs/rental-protection-sop-20261124` | new / unresolved |
| `recovered/docs/rules-consolidation-20261104` | new / unresolved |
| `recovered/docs/rulings-2026-11-09` | new / unresolved |
| `recovered/docs/t3-10-after-hours-decision` | new / unresolved |
| `recovered/feat/all-surface-ui-coverage-20261024` | new / unresolved |
| `recovered/feat/intelligence-training-center-eval-shell` | new / unresolved |
| `recovered/feat/inventory-workbar-alignment` | new / unresolved |
| `recovered/feat/launch-migrations-2026-11-22` | new / unresolved |
| `recovered/feat/launch-sprint-b-public-catalogue` | new / unresolved |
| `recovered/feat/launch-sprint-c-client-portal` | new / unresolved |
| `recovered/feat/operations-workbar-alignment` | new / unresolved |
| `recovered/feat/r-9-6-cancellation-policy` | new / unresolved |
| `recovered/feat/r-9-8-driver-handover` | new / unresolved |
| `recovered/feat/r-9-10-purchase-limit` | new / unresolved |
| `recovered/feat/r-9-12-accounts-reversals` | new / unresolved |
| `recovered/feat/r-9-13-coordinator-crew-equipment` | new / unresolved |
| `recovered/feat/reconcile-t7-suite` | new / unresolved |
| `recovered/feat/revenue-ux-month-to-date-labels` | new / unresolved |
| `recovered/feat/t7-02-booking-site-and-public-catalogue` | new / unresolved |
| `recovered/feat/t7-online-booking-touch-and-a11y-polish` | new / unresolved |
| `recovered/feat/unified-record-workspace-manage-stock` | new / unresolved |
| `recovered/ff-merge` | new / unresolved |
| `recovered/fix/main-ci-0270-payapi-rental-submit` | new / unresolved |
| `recovered/fix/t3-17-fail-closed-extension-clash` | new / unresolved |
| `recovered/frontend_engineering_audit` | new / unresolved |
| `recovered/hollow_halo_leaps_03h32` | new / unresolved |
| `recovered/lane-a/T0-03-triage-refresh` | new / unresolved |
| `recovered/lane-a/T0-04-branch-inventory-20261126` | new / unresolved |
| `recovered/lane-a/T0-04-branch-triage` | new / unresolved |
| `recovered/lane-a/T0-13-vitest-security-refresh` | new / unresolved |
| `recovered/lane-a/T1-03-ledger-reconciliation` | new / unresolved |
| `recovered/lane-a/T1-04-batch-0-close-the-six-anonymous` | new / unresolved |
| `recovered/lane-a/T1-10-live-batches-babin-applies` | new / unresolved |
| `recovered/lane-a/T1-15-switch-user-with-name-plus-pin` | new / unresolved |
| `recovered/lane-a/T1-17-two-step-sign-in-for-every` | new / unresolved |
| `recovered/lane-a/T1-18-sign-in-events-and-new-device` | new / unresolved |
| `recovered/lane-a/T2-12-id-collectors-review` | new / unresolved |
| `recovered/lane-a/T2-18-finish-evidence-capture-what-t2-16` | new / unresolved |
| `recovered/lane-a/T2-19-integration-review` | new / unresolved |
| `recovered/lane-a/T2-19-signature-at-return-when-damage-is` | new / unresolved |
| `recovered/lane-a/T2-20-confirmation-followup` | new / unresolved |
| `recovered/lane-a/T2-20-integration-review` | new / unresolved |
| `recovered/lane-a/T2-20-pack-handover-consumables` | new / unresolved |
| `recovered/lane-a/T2-22-current-audit` | new / unresolved |
| `recovered/lane-a/T2-23-allow-overbooking-on-chosen-products` | new / unresolved |
| `recovered/lane-a/T2-24-partner-stock-ui-copy` | new / unresolved |
| `recovered/lane-a/T2-25-print-every-line-the-pick-list` | new / unresolved |
| `recovered/lane-a/T2-intel-cards-polish` | new / unresolved |
| `recovered/lane-a/T8-03-change-plan-with-credit-for-unused` | new / unresolved |
| `recovered/lane-a/T9-01-catalogue-import` | new / unresolved |
| `recovered/lane-a/T9-01-catalogue-reconciliation` | new / unresolved |
| `recovered/lane-a/T9-02-booqable-rentals-block-the-os-calendar` | new / unresolved |
| `recovered/lane-a/T9-02-current-main-integration` | new / unresolved |
| `recovered/lane-a/T9-03-reconciliation-ruling-20261126` | new / unresolved |
| `recovered/lane-a/phone-normalization-977` | new / unresolved |
| `recovered/lane-b/T4-01-delivery-dispatch-on-the-database` | new / unresolved |
| `recovered/lane-b/T4-02-reschedule-a-delivery` | new / unresolved |
| `recovered/lane-b/T4-03-delivery-proof` | new / unresolved |
| `recovered/lane-b/T4-03-proof-of-delivery` | new / unresolved |
| `recovered/lane-b/T4-07-zones-gate-fixup` | new / unresolved |
| `recovered/lane-b/T4-07-zones-migration` | new / unresolved |
| `recovered/lane-b/T4-08-one-time-rider-link` | new / unresolved |
| `recovered/lane-b/T5-02-notification-centre` | new / unresolved |
| `recovered/lane-b/integrated-t3-counter-sale` | new / unresolved |
| `recovered/lane-c/T3-01-re-book` | new / unresolved |
| `recovered/lane-c/T3-07-expense-payment-authority` | new / unresolved |
| `recovered/lane-c/T3-09-structure-priced-bookings-reproduce-on-the` | new / unresolved |
| `recovered/lane-c/T3-10-screen-check-fixes` | new / unresolved |
| `recovered/lane-c/T3-17-extend-rental-two-taps` | new / unresolved |
| `recovered/lane-c/T3-17-preview-acceptance-fix` | new / unresolved |
| `recovered/lane-c/T3-17-preview-current` | new / unresolved |
| `recovered/lane-c/T3-22-availability-in-two-taps` | new / unresolved |
| `recovered/lane-c/T3-29-credit-security-226` | new / unresolved |
| `recovered/lane-c/T3-booking-form-parity` | new / unresolved |
| `recovered/lane-c/T7-03-client-accounts-by-verified-email` | new / unresolved |
| `recovered/lane-c/T7-03-online-booking-requests-and-client-portal` | new / unresolved |
| `recovered/lane-c/T7-06-esewa-and-khalti` | new / unresolved |
| `recovered/lane-c/T7-15-payment-link-from-any-booking` | new / unresolved |
| `recovered/lane-c/T7-16-store-analytics` | new / unresolved |
| `recovered/lane-c/repair-t3-17-extend-rental-clash` | new / unresolved |
| `recovered/lane-nemotron/qa-lifecycle-gaps` | new / unresolved |
| `recovered/merge/codex-step1-into-main` | new / unresolved |
| `recovered/merge-test` | new / unresolved |
| `recovered/park/main-checkout-uncommitted-20261102-b` | new / unresolved |
| `recovered/park/main-checkout-uncommitted-20261102-d` | new / unresolved |
| `recovered/park/main-checkout-uncommitted-20261102-e` | new / unresolved |
| `recovered/park/main-checkout-uncommitted-20261102` | new / unresolved |
| `recovered/pr-17` | new / unresolved |
| `recovered/pr-96` | new / unresolved |
| `recovered/pr-161` | new / unresolved |
| `recovered/pr-162` | new / unresolved |
| `recovered/repair/pr-80-t2-18` | new / unresolved |
| `recovered/repair/pr-90-t2-17` | new / unresolved |
| `recovered/run_local_host_ip` | new / unresolved |
| `recovered/test/playwright-p0-acceptance` | new / unresolved |
| `recovered/test/pr338` | new / unresolved |
| `recovered/test-pr-238` | new / unresolved |
| `recovered/uncommitted-20261205` | new / unresolved |
| `recovered/verify_main_ci_mac` | new / unresolved |
| `recovered/wip/main-phase9-offline-2026-10-08` | new / unresolved |
| `recovered/wip/online-booking-request-pay-link` | new / unresolved |
| `refactor/queries-cast-helpers` | verified-merged |
| `repair/pr-7-client-reports` | unmerged |
| `repair/pr-53-invoice-extension-auth` | unmerged |
| `repair/pr-54-availability-fail-closed` | unmerged |
| `repair/pr-55-hold-auth` | unmerged |
| `repair/pr-59-driver-rls-regressions` | unmerged |
| `repair/pr-91-rules-consolidation` | unmerged |
| `repair/pr-126-dedup-quick-actions` | unmerged |
| `repair/pr-129-booking-conflict-modal` | unmerged |
| `repair/team-notes-all-roles-reconcile` | unmerged |
| `repaired/pr-179-staging-preflight` | unmerged |
| `repaired/pr-219-ird-ebilling-paper-vat` | unmerged |
| `repaired/pr-225-rls-0241-least-privilege` | protected/recovery |
| `review/booking-holds-consolidated-20261205` | new / unresolved |
| `review/2026-11-01-staff-copy-and-default-time-tests` | unmerged |
| `security/win-b2-t1-17-money-role-mfa` | unmerged |
| `security/win-b2-t1-18-login-audit` | unmerged |
| `security/win-b2-t7-09-abuse-protection` | unmerged |
| `security/win-b3-t1-04-anon-rpcs` | unmerged |
| `security/win-t7-10-online-booking-n7-review` | unmerged |
| `security/2026-11-01-rider-token-issuance-idempotency` | unmerged |
| `security/2026-11-01-rider-token-privilege-lockdown` | unmerged |
| `step1-foundation` | protected/recovery |
| `test/bsec-nine-role-storage-20261129` | unmerged |
| `test/cancellation-branch-boundary-440` | active PR |
| `test/cancellation-ledger-baseline-445` | active PR |
| `test/cancellation-serial-unit-boundary-440` | active PR |
| `test/cancellation-session-completion-boundary-440` | active PR |
| `test/cancellation-settlement-matrix-445` | active PR |
| `test/cancellation-two-session-440` | active PR |
| `test/cancelled-custody-stage-440` | active PR |
| `test/disposable-expense-persistence-20261125` | active PR |
| `test/disposable-rental-draft-20261125` | active PR |
| `test/floor-qc-truthful-verification-20261125` | active PR |
| `test/full-return-reset-close-20261126` | active PR |
| `test/operations-custody-443` | unmerged |
| `test/operations-handover-acceptance-443` | active PR |
| `test/operations-popup-navigation-20261125` | active PR |
| `test/p0-finance-custody-baseline-20261129` | unmerged |
| `test/partial-pickup-second-session-443-20261126` | active PR |
| `test/partial-quantity-pickup-443` | unmerged |
| `test/payment-client-isolation-20261125` | active PR |
| `test/payment-hold-existing-links-430` | active PR |
| `test/physical-pickup-cancellation-race-440` | active PR |
| `test/playwright-e2e` | active PR |
| `test/whole-app-refinement-20261125` | active PR |
| `test/2026-11-02-local-auth-postgrest-gate` | unmerged |
| `upload/babin-rentals-os-2026-10-13` | unmerged |
| `ux/2026-11-03-filter-chip-touch-target-1100` | unmerged |
| `ux/2026-11-03-filter-section-single-toggle-0500` | unmerged |
| `ux/2026-11-03-filterbar-inert-options` | unmerged |
| `ux/2026-11-03-freshness-invalid-timestamp` | unmerged |
| `ux/2026-11-03-inspector-keyboard-guard` | unmerged |
| `ux/2026-11-03-mobile-search-ime-0600` | unmerged |
| `ux/2026-11-03-quantity-stepper-ime` | unmerged |
| `ux/2026-11-03-search-ime-guard` | unmerged |
| `ux/2026-11-03-service-warning-a11y` | unmerged |
| `verify/handover-hydration-443` | unmerged |
| `verify/mac-booking-567-20261209` | new / unresolved |
| `verify/mac-dependency-audit-20261209` | new / unresolved |
| `verify/mac-dependency-patch-20261209` | new / unresolved |
| `verify/mac-disposable-preflight-20261209` | new / unresolved |
| `verify/p0-npm-repair-20261203` | unmerged |
| `wip/app-audit-20261124-20261127` | active PR |
| `wip/babin-rentals-os-t2-17-20261127` | active PR |
| `wip/cadra-responsive-ui-20261127` | active PR |
| `wip/codex-lane-side-todos-0dcf86-20261127` | active PR |
| `wip/guarded-branch-integration-20261024-20261127` | active PR |
| `wip/main-loose-2026-10-08` | unmerged |
| `wip/main-phase9-offline-2026-10-08` | unmerged |
| `wip/partial-pickup-quantity-20261127` | active PR |
| `wip/t0-03-pr81-check-20261127` | active PR |
| `wip/t1-14-desktop-performance-20261127` | active PR |
| `wip/t2-12-id-collectors-20261127` | active PR |
| `wip/t2-22-turnaround-design-20261127` | active PR |
| `wip/t3-02-deposit-setup-20261127` | active PR |
| `wip/t3-13-truthful-subrent-20261127` | active PR |
| `wip/t3-14-draft-resync-integrity-20261127` | active PR |
| `wip/t3-18-security-repair-20261127` | active PR |
| `wip/t3-19-scan-unit-repair-20261127` | active PR |
| `wip/t7-10-backend-verification-20261127` | active PR |
| `wip/tds-rulings-20261127` | active PR |
| `wip/verified-release-checkpoint-20261127` | active PR |
| `wip/windows_batch_product_variants-20261127` | active PR |

## Appendix C — previously listed names absent from current snapshot
- `a11y/jsx-lint-fixes`
- `audit/acceptance-status-evidence-20261122`
- `audit/eight-card-acceptance-verification-20261121`
- `audit/eight-card-acceptance-verify`
- `audit/windows-t1-02-staging-apply-draft-20261120`
- `ci/dual-full-ci-main`
- `ci/verify-contracts-fix`
- `ci/verify-fix-e111ca56`
- `claude/file-update-d4b7b1`
- `claude/rental-workspace-files-review-30ac3a`
- `claude/revenue-coordinator-gate-2026-11-19`
- `docs/advance-remaining-acceptance-cards-20261120`
- `docs/ai01-api-discovery-20261126`
- `docs/counter-dual-entry-trial-runbook`
- `docs/reconcile-merged-cards-t1-t3-truth`
- `docs/sticker-station-universal-qr-20261126`
- `docs/supabase-staging-preflight-20261102`
- `docs/t0-09-ci-policy-reconcile-20261121`
- `docs/t0-09-green-ci-and-protection-gap-20261121`
- `docs/t1-02-staging-readonly-reconcile-20261121`
- `docs/t1-04-production-rpc-grants-audit-20261121`
- `docs/t7-01-t3-23-acceptance-reconcile-20261121`
- `feat/day-x-launch-runbook-and-ui-hardening`
- `feat/delivery-grid-and-nepali-reconciled`
- `feat/launch-migrations-2026-11-22`
- `feat/t7-14-away-switch-20261122`
- `feat/ui-kpi-captions-and-movement-counts`
- `feat/week4-cutover-dry-run-and-smoke-test-protocol`
- `feat/week5-release-candidate-manifest-and-disaster-recovery`
- `fix/booking-request-link-retry-20261125`
- `fix/ci-dedupe-and-parallel-runner-plan-20261106`
- `fix/ci-staging-inventory-258`
- `fix/contrast-theme-roadmap-status-truth`
- `fix/creation-no-false-success-20261125`
- `fix/docs-t109-resend-dns-provider-generated-20261121`
- `fix/handover-hydration-dirty-443`
- `fix/operations-submit-settlement-20261125`
- `fix/p0-restore-main-ci-rental-submit-law17`
- `fix/payment-database-hold-20261125`
- `fix/payment-fail-closed-20261125`
- `fix/pr-35-rider-crypto-failclosed`
- `fix/resend-staging-recipient-guard-20261126`
- `fix/security-public-availability-visibility-20261121`
- `fix/supabase-backend-stabilization-20261125`
- `fix/t1-03-migration-planner-fail-closed-20261121`
- `fix/T1-16-truthful-settings-toggles`
- `fix/T7-02-public-catalogue-availability-failclosed-20261123`
- `fix/t703-kyc-desk-role-hardening`
- `fix/week3-acceptance-typecheck`
- `integration/combined-launch-candidate-20261125`
- `integration/launch-consolidation-hold-20261125`
- `integration/launch-repair-20261125`
- `integration/physical-pickup-acceptance-440`
- `integration/verified-custody-qc-20261126`
- `lane-a/floor-and-consumables-acceptance`
- `lane-a/host-ops-verification-acceptance`
- `lane-a/T1-01-fresh-production-backup-plus-restore-drill`
- `lane-a/T1-02-staging-project`
- `lane-a/T1-02-T1-09-T9-01-reconcile-done`
- `lane-a/T1-04-batch-0-close-the-six-anonymous`
- `lane-a/T1-05-nine-role-seats-plus-read-only`
- `lane-a/T1-05-T2-20-staging-hosted-acceptance`
- `lane-a/T1-06-reconcile-release-documentation`
- `lane-a/T1-06-storage-scoping-accepted-on-staging`
- `lane-a/T1-06-T2-22-staging-acceptance`
- `lane-a/T1-07-cloudflare-isolated-site-builds-20261123`
- `lane-a/T1-09-email-evidence-verification`
- `lane-a/T1-09-email-from-babinrentals-com`
- `lane-a/T1-15-switch-user-with-name-plus-pin`
- `lane-a/T2-09-bluetooth-scanner-at-the-packing-bench`
- `lane-a/T2-09-main-integration`
- `lane-a/T2-13-T2-18-T7-04-staging-acceptance`
- `lane-a/T2-15-damage-found-during-reset`
- `lane-a/T2-24-partner-stock-0253`
- `lane-a/T2-25-current-main-printing`
- `lane-a/T2-staging-floor-loop-acceptance`
- `lane-a/T8-02-plans-admin-screen`
- `lane-a/T8-03-change-plan-with-credit-for-unused`
- `lane-a/T8-04-renew-a-lapsed-membership`
- `lane-a/T8-06-crew-overtime-half-or-full-day`
- `lane-a/T8-07-timesheet-by-the-day`
- `lane-a/T8-08-tds-on-crew-payouts`
- `lane-a/T8-09-staff-renting-gear`
- `lane-a/T8-09-staff-renting-gear-finish`
- `lane-a/T9-01-bring-the-catalogue-and-clients-across`
- `lane-b/card-5-graphite-repaint-glass-removal`
- `lane-b/T4-01-delivery-dispatch-on-the-database`
- `lane-b/T4-07-delivery-zones`
- `lane-b/T4-12-bulk-edit-products`
- `lane-b/T5-12-offer-emails-to-clients`
- `lane-b/T5-13-edit-email-and-document-texts`
- `lane-b/T6-02-string-catalogue-and-lint`
- `lane-b/T6-06-wave-3-back-office`
- `lane-c/acceptance-reconciliation-t3-06-t3-23`
- `lane-c/client-auth-and-cutover-holds-acceptance`
- `lane-c/T3-20-T3-23-accountant-acceptance`
- `lane-c/T3-deposits-agreements-subrent-acceptance`
- `lane-c/T3-smart-reservations`
- `lane-c/T7-07-refunds-and-reconciliation`
- `lane-c/T7-07-T7-10-reconcile-done`
- `lane-c/T7-10-security-review-the-n-7-gate`
- `lane-c/T7-11-launch`
- `lane-c/T7-online-booking-acceptance`
- `lane-nemotron/nem-03-request-perf`
- `lane-nemotron/nem-04-responsive-a11y`
- `lane-nemotron/nem-05-release-gates`
- `lane-nemotron/T4-11-report-problem-20261103`
- `preview/staff-verified-20261125`
- `reconcile_card_acceptance`
- `refactor/todo-cleanups-1-to-7`
- `review/windows-priority-reconciliation-20261122`
- `security_acceptance_audit`
- `test/supabase-role-isolation-20261123`
- `test/t3-device-emulation-current-main-20261120`
- `test/week2-core-rental-hardening-matrix`
