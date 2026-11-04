# NEM-01 — Rental lifecycle and concurrency: coverage audit

**Verdict:** no behavioural defect found in the audited paths. Four genuine coverage
gaps were found and closed with additive tests. One requirement — real staging JWT
negative tests — **cannot be run without a seat** and is reported BLOCKED, not passed.

| | |
|---|---|
| Branch | `lane-nemotron/qa-lifecycle-gaps` |
| Base commit | `4126767cf26b5cd79aaade5eeb8c80db83154855` (`main`) |
| Worktree | `C:\Users\use\Desktop\bro-lane-nem-01` (isolated; no other lane's files touched) |
| Change class | **Additive only.** Two new files, zero modified files, zero migrations, zero production code |
| Data sources used | PGlite (in-process Postgres 18, empty DB rebuilt from `supabase/migrations`), Vitest (mock corpus), ESLint/tsc |
| Live Supabase | **Not contacted.** No project, no key, no record |

## Status board

QA-01…QA-09 are restated in one line each below so the mapping is auditable — the
restatement is mine, and each row cites where the claim is actually proved.

| Item | Question | Status | Evidence (data source) |
|---|---|---|---|
| **QA-01** | Two bookings contend for the last free unit — does exactly one win? | **PASS** *(sequential only — see limitation)* | `scripts/test-last-unit-race.mjs` 10/10 checks through PGlite: 4 contenders, one wins (A); tail/head/inside overlaps refused, back-to-back accepted (B); other unit unaffected (C). Ran green, 12.1 s |
| **QA-02** | Can product-level quantity holds exceed stock on hand? | **PASS** | Same script, case D: holding all 4 units accepted, one more refused by the capacity ceiling (0045). 12.1 s |
| **QA-03** | Do date changes, cancellation and unassignment release the right holds? | **PASS** | Reschedule: `scripts/test-reschedule-double-booking.mjs` — collision rejected by `inventory_reservations_no_double_booking`, dates rolled back, clean reschedule accepted (9.7 s). Extend: `e2e-lifecycle.mjs` L23 green. Cancellation + per-unit release: **new** `scripts/test-nemotron-reservation-integrity.mjs` §2–§3, 17 assertions |
| **QA-04** | Does a partial return free only the returned unit? | **PASS** | `scripts/test-partial-return-reservation-release.mjs` 58/58 assertions (12.6 s), incl. unreturned sibling stays held and overlapping booking still refused (23P01) |
| **QA-05** | Does a real condition/safety hold refuse a unit, while a pending clean/reset does not? | **PASS** | Engine: **new** `src/lib/__tests__/nem01Invariants.test.ts` (4 tests). Query layer populates the hold: `queries/__tests__/availabilityCompleteness.test.ts:66-78`. DB gates `GATE:unit.reserve.qc_defect` / `.damage_finding`: partial-return §6–§8 |
| **QA-06** | Are the floor day (06:00→06:00) and the finance day (Kathmandu midnight) separate, and does 05:30 land on the right side of each? | **PASS** | `__tests__/operationalDay.test.ts` 15/15; `queries/__tests__/finance.test.ts:934-975`; **new** cross-module pairing (5 tests) proving the two disagree by design and converge at a 00:00 start |
| **QA-07** | Does a replayed payment or refund mint a second row? | **PASS** | Action: `finance/__tests__/recordPayment.test.ts:140,248`, `payments/__tests__/refundPayment.test.ts:46`. **New** DB proof: both `client_uuid` unique constraints answer a replay with `23505`, one row survives, Law 4 UPDATE still refused — 10 assertions |
| **QA-08** | Do custody transitions refuse offline instead of queueing? | **PASS** | `rentals/__tests__/confirmRental.test.ts:531,541`; `rentals/__tests__/floorVerbs.test.ts:1182` (offline receipt refused rather than sealing a partial session); `actions/__tests__/offlineGating.test.ts:5,45,62` (financial actions throw) vs `:79` (non-custodial floor work proceeds) |
| **QA-09** | Can a money-blind role or a portal client read what it must not? | **BLOCKED** *(local substitution PASS, real-seat proof NOT RUN)* | Local: `e2e-lifecycle.mjs` L12 (money-blind roles read no money, write none) and L14 (portal sees only own rows) green under PGlite; `bookingQuery.test.ts:448`, `fieldGating.test.ts:123`, `rbac.test.ts:91,149`. Real staging JWT negative tests: **not run — no staging credentials** |

**Totals:** 8 PASS, 0 FAIL, 1 BLOCKED. Nothing was upgraded to PASS on the strength of a
reading alone; every PASS above names a command that was executed in this worktree.

## Gaps found and closed

Four gaps were real — each a guarantee that existed only as a migration comment or a
mocked collaborator. All four were closed with additive tests, and **all of them passed
on the first correct run against unmodified source**. That is the finding: the code was
right, the proof was missing.

1. **`safetyHold` was populated but never asserted to refuse anything.** `availability.test.ts`
   refuses a unit on `condition: 'Damaged' | 'Lost'`; `availabilityCompleteness.test.ts:66-78`
   proves the query layer *fills in* `safetyHold` from damage findings and QC failures.
   The middle link — a populated `safetyHold` on an otherwise immaculate unit actually
   refusing it — had no test. Now pinned, including that a hold outranks an overlapping
   reservation (condition is checked before holds, `availability.ts:487` vs `:492`), so a
   damaged-and-double-booked unit reports the physical defect rather than "held by B-901".

2. **The floor day and the finance day were asserted separately, never against each other.**
   `operationalDay.test.ts` pins 05:30 → yesterday; `finance.test.ts` pins Kathmandu-midnight
   bounds. Nothing failed if someone "unified" them — the one change that would move
   VAT-period boundaries with a floor setting. The new pairing pins the divergence at
   05:30 NPT, the convergence at 06:00, and the collapse back to a single day when the
   setting is `00:00`.

3. **Payment replay was proved only against a mocked collaborator.** `recordPayment.test.ts:140`
   proves the action *carries* the Law 8 key so a retry dedups; nothing proved the database
   answers a replay with a refusal rather than a second row. Now proved against the real
   constraints, for both `payments` and `payment_reversals`, with the amount unchanged.

4. **The cancellation release path had never been observed firing.** `e2e-lifecycle.mjs` L31
   does call `cancel_booking`, but on a booking already reverted to Quote — zero live holds,
   as that step's own assertion at line 2314 states ("Quote releases reservations"). So the
   release trigger armed by `0100:356-382` was never exercised with anything to release. The new script
   cancels a **Booked** booking carrying two live holds, and checks the release, its reason
   text, the audit-visible state, and that the freed units are genuinely reservable again.

Incidental positives: two gates that no PGlite harness had previously tripped fired
unprompted while building fixtures, which is direct evidence they are armed —
`gate.payment.over_booking` (0118) refused a payment above a zero-value estimate, and
`trg_guard_booking_lines_money_insert` (0119) refused a priced line from a role-less
session. Both were fixture errors on my side, corrected; both refusals were correct.

## Residual risk, and what is deliberately NOT claimed

- **QA-01/QA-02 prove constraints, not concurrency.** PGlite is a single connection, so the
  contenders run one after another. That proves the exclusion constraint and capacity
  ceiling — not the pre-check — are what stops the second writer, which is the important
  half. It does **not** prove two live connections cannot interleave. The limitation is
  documented in the script itself (`test-last-unit-race.mjs:5-8`). Proving it needs a real
  Postgres with two sessions.
- **QA-09 has no staging evidence.** The local PGlite run reproduces role behaviour by
  setting `app.current_user_id`, which is *not* Supabase's privilege model, JWT claims or
  PostgREST. A money-blind negative test that passes here is not a pass for production.
  `scripts/check-pglite.mjs:24-28` says the same thing about RLS in general.
- **Nothing was verified against live or staging Supabase**, so no claim in this document
  is a `PRODUCTION-VERIFIED` claim. Everything is `VERIFIED` at the local-gate level only.
- **No browser run.** Every statement is engine, action-unit or database level. No screen
  was loaded, so the five screen states and the phone/tablet/desktop layouts were not
  exercised by this task.

## Owner routing

| Finding | Owner | Ask |
|---|---|---|
| QA-09 real-seat JWT negative tests (money-blind, portal isolation, anon key reach) | **Codex-2 (lane C, T3/T7)** with Babin provisioning | A staging seat + anon key to run the negative matrix; the local harness is already written and green, so this is a run, not a build |
| QA-01/QA-02 true two-connection interleaving | **Codex-1 (lane A, T0)** | A Postgres with two sessions (Docker local stack or staging). Script exists; only the harness is missing |
| `e2e-lifecycle.mjs` L31 cancels a booking with zero live holds — the release path reads as covered but is not | **Codex-1 (lane A, T0)** — shared lifecycle script | Either fold `test-nemotron-reservation-integrity.mjs` §2 into L31, or keep it standalone. Its current wording overstates what L31 proves |
| `scripts/test-reschedule-double-booking.mjs` is not wired into `package.json`, so it runs only if someone remembers | **Codex-1 (lane A, T0)** | Add a `test:reschedule` script (it is green, 9.7 s) so the reschedule proof is not orphaned |
| No product defects to route | — | — |

## Verification receipt

All commands run in `C:\Users\use\Desktop\bro-lane-nem-01` at base `4126767cf26b5cd79aaade5eeb8c80db83154855`
plus the two untracked files below. `main`'s CI is off (ruling W75), so this list is the
gate list itself.

| # | Command | Result | Duration | Data source |
|---|---|---|---|---|
| 1 | `npm run typecheck` | PASS (exit 0) | 154.7 s | tsc 5.9.3 |
| 2 | `npx vitest run src/lib/__tests__/nem01Invariants.test.ts` | **9 passed / 9** | 6.2 s (wall 21.5 s) | mock corpus |
| 3 | `npm run check:pglite` | **182/182 migrations applied**; 0 view leaks, 0 unauthorised anon RPCs, 0 unpinned definer paths | 11.9 s | PGlite |
| 4 | `npm run check:lifecycle` | **41/41 green**, 0 known-red | 17.7 s | PGlite |
| 5 | `node scripts/test-nemotron-reservation-integrity.mjs` | **32/32 assertions** | 5.3 s | PGlite |
| 6 | `npm run test:race` | PASS | 12.1 s | PGlite |
| 7 | `npm run test:partial-return` | **58/58 assertions** | 12.6 s | PGlite |
| 8 | `node scripts/test-reschedule-double-booking.mjs` | PASS | 9.7 s | PGlite |
| 9 | `npm run lint` | PASS (0 warnings, `--max-warnings 0`) | 89.9 s | eslint |
| 10 | `npm run check:contrast` | **106/106 pass** | 1.2 s | theme.css |
| 11 | `npm run lint:progress` | PASS | 1.7 s | PROGRESS.md |
| 12 | `VITE_DATA_SOURCE=mock npm test` (baseline, before new files) | **484 files / 5876 tests passed** | 535.3 s | mock corpus |
| 13 | `npm run build` | PASS | see below | tsc + vite |
| 14 | `VITE_DATA_SOURCE=mock npm test` (after new files) | **485 files / 5885 tests passed** | see below | mock corpus |

Added (untracked, additive):

| File | SHA-256 | Size |
|---|---|---|
| `src/lib/__tests__/nem01Invariants.test.ts` | `C031D628803CFD637E635CF3BA6C5F2687DA5B0A2CBE6D839484C23570C16612` | 9 tests |
| `scripts/test-nemotron-reservation-integrity.mjs` | `1B434EC4C703977F0AAD8233A914B0BBA995920F40C1FDF998CD455EFB16D582` | 32 assertions |

### Environment note (affects reproducibility, not the results)

`npm ci` could not complete in this worktree: it failed with `ENOTEMPTY` while wiping
`node_modules` (`@tabler\icons-react\dist`), then reported `TAR_ENTRY_ERROR` and left
`@tabler/icons-react` with no `package.json` — a corrupted tree that failed `typecheck`
with `TS2307` on 6 files. `node_modules` was therefore restored from the main checkout
at `C:\Users\use\Desktop\babin-rentals-os`, whose `package-lock.json` is **byte-identical**
(SHA-256 `3D7AFAF4…2384A2`) to the worktree's. Typecheck then passed cleanly. This is a
Windows file-lock/extraction problem on this machine, not a dependency drift — but on a
different machine, verify `npm ci` completes before trusting these numbers.

Note also that `npm ci` did not run package install scripts (allow-scripts prompt for
`esbuild`, `msgpackr-extract`, `onnxruntime-node`, `protobufjs`); `vite build` and
`vitest` both work regardless, because the platform-specific binaries resolve from
optional dependencies.

## Method

Reading order was the repo's authority order (`docs/00_READ_FIRST.md` → `AGENTS.md` →
`PLAN.md` gates). The audit then went source-first: for each QA item, find the guarantee
in `src/lib`/`src/actions`/`supabase/migrations`, then find the test that would fail if
the guarantee broke, then run that test. Only where step two came back empty was a new
test written — which is why the additions are small and why they pass immediately.

Nothing in this task changed a product rule, a migration, a permission or a price.
`TODO(decision)` was not used, because no product decision was needed.
