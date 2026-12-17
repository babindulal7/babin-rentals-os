# GLM checkpoint recovery — 17 archived WIP PRs (#575 GLM lane, 14 Dec 2026)

**Agent:** OpenCode GLM (desktop). **Branch:** `feat/glm-checkpoint-recovery-20261214` (from `origin/main@9a06308fc9da5d8f5e6d53b9b3af51e043ae2f20`, 2026-12-13).
**Scope:** recover unique, unclaimed work from the 17 archived backup checkpoints listed in #575; implement only confirmed gaps; document everything else. This is an execution record, **not** acceptance: no checkbox in #575 is ticked, nothing is merged, applied to any database, or accepted by the owner.

Method per checkpoint: pinned commit fetched and verified against the register's SHA; diffed against its own merge-base with current main; every changed file classified by blob parity (`ALREADY_PRESENT` byte-identical / `UNIQUE_MAIN_UNTOUCHED` change absent / `MISSING_IN_MAIN` file absent / `OVERLAP_BOTH_CHANGED` both moved / artifacts); differing files read as diffs (implementation + tests, not titles).

## 1. Disposition matrix (all 17)

| # | Checkpoint | Files | Disposition | Recovered here | Blocked / owner decision |
|---|---|---|---|---|---|
| 499 | T2-17 inventory permissions | 3 | **Superseded by a stronger main implementation** | — | — |
| 503 | Partial pickup quantity | 21 | **Unique — recovered (batch 1, `cf78b385`)** | migration 0298 (renumbered from 0296 per GLM-F01), floorVerb/handoverRental custody engine, HandoverWorkspace UI, 3 new test suites, lifecycle guard blocks, disposable fixtures, concurrency probe | disposable-browser run + real-concurrency probe (needs disposable local PG17) |
| 505 | T1-14 desktop performance | 23 | **Partial unique — recovered (batch 5, `7cc39566`)** | lazy CounterSaleModal/BarcodeScannerModal/@zxing, benchmark + trace scripts, perf profile doc | fresh hosted benchmark (mock numbers not claimed) |
| 506 | T2-12 ID and collectors | 19 | **Core already present** (0182, collectors, modals, tests byte-identical) | — | ID-photo **storage architecture** (checkpoint's private `client-identities` bucket vs main's evidence-file route) — owner decision |
| 507 | T2-22 turnaround design | 4 | Docs only | T2-22 design + review docs (batch 3, `99e0a363`) | design ≠ implementation; cleaning-buffer rules remain unimplemented design |
| 509 | T3-13 truthful sub-rental | 8 | **Unique guard — recovered (batch 4, `fc7d88a6`)** | sub-rental save/quote refusal + regression tests; supplier status doc | remaining T3-13 supplier-stock contract overlap with #415 needs its own card |
| 510 | T3-14 draft/resync integrity | 4 | **Checkpoint's own investigation rejects its 0244** | investigation doc (batch 3) | server-controlled provenance, legacy-ambiguity reconciliation and numbering timing stay accountant/owner-gated; main's 0254 stands |
| 512 | T3-19 scan unit repair | 3 | **Superseded** — main's scan resolution moved to `processScanToAddEquipment`; the injected-filter pattern is gone | — | scanner hardware acceptance remains deferred per register |
| 513 | T7-10 backend verification | 8 | **Already present** — checkpoint's 0273 ≡ main's `0270_email_rpc_least_privilege_and_disable_mock_payment_sends.sql` (header number only; verified line-diff = 1 comment line) | hardening runbook (batch 3) | hosted acceptance gates remain separate |
| 515 | Older release checkpoint | 22 | **Mostly landed** (0171/0172, operationsGrant/reset-boundary/calendar tests identical) | — | 0171 divergence is main's newer version; calendar/floorVerb overlaps superseded by later rulings |
| 514 | TDS rulings and client deductions | 22 | **Blocked — owner/accounting policy** | RULINGS 11-17 + 11-18 docs (batch 3) | full TDS feature (migration 0240 number now taken; actions/queries/modal/mocks) requires accountant confirmation per R-17.1; not implemented |
| 511 | T3-18 confirmed booking security | 45 | **RPC core present (main 0243 same grants/money-blind guards)**; **privacy cluster unique — recovered (batch 2, `6b1c7945`)** | clientHealthForDisplay + masked block reasons + integration; stale-bundle fix | changeBooking edit-flow UI (PriceReviewSection etc.) superseded by main's own edit flow |
| 508 | T3-02 deposit setup + broad changes | 250 | **Feature present; 98/250 files byte-identical** | — | CSV semantics divergence (0-vs-blank "decided" distinction, absent-column clear) — owner decision; i18n/email/push divergences superseded by later lanes |
| 502 | Guarded branch integration | 23 | **Landed** (0171/0172/operationsGrant/reset-boundary identical; floorVerb preflight already in main) | — | — |
| 501 | Preferred-unit and scan-add | 15 | **Superseded** by main's `scanToAddEquipment.ts` (same 1500 ms rule, availability, no-swap conflict) | RULINGS-2026-11-13-scan-unit.md (batch 3) | — |
| 500 | Cadra responsive UI + calendar | 103 | **Superseded by approved Skin** (styling/token changes; current design owns the surface) | — | none retained; no blind adoption per register |
| 498 | Cross-app audit | 214 | **Two unique high-value items — recovered (batch 6, `a830628b`)** | boot-fallback rewrite (fatal vs recoverable vs silent watchdog); authAudit actorRole + sign-out race fix + merged tests | remaining ~127 files are copy/UI tweaks superseded by later lanes; module-partitioned below |

## 2. Recovered changes (commits on this branch)

| Commit | Batch | Contents |
|---|---|---|
| `cf78b385` | 1 — custody (#503) | 0298 migration (views/guards/projection/recovery RPC, 0278+0292 revoke conventions, ledger-claimed); floorVerb handover resume + correction-aware movement reads + offline-queue refusal + seal read-back; handoverRental resumeSessionId; HandoverWorkspace picked/remaining rows + finish-recorded-handover; mock emulations; handoverQuantityRows/handoverProjection/pickupTotals suites; lifecycle guard blocks; partial fixtures; concurrency probe (explicit local opt-in) |
| `6b1c7945` | 2 — privacy (#511) | clientHealthForDisplay masking for money-blind roles; ClientQuickView/ClientCombobox/BookingClientSection integration; newRentalGuards masked block reason; stale live-bundle fix; updated clientHealth/BookingClientSection/newRentalGuards tests |
| `99e0a363` | 3 — history docs | RULINGS 2026-11-13 / 11-17 / 11-18; T3-14 investigation; T2-22 design + review; T3-13 supplier status; EMAIL_RPC_HARDENING runbook update |
| `fc7d88a6` | 4 — draft guard (#509) | Sub-rental save/quote refusal + `useNewRentalDraftSubRentalGuard` regression suite |
| `7cc39566` | 5 — perf (#505) | Lazy CounterSaleModal/BarcodeScannerModal + dynamic @zxing; benchmark + trace-import scripts; T1-14 performance profile doc |
| `a830628b` | 6 — audit + boot (#498) | authAudit actorRole + sign-out race fix; auth.tsx leaving-role mirror; boot-fallback rewrite; merged authAudit test suite |

## 3. Verification evidence (Windows local; exact commands)

All commands run in the isolated worktree `C:\Users\use\.codex\worktrees\babin-glm-recovery-20261214`, branch `feat/glm-checkpoint-recovery-20261214`, node/npm as installed; no Mac/CI claims.

| Gate | Command | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | exit 0 |
| Lint | `npm run lint` | exit 0 (0 warnings) |
| Local API guards | `npm run test:local-api-guards` | exit 0 |
| Migration integrity | `npm run test:migration-integrity` | exit 0 (296 files, 0 collisions) |
| Full unit/UI suite | `npm test` (T0-10 mock settings) | **835 files / 8741 tests passed**, 0 failed |
| DB rebuild + security gates | `npm run check:pglite` | 296/296 build; view-leak 51/0; view-write 0; function-leak 22/0; trigger-rpc 117/0; definer-hygiene 270/0; clash/RLS 3/0 |
| Lifecycle | `npm run check:lifecycle` | **104/104 green**, incl. L31 with the new guard blocks |
| Security scan | `npm run check:security` | cancellation boundary 34 PASS / 0 FAIL |
| Server contracts | `npm run test:server-contracts` | exit 0 |
| Partial return | `npm run test:partial-return` | 58/58 assertions |
| Progress lint | `npm run lint:progress` | PASS |
| Shell lint | `npm run lint:shell` | 1030 files OK |
| UI copy | `npm run lint:ui-copy` | exit 0 |
| Contrast | `npm run check:contrast` | 97/97 (light + dark) |
| Build | `npm run build` | exit 0; PWA precache 362 entries |

Known pre-existing failures verified identical on clean `origin/main@9a06308f` by baseline runs (not introduced here, not fixed here — out of the recovery lane's scope):

- `handoverCollectors.test.tsx` — "renders quick collector selection chips in SignOnGlassModal" (empty container).
- `BulkEditProductsModal.test.tsx`, `ItemCardSheet.test.tsx`, `MaintenanceJobDetail.test.tsx` — 11 failures under `npx vitest run --mode mock` (pass under `npm test`'s forced settings; environment-dependent).

## 4. Not recovered — blockers and owner decisions (honest register)

1. **TDS feature (#514)** — accounting policy. R-17.1 requires accountant confirmation of treatment before any implementation; migration number 0240 is now taken by `time_between_rentals`. Rulings docs recovered; no code written.
2. **Deposit CSV semantics (#508)** — "0 = deliberately no deposit" vs main's "0 normalizes to null", and absent-column-clear semantics, change what operators can express about product deposits. Owner product decision; main's screen/engine stand.
3. **ID-photo storage (#506)** — private `client-identities` bucket (checkpoint) vs main's evidence-file route. Changing storage for a merged feature needs an owner call on privacy architecture.
4. **Resync provenance (#510)** — the checkpoint's own investigation rejects its 0244 flag (client-writable provenance cannot establish trusted ownership; blanket legacy refusal breaks ordinary edits). Remaining design (server-controlled provenance relation, legacy ambiguity, numbering timing) is accountant/owner-gated.
5. **Partial-pickup remaining acceptance (#503)** — disposable-browser walkthrough of the two-session partial handover on a disposable stack, the real-concurrency probe (`BABIN_PICKUP_RACE_LOCAL=1` + disposable local PostgreSQL 17 cluster), and Babin's operational acceptance on staging. All DB-level behaviour is covered by check:pglite/check:lifecycle/mock suites here; no hosted or physical claim is made.
6. **Fresh hosted benchmarks (#505)** — the recovered harness is Windows-local; numbers must come from a sanctioned run, not from this recovery.
7. **#498 remaining ~127 files** — copy/UI tweaks inside modules later reworked by active lanes; adoption requires per-module fresh tests (register requirement) and belongs to module owners, not a bulk merge.
8. **#500 styling** — superseded by the approved Skin; not adopted per "no blind adoption of older styling".

## 5. Active-PR overlap check (7 open PRs at execution time)

#639 (DeepSeek cutover evidence), #638 (CI receipts), #637 (ledger 0295), #634/#636 (CFG), #633 (sample-catalogue cleanup), #574 (sticker ledger) — none touches the recovered surfaces (handover custody guards, client health privacy, sub-rental draft guard, lazy-loading, boot fallback, authAudit). Migration numbering (GLM-F01): 0296 was initially claimed here, but open draft #636 (CFG part 2) already claims **0296-0297** (booking rules, settings revisions) and #634 claims **0293-0294**; per the ledger rule the later lane renumbers. The recovered migration is now **0298** (`0298_partial_pickup_quantity_guards.sql`) and next-free is **0299**. 0297 was never used by this lane (the resync guard was rejected).

## 6. GLM-F continuation lane (14 Dec 2026)

- **F01 — migration numbering reconciled.** Open draft #636 (CFG part 2) claims **0296-0297** (`0296_booking_rules.sql`, `0297_settings_revisions_and_reasons.sql`) and #634 claims **0293-0294**; this lane's initial 0296 claim collided. Per the ledger rule the later lane renumbers: recovered migration is now `0298_partial_pickup_quantity_guards.sql`, ledger row updated with verified status, next-free is **0299**; staging-inventory drift expectation renamed; commit `266b0cc2`. Re-verified after rename: `check:pglite` chain green, `check:lifecycle` 104/104.
- **F02 — disposable Playwright failure root-caused; owner action required.** The workflow fails at job startup on every branch since ≥2026-12-13 17:53Z (~3 s, zero steps, no logs). Check-run annotation on job `151294386777` (run 49181238822, this PR's head): *"The job was not started because recent account payments have failed or your spending limit needs to be increased. Please check the 'Billing & plans' section in your settings."* `ci.yml` keeps passing because it runs on **self-hosted macOS ARM64**; the disposable workflow needs a **GitHub-hosted `ubuntu-24.04`** runner, which the billing gate refuses. Repair requires an owner billing action (settle payment / raise spending limit) — explicitly outside this lane's authorization (no runner reconfiguration, no spending). Coordinated with the CI repair lane on PR #638 ([comment](https://github.com/babindulal7/babin-rentals-os/pull/638#issuecomment-7697326580)). The workflow YAML itself parses and its step chain is intact — no repo-side change is possible or made.
- **F03 — real-PostgreSQL 17 concurrency probe: PASS.** New `scripts/setup-pickup-race-cluster.mjs` provisions the disposable cluster (%TEMP%\babin-pickup-pg17-55487, port 55487; prelude → legacy default grants → 296 migrations in per-file transactions → revoke; `pg_ctl` started detached to avoid the Windows pipe deadlock). `scripts/test-pickup-concurrency-local.mjs` (`BABIN_PICKUP_RACE_LOCAL=1`, Docker refused by design) passes all four race scenarios against migration 0298's guards: (1) blocked concurrent over-pickup with committed quantity preserved; (2) pickup waits for the correction and records the released quantity; (3) stale Missing update rejected after final pickup; (4) serial pickup + correction atomically update the assigned unit. Commit `2be0b3a1`.
- **F04 — browser-level execution blocked by the billing gate; equivalent DB-level evidence complete.** The recovered spec `tests/e2e/operations-popup-navigation.spec.ts` (partial pickup → two-session finish → duplicate-dispatch protection → custody checks) and the partial fixtures are committed and ready; their only sanctioned execution environment is the disposable workflow (F02). Both Playwright configs deliberately hard-guard local/bypass execution (`playwright.disposable.config.ts` requires `GITHUB_ACTIONS=true` + disposable opt-in; `playwright.config.ts` requires the explicit staging project) — weakening those guards to force a local run is refused. Custody behaviours named by F04 are verified at the database level instead: `check:lifecycle` L31 guard blocks (104/104) and the four real-PG17 race scenarios (F03).
- **F05 — one genuine test defect repaired; mode-dependent failures explained (no product defect).** `handoverCollectors.test.tsx` "renders quick collector selection chips" asserted against the mount container while `Modal` renders through `createPortal(document.body)` whenever `MODE !== 'test'`; the test now reads the portal root with every assertion unchanged (5/5 green; commit `a8282526`). The BulkEditProductsModal/ItemCardSheet/MaintenanceJobDetail failures seen under ad-hoc `--mode mock` runs are the same portal switch (`usePortal = portal ?? (import.meta.env.MODE !== 'test')` in `Modal.tsx`): under the standard runner (`npm test`, MODE `test`) modals render inline and the suites pass unchanged — confirmed by the full-suite run (8741/8741). No assertion weakened anywhere; §3's "known pre-existing failures" note is superseded by this root cause.
- **F06 — independent review: approve-with-nits, no blockers; fixes applied.** Two independent reviewer passes over the full diff (typecheck + touched suites re-run by the reviewer; removed-vs-added assertion audit; grant/lock-order tracing by hand). Per-commit verdicts: all approve or approve-with-nits. Applied from the findings:
  - Runbook heading corrected back to **0270** (the recovery had restored the checkpoint's stale number; 0273 is sign-in-events).
  - Recovery path now writes its supplementary audit row (action `Update`, `recovery: true` in new_values; the 0154/0156 trigger remains the audit of record) — floorVerbs test strengthened to assert it is the only extra write naming the recovered session.
  - `AddClientModal` health verdict now masked via `clientHealthForDisplay(…, canSeeMoney)` — the last unmasked render site.
  - `ClientCombobox`/`ClientQuickView` gating props now default **false** (fail-closed; both production sites pass the flag explicitly).
  - Client Missing-refusal predicate aligned with the DB guard (`picked >= required`).
  - Dead `canBookingMoney` prop removed from `BookingClientSection` + its call site and tests (reviewer-verified behavior-neutral: co-extensive with `canClientBalance` in fieldGating).
  - `T2-22_DESIGN.md` restored to main's version and the contradicting `T2-22_CURRENT_REVIEW.md` removed — the checkpoint's two docs contradicted each other and the design doc belongs to a lane-A card (PLAN §6); the register's #507 recovery keeps its disposition entry but not the conflicting file.
  - Mock-parity comment added (0298 guard refusals are not emulated in mock mode; authoritative cover: pglite/lifecycle/probe) and fixed-port note on the cluster setup script.
  - **Deliberately rejected:** failing closed on non-handover correction rows — reviewer 2 demonstrated the verified return-correction flow (0177, `test:partial-return`) inserts corrections against RETURN movements; the pass-through is load-bearing (58/58 re-verified after reverting the attempt). Follow-ups documented, not silently dropped: mock-level guard emulation, the dead-end marking of a recovered session's prior quantity row (needs a ruled correction path per RULINGS-2026-11-13 S2 territory), boot-fallback detail read-out on console-less kiosks (owner nod), `floorVerbs` branch for an unverifiable session identity (N6).
  - Post-fix re-verification: typecheck ✅, lint ✅, floorVerbs 119/119, test:partial-return 58/58, check:pglite ✅, check:lifecycle 104/104, real-PG17 probe 4/4 on a freshly recreated schema, **full suite 835 files / 8741 tests green**.

## 7. Acceptance requirements before any merge/apply

1. Independent review of this branch (the register requires it; this lane does not self-accept).
2. Exact-head CI green on the draft PR.
3. For migration 0298: Babin's explicit yes + backup protocol, then staging apply and the disposable two-session partial-handover walkthrough, then live in a batch (N-5 respected throughout; nothing applied by this lane).
4. Real-concurrency probe on a disposable local PostgreSQL 17 cluster (`scripts/test-pickup-concurrency-local.mjs`).
5. Accountant confirmation for any TDS work (#514) before that card is picked up.
6. Owner decisions recorded in `docs/OPEN_DECISIONS.md` for §4 items 2-3.
