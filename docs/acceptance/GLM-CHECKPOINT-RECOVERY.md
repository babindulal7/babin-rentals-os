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

## 6. Acceptance requirements before any merge/apply

1. Independent review of this branch (the register requires it; this lane does not self-accept).
2. Exact-head CI green on the draft PR.
3. For migration 0298: Babin's explicit yes + backup protocol, then staging apply and the disposable two-session partial-handover walkthrough, then live in a batch (N-5 respected throughout; nothing applied by this lane).
4. Real-concurrency probe on a disposable local PostgreSQL 17 cluster (`scripts/test-pickup-concurrency-local.mjs`).
5. Accountant confirmation for any TDS work (#514) before that card is picked up.
6. Owner decisions recorded in `docs/OPEN_DECISIONS.md` for §4 items 2-3.
