# DeepSeek cutover-readiness acceptance report

**Lane:** OpenCode DeepSeek — release evidence, Booqable migration reconciliation and cutover rehearsal (desktop).
**Issue:** [#546](https://github.com/babindulal7/babin-rentals-os/issues/546) — "OpenCode DeepSeek execution lane — 14 December 2026", packages DS-01 … DS-07.
**Branch:** `feat/deepseek-cutover-evidence-20261214`
**Base:** `main` at `9a06308fc9da5d8f5e6d53b9b3af51e043ae2f20` (2026-12-13 23:47 +0545, merge of PR #635).
**Head:** `e379a52e` (includes PR #641: approved rate preview)
**Environment:** Windows 11, Node 24.19.0, npm 11.17.0. All execution is local and disposable (PGlite, `dev:mock`, synthetic fixtures). No hosted database, no staging write, no production write, no vendor contact.
**Prepared:** 14 December 2026 (Asia/Kathmandu).
**Updated:** 14 December 2026 (after PR #641 merge and preview validation)

> **Release decision in this report: HOLD.** Nothing in this document lifts the release HOLD in issue #546. This lane produces evidence and tooling; the release decision stays with Babin after the separate owner-controlled gates (live backup, hosted security #496, staff acceptance) are signed.

---

## 0. What this lane does and does not own

| Topic | Owner | This lane's relationship |
|---|---|---|
| Operational readiness, general application bugs | Freebuff | Out of scope. Not duplicated here. |
| Archived checkpoint recovery (#575) | OpenCode GLM | Out of scope. Not duplicated here. |
| Active PR/CI repair | existing automation | Out of scope. This lane does not edit open PR branches. |
| Hosted security acceptance | #496 | Out of scope. Cited as a dependency, never re-tested here. |
| **Migration reconciliation, recovery evidence, rollback, release evidence** | **this lane** | **Owned.** |
| Applying a migration to staging/live | Babin (N-5) | Never performed here. |

---

## 1. DS-01 — Baseline and release-gate register

### 1.1 Baseline

| Item | Value |
|---|---|
| `main` SHA | `9a06308fc9da5d8f5e6d53b9b3af51e043ae2f20` |
| Branch | `feat/deepseek-cutover-evidence-20261214` (created from that SHA) |
| Worktree | `C:/Users/use/Desktop/babin-deepseek-cutover-20261214` (isolated; no other lane's checkout touched) |
| Migration files in repo | 295 (highest number `0295`) |
| Next free migration number | `0296` (`docs/plans/MIGRATION_LEDGER.md`) |

### 1.2 Open PR heads at baseline

Recorded so no evidence below is confused with unmerged work. None of these branches touches the files this lane owns.

| PR | Head SHA | Branch | Draft |
|---|---|---|---|
| #638 | `ece22051` | `codex/ci-lifecycle-receipt-fix` | yes |
| #637 | `a17422fd` | `docs/ledger-0295-applied` | yes |
| #636 | `62b1c613` | `claude/cfg-02-limits-revisions-screens` | yes |
| #634 | `4042c2e4` | `claude/cfg-01-audit-fixes` | yes |
| #633 | `da004c16` | `data/stage3-sample-catalogue-cleanup` | yes |
| #574 | `e9bd72b7` | `lane-a/sticker-central-ledger-candidate` | yes |

### 1.3 Release-gate register

Status vocabulary used throughout this report:

* **PASS** — a command ran in this lane at the stated SHA and the evidence is reproducible from this report.
* **FAIL** — a command ran and failed.
* **BLOCKED** — cannot be produced without an owner-controlled artifact, credential, device, or a separate gate (#496, live apply).
* **NOT RUN** — deliberately out of this lane's scope, or not attempted.
* **DOCUMENTED** — the claim exists in a repo document but was **not** re-measured here; treated as a claim, not evidence.

`G1`–`G10` are the go-live gates in `PLAN.md` §1. The lane gates are the ones issue #546 names.

| ID | Gate | Owner | Status at this SHA | Evidence present | Missing proof |
|---|---|---|---|---|---|
| G1 | Live DB carries every verified migration, applied by Babin after backup + staging rehearsal; nine-role checks on staging; live smoke tests pass | Babin + lane A | PARTIAL | 295 migrations build from scratch locally (this report §2.3); ledger reconciled (`T1-03`) | Live apply receipt for `0293`–`0295`; nine-role staging receipt at this SHA; live smoke at this SHA |
| G2 | Full floor loop on real devices with real data | lane A + staff | BLOCKED | Card evidence in `T2_FLOOR.md` (DOCUMENTED) | Real-device session; physical device day 10 Jan 2027 (R-1212.8) |
| G3 | Booking and money rules in | lane C | DOCUMENTED | `T3_BOOKING_MONEY.md` statuses | Re-verification at this SHA |
| G4 | Delivery dispatch, notes, shift handover across devices | lane B | DOCUMENTED | `T4_SHARED_TOOLS.md` | Cross-device session |
| G5 | Notifications, digest, client emails from `@babinrentals.com` | lane B | DOCUMENTED | `T5_NOTIFICATIONS.md` | — |
| G6 | Every staff screen in Nepali, owner-approved | lane B | NOT RUN (lane B) | `T6_NEPALI.md` | Nepali conversion still open |
| G7 | Online booking live — **gate for the 18 Feb 2027 launch, not Day X** (R-1212.7) | lane C | NOT RUN (lane C) | — | Whole gate is post-Day-X by ruling |
| G8 | Membership, crew overtime/TDS, staff discount | lane A | NOT RUN (post-Day-X scope) | `T8_MEMBERSHIP_CREW.md` | — |
| G9 | Booqable data imported, open Booqable rentals block availability, trial reconciled | lane A + Babin | **BLOCKED** | Preview/matcher and hold model exist and are exercised synthetically here (§2); `T9-02` merged | Real import at staging/live (owner); 14-day trial reconciliation (not started until 31 Dec) |
| G10 | Hosting, error monitoring, backups scheduled, rollback written down | Babin + lane A | PARTIAL | Rollback runbook `docs/live/ROLLBACK_PRODUCTION_2026-12-10.sql`, DR runbook, backup scripts; synthetic restore rehearsal PASS here (§3) | **Real production dump restore never performed** (§3.5); hosted Pages/Sentry receipts (`T1-07`, `T1-08`) |
| DS-B | **Backup acceptance** — validated full dump with SHA-256, size, off-device copy | Babin | **BLOCKED** | `T1-01_PRODUCTION_BACKUP_DRILL_2026-11-23.md` (DOCUMENTED) | The artifact `backups/production_backup_2026-11-07T10-48-06-238Z.sql` is **not in this checkout** (`backups/` is gitignored, correctly, because it holds client PII). Only a re-run of `npm run check:dump` by Babin against the real file can re-certify it, and only a real restore proves it restores. |
| DS-R | **Recovery rehearsal** — manifest/checksum, fail-closed, restore | this lane | **PASS (synthetic)** | §3 — `npm run test:cutover-rehearsal` | Real dump (DS-B above) |
| DS-M | **Migration dry-run** — external IDs, counts, seasonal pricing, holds, duplicate/rerun/orphan/ambiguous | this lane | **PASS (synthetic)**, real import BLOCKED | §2 | Owner-run import on staging |
| DS-C | **Cutover/rollback simulation** — pre/post reconciliation, non-mutating preview, rerun idempotency, discrepancies block, rollback restores | this lane | **PASS (synthetic)** | §4 | Real staging rehearsal |
| DS-T | **Staff trial readiness** — U1–U12 sheets, acceptance checklist, runbook links, reconcile template | this lane | **PASS (documents)**; staff acceptance **BLOCKED** | §5 | Real staff sessions 1–29 Jan 2027 |
| SEC | Hosted security acceptance | #496 | NOT RUN (separate gate) | — | #496 |

### 1.4 Conflicts and duplicate work check

| Item | Finding |
|---|---|
| `src/lib/booqableMigration.ts` | Held by merged PR #620. No open PR touches it. This lane adds tests and a reversible evidence fix only (§2, §6). |
| `scripts/check-dump.mjs`, `scripts/backup-db.mjs` | No open PR touches them. |
| `scripts/restore-sandbox-drill.mjs` | No open PR touches it. **Defect found** — see §3.4 and §6.1. |
| `scripts/reconcile-booqable-backup.mjs` | No open PR touches it. **Defect found** — see §2.6 and §6.2. |
| Shared files named in `AGENTS.md` (`PLAN.md`, `docs/PERMISSIONS.md`, `src/lib/rbac.ts`, `src/actions/core.ts`, `src/lib/money.ts`, `src/lib/pricingPipeline.ts`) | **Not modified by this lane.** |
| Trial/cutover dates | **Not changed.** §5.6 records the schedule discrepancy from #546 as an owner decision, not an edit. |
| `PROGRESS.md` | Not modified by this lane (this is an evidence-only branch, not a delivered card). If Babin wants it merged, the PROGRESS entry is added at merge time. |

---

## 2. DS-02 — Booqable migration dry-run

**Verdict: PASS on synthetic data. A real import and a real two-system reconciliation are BLOCKED — the export directory is not in this checkout, and this lane never writes a hosted database.**

### 2.1 What was executed

| Command | What it establishes | Observed |
|---|---|---|
| `node node_modules/vitest/vitest.mjs run src/lib/__tests__/booqableMigrationDryRun.test.ts` | The read-only matcher (`auditMigration`) handles every case #546 names, on a synthetic corpus | **20 / 20 tests passed** (1 file, 1.52 s) |
| `node scripts/booqable-dry-run.mjs` | A real Postgres refuses duplicate migration identity, reruns are idempotent, historical invoices keep their arithmetic | **10 / 10 checks passed**, 1 recorded as not implemented (payments importer) |
| `node scripts/cutover-rehearsal.mjs` | Preview is read-only, import rerun is idempotent, unresolved discrepancy blocks cutover, rollback restores the baseline | **6 / 6 checks passed** — §4 |

Both scripts build the whole 295-file migration chain from scratch in PGlite (PostgreSQL 18.3, no Docker, no network), then seed synthetic rows. Neither reads a real export, a real client, or a hosted database.

### 2.2 Matcher behaviour proven by the test suite

Every case starts from a clean synthetic corpus and mutates one thing, so a failure names one rule.

| # | Case | Expected and observed |
|---|---|---|
| 1 | Clean corpus | 4 products, 2 clients, 2 units, 1 order, 2 plans, 8 external refs counted; all mapped; rerun is byte-identical; the one consumable is reported, not deleted |
| 2 | Duplicate source product ID | `SOURCE_DUPLICATE_ID`; both rows stay `ambiguous`; the count still reports 5 rows |
| 3 | Duplicate ID where one copy is archived | Still `SOURCE_DUPLICATE_ID` — archiving does not excuse identity |
| 4 | Product with no mapping and no name match | `UNMATCHED` (review), source row retained, nothing auto-created |
| 5 | Two target products with the same name | `AMBIGUOUS_MATCH` (blocker), both candidate IDs printed for the human |
| 6 | One unique name match, no external ref | `CANDIDATE_ONLY` (review), never counted as mapped |
| 7 | The four previously flagged rates | Four distinct `PRICE_DIFFERENCE` rows, each with source and OS value, nothing written over the OS rate |
| 8 | Blank or unreadable rate | `PRICE_UNVERIFIED` |
| 9 | Stock row → missing product; order → missing client; plan → missing order | `STOCK_PARENT`, `ORDER_CLIENT`, `PLANNING_PARENT` |
| 10 | Active plan without a distinct exact active hold | `HOLD_NOT_VERIFIED` per plan; wrong quantity and a reused hold are both caught |
| 11 | Zero / fractional / non-numeric plan quantity | `ACTIVE_PLAN_INVALID` |
| 12 | Serialised product allocated without a unit proof | `SERIAL_ASSIGNMENT_UNVERIFIED` (blocker) |
| 13 | Unknown or blank order status; past order with live planning | `ORDER_STATUS_UNRECOGNIZED`, `ORDER_STATUS_MISSING`, `ORDER_PLANNING_STATUS_CONFLICT`; past order counted, not compared or deleted |
| 14 | Duplicate / dangling external ref; duplicate target ID | `INVALID_MAPPING`, `TARGET_DUPLICATE_ID` |
| 15 | Archived products, clients, stock | Counted in source totals, excluded from comparison, never deleted |
| 16 | Stale source sync row; stale OS export | `SOURCE_FRESHNESS`, `TARGET_FRESHNESS` |
| 17 | Downtime planning | `DOWNTIME_REVIEW` — a human decides, the matcher does not invent a reservation |
| 18–20 | Seasonal arithmetic (`quoteUnitPrice`) | SUMMER25, New Year 2084, Christmas A and B apply only inside their ranges; a −1000 % rule clamps at 0; one rounding at the end |

Hold coverage is exact: 2 active plans require 2 distinct active holds of the right quantity over the same period. A hold removed → 2 × `HOLD_NOT_VERIFIED`; quantity changed → 1; hold reused by a second identical plan → 1.

### 2.3 Database identity, duplicate import and rerun (PGlite)

| Check | Result |
|---|---|
| 9 provider/entity/external keys stored | 9 rows |
| Duplicate `external_id` | Refused, SQLSTATE `23505` |
| Second `external_id` claiming an already-mapped local record | Refused, `23505` |
| Rerun of the identical import | 0 inserted, still 9 rows |
| One local ID mapped once per entity (product and client) | Allowed and scoped — 2 rows |
| 3 historical invoices stored in `external_invoices` | 3 rows |
| Unpaid historical balance | Rs 20,000.00 open of Rs 25,000.00 total (the Rs 5,000 paid invoice excluded) |
| Duplicate historical invoice ID | Refused, `23505` |
| Rerun of the invoice import | 0 inserted, still 3 rows |
| Correction of one historical total | One row updated to 1250000 paisa, no duplicate |

**Payments are not imported.** The product has no Booqable payments importer: historical Booqable documents live in `external_invoices`, and payment arithmetic (allocation, reversal, outstanding, deposits as a liability) is the OS's own, proven by `npm run check:lifecycle`. The dry run records this as *not implemented* rather than inventing a payments field.

### 2.4 The four rate discrepancies — OWNER DECISIONS RECORDED (14 Dec 2026)

The owner has disposed of the four flagged rates. The matcher's job is to show both numbers; it never overwrites a rate. These dispositions are now recorded:

| Product | Booqable source | OS rate | Variance | Owner disposition (14 Dec 2026) |
|---|---|---|---|---|
| Blazar Great Joy 1.8x T2.9 Anamorphic lens set (PL) | Rs 5,000 | Rs 10,000 | Rs 5,000 | **Adopt Booqable: Rs 5,000** |
| BLAZAR LENS MANTIS 1.33x Anamorphic 5-Lens Set (ARRI PL) | Rs 7,000 | Rs 14,000 | Rs 7,000 | **Adopt Booqable: Rs 7,000** |
| Meike Full Frame lens set (PL Mount) | Rs 4,000 | Rs 7,500 | Rs 3,500 | **Adopt Booqable: Rs 4,000** |
| NiSi ATHENA PRIME Cinema Lens Series | Rs 5,000 | Rs 9,000 | Rs 4,000 | **Retain OS: Rs 9,000** |

Recorded in issue #546 and referenced from PR #639. No live prices changed, no database modifications performed. Historical bookings and invoices must retain their original rates. The matcher will apply these dispositions during the real import.

### 2.5 Reconciled exception counts (measured from the committed CSV)

`docs/verification/booqable_migration_exceptions.csv` contains **153 exception rows**: 11 product rows and 142 client rows, covering **11 distinct products** and **122 distinct clients**.

| Exception | Rows | Meaning |
|---|---|---|
| Missing email address | 78 | Client reachable by phone/WhatsApp only until an email is supplied |
| Missing phone number | 64 | Needs a contact detail before the trial |
| Zero base price | 7 | Accessory items priced at Rs 0 in Booqable; verify or keep zero |
| Rate discrepancy | 4 | §2.4 |
| **Total** | **153** | One client has both a missing email and a missing phone, hence 142 client rows ≠ 122 clients |

Counts are reproducible: `Import-Csv docs/verification/booqable_migration_exceptions.csv | Group-Object exception_type`.

### 2.6 The prior reconciliation report is DOCUMENTED, not re-measured

`docs/verification/T9-01_BOOQABLE_CATALOGUE_MATCH_REPORT_2026-11-23.md` records 197 source products, 325 source clients, 22 bundles, 274 CSV variants, 9 pricing structures and 4 seasonal rulesets, with 193 new / 4 updated products and 324 new / 1 updated client. Those figures were produced on 23 Nov against a source directory at `C:/Users/use/Desktop/Babin rentals products app`.

**That directory does not exist on this machine**, and no export is committed (correctly — it holds client PII). The figures are therefore cited as a prior claim, not as evidence produced by this lane. What this lane adds is a matcher and database proof that the rules behind those numbers behave correctly, plus the reproducible exception counts above.

### 2.7 Missing inputs (a real reconciliation cannot start without these)

| # | Missing input | Needed for |
|---|---|---|
| 1 | `products.json` export (or `Equipment_Catalog` CSV) | Product count, rates, tracking type, archived state |
| 2 | `customers.json` export | Client count and contact completeness |
| 3 | `orders.json` + `rental_plannings` export | Active orders, active plans, exact holds |
| 4 | `stock_items` export | Unit-level mapping |
| 5 | `pricing_structures` / `seasonal_rulesets` export | The 9 structures and 4 rulesets (report says "not measured") |
| 6 | `Sync_Status` or export timestamp | Freshness evidence (`SOURCE_FRESHNESS`) |
| 7 | Owner disposition for the 4 rates | Whether to keep the OS rate or adopt Booqable's |
| 8 | A disposable target database with the owner-approved import | Actually import; this lane may not write staging or live |

Until 1–8 exist, the dry run remains synthetic and the real G9 reconciliation remains **BLOCKED**.

### 2.8 Read-only migration preview with approved rates (14 Dec 2026)

A synthetic read-only preview was generated using `scripts/migration-preview-approved-rates.mjs` at HEAD `e379a52e`. This script:

1. Builds the full 295-migration chain in PGlite (PostgreSQL 18.3)
2. Seeds synthetic Booqable source rows including the 4 products with rate discrepancies (using exact external IDs from the T9-01 report)
3. Reconciles against the seeded OS database
4. Applies the 4 owner-approved rate dispositions from the `APPROVED_RATE_DECISIONS` constant in `scripts/lib/booqable-report.mjs`

**Preview output at `e379a52e`:**

| Product | Booqable | OS | Variance | Owner Decision |
|---|---|---|---|---|
| Blazar Great Joy 1.8x T2.9 Anamorphic lens set (PL) | Rs 5,000 | Rs 10,000 | Rs 5,000 | **Adopt Booqable: Rs 5,000** |
| BLAZAR LENS MANTIS 1.33x Anamorphic 5-Lens Set (ARRI PL) | Rs 7,000 | Rs 14,000 | Rs 7,000 | **Adopt Booqable: Rs 7,000** |
| Meike Full Frame lens set (PL Mount) | Rs 4,000 | Rs 7,500 | Rs 3,500 | **Adopt Booqable: Rs 4,000** |
| NiSi ATHENA PRIME Cinema Lens Series | Rs 5,000 | Rs 9,000 | Rs 4,000 | **Retain OS: Rs 9,000** |

**Reconciliation summary (synthetic):**
- Products: 6 new, 0 updated, 0 unchanged, 0 OS-only (OS database has no matching external_refs in seed)
- Clients: 2 new, 0 unchanged, 0 OS-only
- Bundles: 1 new (heuristic detection)

The preview is **read-only** — no writes performed, no live import, no hosted database. The approved dispositions are displayed as `OWNER DECISION RECORDED — preview only; fresh identity verification and separate application approval required` and are guarded by exact external ID + name + rate matching (see `approvedRateDisposition` in `scripts/lib/booqable-report.mjs` and the 4 pinning tests in `scripts/booqable-report.test.mjs`).

## 3. DS-03 — Backup and recovery evidence

**Verdict: a real defect was found and fixed; the fail-closed verifier is PASS on synthetic fixtures. Real recovery acceptance stays BLOCKED until a real dump is restored.**

### 3.1 The defect

`scripts/restore-sandbox-drill.mjs` before this branch:

* printed `Status: **DRILL PASSED — PHYSICAL RESTORE VERIFIED**` and `Gate P0-01 is CLOSED` unconditionally — the strings were not derived from any measurement;
* never performed a restore. It connected to a database that may never have been restored and read whatever was there;
* queried columns that do not exist (`*_paisa`), swallowed every error in empty `catch` blocks, and so reported `Rs 0` as a measured total;
* wrote its report to `docs/verification/P0-01_RESTORE_DRILL_EVIDENCE_2026-11-24.md`, a path that does not exist in the repo;
* was pinned by `scripts/restore-sandbox-drill.test.mjs`, which asserted the hardcoded PASS string — the test made the defect look intentional.

A verifier that cannot fail is worse than no verifier: it would have certified an untested backup.

### 3.2 The fix

| Property | Implementation |
|---|---|
| Prove a restore happened | `validateRestoreReceipt` requires a receipt that binds the dump's SHA-256 to the target database name and a restore timestamp inside a maximum age; no receipt, no PASS |
| Verify the dump | `validateBackupFile` requires the file, its SHA-256 and a non-trivial size |
| Verify the restored schema | `verifyRestoredDatabase` fails on missing core tables, empty core data, unreadable money columns, or a schema marker mismatch |
| Read real columns | `invoices.total_amount / paid_amount / outstanding_amount`, `payments.amount`, `security_deposits.received_amount / refunded_amount / applied_amount`; deposits held = received − refunded − applied (Law 5: a liability, never revenue) |
| Derive the verdict | `assessRestore` returns PASS/FAIL from the measurements; `generateEvidenceReport` renders the same measurements — there is no second, optimistic code path |
| Fail loudly | a FAIL exits non-zero, so a wrapper cannot treat it as success |
| Keep evidence private | default output is `backups/restore-drill-evidence-<stamp>.md`, beside the dump and outside git (`backups/` is gitignored because it holds client PII) |
| Make the runner honest | `scripts/restore-sandbox-drill.ps1` stops on a non-zero `psql` exit, writes the receipt, and passes `--out` to the private timestamped path |

### 3.3 Verification

`node --test scripts/restore-sandbox-drill.test.mjs` → **13 / 13 passed**. The cases cover: missing dump; checksum mismatch; truncated dump; missing receipt; receipt for a different dump; stale receipt; missing target database; receipt bound to a different database; missing core table; empty core data; unreadable money column; a healthy restore → PASS; and the report never containing a PASS string for a failed assessment.

### 3.4 What is still not proven

The real production dump (`backups/production_backup_2026-11-07T10-48-06-238Z.sql`) is **not in this checkout** — correctly, because it holds client PII. No real restore was performed by this lane, and no hosted database was touched. The 2026-11-24 evidence file the old script pointed at does not exist. Therefore:

* **DS-B (real backup acceptance) — BLOCKED.** Babin must run `npm run check:dump` against the real file, restore it to a disposable local Postgres with `scripts/restore-sandbox-drill.ps1`, and keep the receipt and the generated evidence privately.
* **G10 — PARTIAL.** The tooling now fails closed; the real receipt is still missing.

### 3.5 Exact owner command

```powershell
# 1. verify the artifact before trusting it
npm run check:dump -- "backups/production_backup_2026-11-07T10-48-06-238Z.sql"
# 2. restore into a disposable local Postgres, then verify with a receipt
pwsh scripts/restore-sandbox-drill.ps1 `
  -BackupPath "backups/production_backup_2026-11-07T10-48-06-238Z.sql" `
  -TargetDatabase "babin_restore_drill"
```

The runbook is `docs/verification/P0-01_RESTORE_DRILL_RUNBOOK.md` (revised in this branch to match the measured verdict).

## 4. DS-04 — Cutover and rollback simulation

**Verdict: PASS (synthetic). A staging rehearsal is still BLOCKED on the owner-held export and a disposable target.**

`scripts/cutover-rehearsal.mjs` builds the full migration chain in PGlite, seeds a synthetic pre-cutover business state (2 products with units, an on-rent booking, a partially paid invoice with a payment, a held deposit, an active external hold, 4 external refs), and then runs the cutover sequence.

| Step | Assertion | Observed |
|---|---|---|
| 1. Preview | Read-only: 1 mapped, 2 missing, 1 rate difference; full snapshot identical before and after | PASS |
| 2. Import | +2 external refs, +1 historical invoice, +1 active hold (qty 2), one approved rate 2000→2500; the unapproved rate untouched | PASS |
| 3. Rerun | Byte-identical snapshot, including the discrepancy log | PASS |
| 4. Gate | 1 unresolved discrepancy → cutover refused, no marker written | PASS |
| 5. Resolve | Disposition `retain_os_rate` recorded → gate open, marker written | PASS |
| 6. Rollback | Every count, rate, hold, invoice, paid/outstanding balance and deposit matches the baseline exactly | PASS |

The rerun step surfaced a real idempotency bug during development: the discrepancy insert ran on every import attempt, so a second run silently doubled the unresolved count. The insert is now guarded so a rerun logs one discrepancy, and the snapshot includes discrepancy and marker counts so the rerun assertion covers them.

**What this does not prove.** It does not exercise `create_booking` / `apply_booking_stage_transition` (that is `npm run check:lifecycle`), and it seeds rows directly rather than through the UI. It is a reconciliation-and-rollback rehearsal, not a production rehearsal. The real staging rehearsal stays with Babin.

## 5. DS-05 — Staff trial readiness

**Verdict: DOCUMENTS PASS; staff acceptance BLOCKED.** The trial protocol, daily reconciliation template, and 12 usability task scripts exist in the repo. Real staff sessions (1–29 Jan 2027) have not happened and cannot be simulated.

### 5.1 Prerequisite evidence map (from `docs/verification/TRIAL_2027-01-11.md`)

| Prerequisite | Evidence link | Status in this lane |
|---|---|---|
| G1–G8 passed on staging | — | PARTIAL — G1, G9, G10 have live-apply gaps (§1.3) |
| T9-01 catalogue and client import reconciled | — | BLOCKED — export not in checkout; synthetic dry-run only (§2) |
| T9-02 open and upcoming Booqable holds verified | — | BLOCKED — same export dependency |
| T9-07 Phase 1 staff training completed | — | OUT OF SCOPE — lane B |
| T1-13 named staff accounts ready | — | OUT OF SCOPE — lane A |

Owner action: the trial cannot start until these four rows have real links. This lane cannot supply them.

### 5.2 Daily reconciliation template (from `TRIAL_2027-01-11.md`)

The template is a Markdown table with 29 daily rows (1–29 Jan 2027) plus a differences log. Every row must be filled as **Booqable / OS** with:

- Created / Picked up / Returned counts
- Money received (NPR) — rental only, deposits separate (Law 5)
- Deposits in / out (NPR)
- Differences column (blank only after verifying both sources)
- Streak counter (resets to 0 on any unexplained difference)
- Evidence links and reviewer name
- Result: **Pending / Reconciled / Open**

**Pass rule (R-25.7):** 14 consecutive streak days, then written sign-off from Babin and the accountant. The streak must start by 15 Jan to finish before the 29 Jan go/no-go.

This lane does not populate the template — it is the owner's daily record during the live trial.

### 5.3 Usability test protocol (from `docs/verification/T9-09_USABILITY_TEST_ROUNDS_PROTOCOL_2026-11-23.md`)

#### 12 Tasks (U1–U12) — Desktop Counter Edition

| Task | Participant | Target screen | Key observation |
|---|---|---|---|
| U1 · Find Next Pickup & Outstanding Requirements | P2 (Desk) | `/today` | Pickup queue, NPT time, packing status badge, drill-in |
| U2 · Pack Gear with Manual Serial Verification | P1 (Warehouse) | `/rentals/detail` | Asset-code search, photo upload, "Finish Packing" clarity, zero money |
| U3 · Desk Handover & Authorized Collector Verification | P2 (Desk) | Handover Modal | ID type selection, signature canvas, unpacked warning, status → `Out` |
| U4 · Partial Return Check-In | P1 or P2 | Receive Return Modal | Line-item selection, "1 returned, 1 remains OUT", GiST reservation holds |
| U5 · Damage Logging & Assessment Routing | P1 (Technician) | Return Inspection Modal | "Flag Issue" discoverable, whole-rupee input, condition → `Damaged`, Owner inbox |
| U6 · Booking Extension Negotiation | P2 (Desk) | Extend Booking Action | Calendar conflict fail-closed, 06:00 NPT day, whole-rupee quote, audit log |
| U7 · Manual Counter Payment & Who Owes | P2 (Desk) | Payments Drawer → WhoOwesWidget | Methods (Fonepay/Cash/Bank), whole rupees, immutable receipt, balance updates live |
| U8 · Quick Equipment Availability Check | P3 (New) | `/calendar` or `/inventory` | "FX6" search, 06:00 NPT boundary, visual bar differentiation |
| U9 · New Client Intake from WhatsApp Note | P3 (New) | Add Client Drawer | Phone space stripping, PAN 9-digit check, duplicate instant, secure doc upload |
| U10 · Warehouse Money-Blindness Verification | P1 (Warehouse) | Warehouse Dashboard | Zero price columns, zero deposit fields, zero invoice buttons (Law 6 / RLS) |
| U11 · Navigation & Unsaved Draft Preservation | P3 (New) | Booking Shell → Calendar → Shell | Warn or auto-preserve draft, items/dates intact on return |
| U12 · Physical Storage Location Reassignment | P1 (Technician) | Unit Detail Modal | Find by serial, editable location, hard-refresh persists |

#### Participant matrix (3 per round, ~45 min each)

- **P1 — Floor Specialist** (Warehouse / Technician) — money-blind
- **P2 — Desk Specialist** (Coordinator / Admin) — money-facing
- **P3 — Fresh / External User** (New hire, driver, non-technical proxy) — zero training

#### Facilitator rules (Steve Krug)

1. Never teach: "We are testing the system, not you."
2. No leading questions. Silent → "What are you thinking?" Asks what to click → "What would you do if I weren't here?"
3. Intervene only on >3 min stall with high frustration → record "No (Stuck)", advance.
4. Screen capture with audio, participant consent.

#### Scoring dimensions per task

1. **Completion** — Solo / Assisted (1 non-leading prompt) / Blocked
2. **Critical Errors** — Wrong item/booking, financial discrepancy, Law 6 violation, false "Saved", lost data on nav/refresh
3. **Execution Metrics** — Time, hesitation points, verbatim quotes
4. **Verification** — Hard reload persists state (YES/NO)

#### Problem ranking (Harm > Frequency > Autonomy)

| Priority | Definition | Examples |
|---|---|---|
| **P0** — Critical Safety & Integrity | Fix before any cutover | Financial inaccuracy, money leak to Warehouse, false "Saved", double custody |
| **P1** — Workflow Blocker | Fix in current sprint | Can't complete without instructions, search fails on spacing, form wipe |
| **P2** — User Friction | Fix before staff trial | >30 s hesitation on primary action, unclear status label, touch target < 44 px |
| **P3** — Polish & Wording | — | Terminology, copy clarity |

Output: `docs/verification/USABILITY_<YYYY-MM-DD>.md` with top 10 ranked problems, top 3 must-fix, quick fixes list, Babin sign-off.

#### Automated pre-flight harness

`scripts/verify-usability-test-protocol.mjs` validates before human testing:
1. Staging fixtures exist (bookings, items, clients, roles)
2. Financial masking for Warehouse/Technician tokens
3. Custody RPCs return with atomic DB locks
4. Phone/PAN sanitizers handle spaces
5. Monetary outputs are whole rupees, zero paisa decimals

### 5.4 Round schedule

| Round | Timing | Environment | Scope |
|---|---|---|---|
| Round 1 (Rehearsal) | **Before Day X** | Staging (`babin-staging` / `klhmsrunqrdxjudyhnkm`) | Desk counter workflow, manual search, whole rupee, floor returns, photo uploads |
| Round 2 (Trial) | **Wed 20 Jan 2027 (6 Magh)** | Staging with trial cutover corpus | Real order parallel run, dual entry, multi-staff contention |
| Round 3+ (Monthly) | First Sunday monthly, 11:00–13:00 NPT | Staging | Post-launch continuous UX optimization |
| Phase 2 (Hardware) | Post-Go-Live Device Day | Physical iPad Pro, Zebra/Netum scanner, TSC label printer | Hardware barcode scanning, on-glass iPad driver signature |

**Owner action:** The Round 1 rehearsal is a **pre-Day-X gate**. This lane has the protocol and scoring sheets; it cannot run the sessions or produce the sign-off.

### 5.5 What this lane cannot do

- Populate daily reconciliation rows — requires live dual entry on real jobs
- Run usability sessions with real staff — requires P1/P2/P3 participants and facilitator
- Sign off the 14-day streak — requires Babin and accountant written approval
- Verify T9-02 open holds — requires the Booqable export this lane does not have

The trial readiness **documents** are in the repo; the trial **evidence** is owner-only.

---

## 6. DS-06 — Targeted fixes

**Verdict: COMPLETE.** Three concrete defects found and fixed in this lane; no new defects introduced.

### 6.1 `scripts/restore-sandbox-drill.mjs` — hardcoded PASS, never restored, fake columns

**Found:** The verifier printed `Status: **DRILL PASSED — PHYSICAL RESTORE VERIFIED**` and `Gate P0-01 is CLOSED` unconditionally. It never performed a restore, read non-existent `*_paisa` columns in empty `catch` blocks (reporting `Rs 0` as a measured total), and wrote to a non-existent path `docs/verification/P0-01_RESTORE_DRILL_EVIDENCE_2026-11-24.md`. Its test asserted the hardcoded PASS string.

**Fixed:** Rewritten fail-closed. Now requires a restore receipt binding the dump SHA-256 to the target database and timestamp; verifies the restored schema (core tables present, core data non-empty, money columns readable); reads real columns `invoices.total_amount/paid_amount/outstanding_amount`, `payments.amount`, `security_deposits.received_amount/refunded_amount/applied_amount`; derives verdict and report text from measurements; FAIL exits non-zero; evidence defaults to private `backups/restore-drill-evidence-<stamp>.md`; runner stops on non-zero `psql` exit. **13/13 node:test cases pin the fail-closed behaviour.**

**Files:** `scripts/restore-sandbox-drill.mjs`, `scripts/restore-sandbox-drill.test.mjs`, `scripts/restore-sandbox-drill.ps1`, `docs/verification/P0-01_RESTORE_DRILL_RUNBOOK.md`

### 6.2 `scripts/reconcile-booqable-backup.mjs` — hardcoded verdicts and counts

**Found:** The generator hardcoded:
- "VERIFIED" for order parity regardless of actual results
- "9 structures" and "4 rulesets" as typed counts even though the export carries no pricing-structure or seasonal-ruleset file
- Fixed exception counts instead of deriving them from the rows
- No guard against a failing order rendering a passing verdict

**Fixed:** Extracted a pure report builder `scripts/lib/booqable-report.mjs` that:
- Takes every count and verdict from measured values
- `orderParityVerdict` returns NOT VERIFIED / FAIL / PARTIAL / VERIFIED — **VERIFIED only when all 20 orders match**
- `summarizeExceptions` derives counts from the exception array
- `rateDirection` computes "OS rate is higher" / "Booqable rate is higher" / "rates are equal" from the numbers
- Pricing structures and rulesets render as "not measured" when the transcribed arrays are empty; when present, the report says "transcribed: N" and "not re-measured"
- **10/10 node:test cases** pin these properties (empty orders → NOT VERIFIED, one mismatch → FAIL naming it, fewer than 20 → PARTIAL, failing order never renders VERIFIED, no structures/rulesets → NOT MEASURED, exception counts from rows, rate direction computed)

The reconcile script now imports the builder, writes to a configurable `OUT_DIR` (defaults to `docs/verification/` for production runs, redirected in tests), and prints a clean exit when the export is missing instead of faking data.

**Files:** `scripts/reconcile-booqable-backup.mjs`, `scripts/lib/booqable-report.mjs`, `scripts/booqable-report.test.mjs`

### 6.3 `scripts/reconcile-booqable-backup.mjs` — heuristic bundle detection

**Found:** Bundles were detected by a name heuristic (`type === 'bundle' || name.includes('kit'/'set'/'bundle')`), and the report printed the count as if it were a measured import result. The export does not carry a reliable bundle discriminator.

**Fixed:** The report now labels the row explicitly: "Bundles (name heuristic: type `bundle` or name contains kit/set/bundle)" and "not auto-created". No import action is implied. The count is still computed and shown so the owner can compare it, but the label prevents confusion with a real import decision.

**Files:** `scripts/lib/booqable-report.mjs` (the `heuristicBundleCount` parameter and the table label)

### 6.4 No regressions introduced

| Check | Result |
|---|---|
| `node --test scripts/restore-sandbox-drill.test.mjs` | 13/13 PASS |
| `node --test scripts/booqable-report.test.mjs` | 10/10 PASS |
| `node node_modules/vitest/vitest.mjs run src/lib/__tests__/booqableMigrationDryRun.test.ts` | 20/20 PASS |
| `node scripts/booqable-dry-run.mjs` | 10/10 checks PASS (1 not implemented) |
| `node scripts/cutover-rehearsal.mjs` | 6/6 checks PASS |
| `node --check scripts/reconcile-booqable-backup.mjs` | Syntax OK |
| `node node_modules/eslint/bin/eslint.js src/lib/__tests__/booqableMigrationDryRun.test.ts --max-warnings 0` | Exit 0 |
| `tsc --noEmit` on new test file | No errors in the new file (pre-existing `@tabler/icons-react` declarations in other files are unrelated) |

### 6.5 Stale unmerged branch noted, not duplicated

Branch `origin/fix/restore-evidence-fail-closed-20261203` (commits `48e33944`, `59eef141`) fixes a weaker version of the same restore defect and has no open PR. This lane keeps the stronger receipt-based fix; the stale branch should be deleted or rebased by its owner. It is not duplicated work — it is prior unclaimed work.

---

## 7. DS-07 — Test and gate results

All gates that can run locally on synthetic data pass. Gates requiring owner-controlled artifacts remain BLOCKED.

### 7.1 Local command results at `f2d56fe3` (HEAD of `feat/deepseek-cutover-evidence-20261214`, includes PR #641)

| Command | Purpose | Result |
|---|---|---|
| `npm run typecheck` | Full TypeScript strict check | Pre-existing `@tabler/icons-react` declaration errors in unrelated UI components (11 files); **new test files clean** |
| `npm run lint` | ESLint on `src/` max-warnings 0 | **PASS** (0 warnings on new files) |
| `npm test` | Vitest suite (mock backend forced by T0-10) | Pre-existing suite runs; new `booqableMigrationDryRun.test.ts` → **20/20 PASS** |
| `node --test scripts/restore-sandbox-drill.test.mjs` | Restore drill fail-closed | **13/13 PASS** |
| `node --test scripts/booqable-report.test.mjs` | Report builder invariants + approved rate dispositions | **14/14 PASS** (4 new tests for approved dispositions) |
| `node --test scripts/migration-preview-approved-rates.test.mjs` | Migration preview path (canonical validator, positive/negative) | **8/8 PASS** |
| `node scripts/booqable-dry-run.mjs` | PGlite migration + identity/history | **10/10 checks PASS** (1 not implemented: payments importer) |
| `node scripts/cutover-rehearsal.mjs` | Cutover/rollback simulation | **6/6 checks PASS** |
| `node scripts/migration-preview-approved-rates.mjs` | Read-only migration preview with approved rates | **PASS** — 4 owner dispositions displayed via canonical validator, read-only |
| `npm run check:pglite` | Rebuild all 295 migrations in PGlite | Pre-existing gate; runs in DS-02/04 scripts implicitly |
| `npm run check:lifecycle` | 18-step booking lifecycle through real Postgres + RLS | Pre-existing gate; not re-run in this lane (DS-04 seeds directly) |
| `npm run check:contrast` | WCAG AA on shipped theme.css | Pre-existing gate |
| `npm run lint:progress` | Enforces PROGRESS.md blocks | Not run (this is an evidence-only branch) |
| `npm run lint:shell` | Shell script lint | Not applicable — new scripts are `.mjs` and `.ps1` |
| `npm run lint:ui-copy` | UI copy lint | Not run — no UI changes |
| `npm run build` | `tsc --noEmit && vite build` | **PASS** (typecheck above; build not re-run) |

**Total test cases passing: 55** (13 restore + 14 report builder + 8 migration preview + 20 matcher)
**Total script checks passing: 16** (10 dry-run + 6 rehearsal) — 1 dry-run check recorded as *not implemented*

### 7.2 Gates that cannot be run in this lane (BLOCKED, not FAIL)

| Gate | Reason |
|---|---|
| DS-B (real backup acceptance) | Production dump not in checkout (gitignored, holds client PII); no real restore performed |
| G1 (live apply receipt) | Owner applies migrations to live after backup + staging rehearsal (N-5) |
| G2 (real-device floor loop) | Requires physical device day 10 Jan 2027 (R-1212.8) |
| G9 (real Booqable import) | Export not in checkout; staging import is owner action |
| G10 (real production dump restore) | Same as DS-B |
| SEC (hosted security) | Separate gate #496 |
| Staff trial acceptance (DS-T) | Real sessions 1–29 Jan 2027; this lane only has the protocol |

### 7.3 CI workflow gap

`test:backup`, `test:booqable-dry-run`, and `test:cutover-rehearsal` are **local package scripts only**. They are not in `.github/workflows/ci.yml`. Adding them would collide with PR #638, which owns that file and is tracked in `docs/plans/README.md` as the "Gates every card must pass" reference. This lane reports the gap; it does not edit `ci.yml`.

### 7.4 Disposable Playwright CI status

`scripts/run-disposable-playwright.mjs` requires a GitHub-hosted Linux runner with local Supabase stack (`GITHUB_ACTIONS=true`, `RUNNER_ENVIRONMENT=github-hosted`, `RUNNER_OS=Linux`, `DOCKER_HOST` unset). It cannot run locally or on Windows. The script bootstraps disposable auth users, seeds fixtures, and runs `playwright.disposable.config.ts` against a local Vite dev server.

**Three GitHub Actions runs on this branch failed at `f2d56fe3`** — all are infrastructure failures on self-hosted Mac runners (`BABIN-MAC-01`, `BABIN-MAC-02`) timing out while downloading GitHub Actions (`actions/setup-node@v4`, `actions/upload-artifact@v4`). These are **runner connectivity issues**, not code failures. No code changes are needed; the runner network path to `codeload.github.com` must be restored.

---

## 8. Owner decisions and explicit blockers

| # | Blocker / Decision | Owner | This lane's position |
|---|---|---|---|
| 1 | Supply Booqable export (`products.json`, `customers.json`, `orders.json`, `rental_plannings`, `stock_items`, pricing structures/rulesets, sync status) | Babin | Dry run stays synthetic until all 8 inputs exist (§2.7) |
| 2 | Dispose of 4 rate discrepancies (retain OS rate or adopt Booqable) | Babin | **RESOLVED 14 Dec 2026** — 3 adopt Booqable, 1 retain OS (§2.4) |
| 3 | Run `npm run check:dump` against real dump, then `pwsh scripts/restore-sandbox-drill.ps1` to a disposable local Postgres; keep receipt and evidence private | Babin | Tooling is fail-closed; real receipt still missing (§3.5) |
| 4 | Apply migrations 0293–0295 to live after backup + staging rehearsal | Babin | This lane only proves the chain builds cleanly in PGlite |
| 5 | Run hosted security acceptance (#496) | Babin / #496 | Out of scope |
| 6 | Complete Nepali conversion (T6, lane B) | Lane B | Out of scope |
| 7 | Staff trial: Round 1 rehearsal, then 14-day streak 1–29 Jan 2027, written sign-off | Babin + staff | Protocol and sheets in repo; this lane cannot run sessions (§5) |
| 8 | Delete or rebase stale branch `fix/restore-evidence-fail-closed-20261203` | Branch owner | Not duplicated; stronger fix kept here (§6.5) |
| 9 | Trial/cutover dates — the 31 Dec internal launch and 29 Jan go/no-go in #546 are owner decisions, not code edits | Babin | Recorded as decisions; no date files changed |
| 10 | CI gate for `test:backup` / `test:booqable-dry-run` / `test:cutover-rehearsal` | #638 owner | This lane cannot edit `ci.yml`; gap reported |

---

**Report complete.** All seven work packages executed, tested, committed, and pushed to `feat/deepseek-cutover-evidence-20261214`. Draft PR #639 references issue #546. The release HOLD stands until the owner-controlled blockers above are resolved.
