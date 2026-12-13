# DeepSeek cutover-readiness acceptance report

**Lane:** OpenCode DeepSeek — release evidence, Booqable migration reconciliation and cutover rehearsal (desktop).
**Issue:** [#546](https://github.com/babindulal7/babin-rentals-os/issues/546) — "OpenCode DeepSeek execution lane — 14 December 2026", packages DS-01 … DS-07.
**Branch:** `feat/deepseek-cutover-evidence-20261214`
**Base:** `main` at `9a06308fc9da5d8f5e6d53b9b3af51e043ae2f20` (2026-12-13 23:47 +0545, merge of PR #635).
**Environment:** Windows 11, Node 24.19.0, npm 11.17.0. All execution is local and disposable (PGlite, `dev:mock`, synthetic fixtures). No hosted database, no staging write, no production write, no vendor contact.
**Prepared:** 14 December 2026 (Asia/Kathmandu).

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

_Filled below with measured results._

## 3. DS-03 — Backup and recovery evidence

_Filled below with measured results._

## 4. DS-04 — Cutover and rollback simulation

_Filled below with measured results._

## 5. DS-05 — Staff trial readiness

_Filled below with measured results._

## 6. DS-06 — Targeted fixes

_Filled below with measured results._

## 7. DS-07 — Test and gate results

_Filled below with measured results._

## 8. Owner decisions and explicit blockers

_Filled at completion._
