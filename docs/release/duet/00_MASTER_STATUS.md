# Duet release status register (authoritative)

Plan: Babin's "Claude Duet: Release Consolidation, Database Security & Internal Trial Readiness" (pasted 21 Dec 2026, 03:42 NPT). Deadline 31 Dec 2026. Feature freeze.
Agent A (implementation and consolidation) keeps this file. Agent B (independent reviewer) verifies separately; nothing here is a review claim.

| Task | State | Evidence |
|---|---|---|
| DUET-01 Current state | Done 21 Dec | Below; `01_PR_CONSOLIDATION.md` |
| DUET-02 Consolidate PRs | Candidate built 21 Dec; #678/#679 stay on the trial branch | `01_PR_CONSOLIDATION.md` |
| DUET-03 Migration audit | Done 21 Dec (desk audit + ledgers read; no apply) | `02_DATABASE_MIGRATION_AUDIT.md` |
| DUET-04 Security | Done 21 Dec (PGlite + read-only storage policy read); session expiry and concurrency not proven | `03_SECURITY_VERIFICATION.md` |
| DUET-05 Money | Done 21 Dec (PGlite); real-data amounts wait for DUET-09 | `04_FINANCIAL_VERIFICATION.md` |
| DUET-06 Reservations | First pass 21 Dec (see 05 for the concurrency run) | `05_POSTGRES_REHEARSAL.md`, below |
| DUET-07 PostgreSQL 17 rehearsal | Done 21 Dec on PostgreSQL 17.12 (disposable container, synthetic data) | `05_POSTGRES_REHEARSAL.md` |
| DUET-08 Backup and recovery | Drill done on synthetic data 21 Dec; encryption and Storage copies missing (D-9) | `06_BACKUP_RECOVERY.md` |
| DUET-09 Booqable | Desk review 21 Dec; real-data run blocked (bridge access, D-10) | `07_BOOQABLE_RECONCILIATION.md` |
| DUET-10 Full verification | Local 18/18 on `df86b483`; CI run 50694951588 success; browser acceptance not run | `08_TEST_EVIDENCE.md` |
| DUET-11 Adversarial review | Agent B: no P0 on `88c44acd`; F-11 and F-12 fixed (`df86b483`, `ddaec1bc`); B re-ran on PostgreSQL 17 and signed off the candidate's code on 21 Dec; F-04 fixed after D-5 (R-1221.7) | `/mnt/project-files/duet-review/findings.md`, `01_PR_CONSOLIDATION.md` |
| DUET-12 Documents | Done 21 Dec (00-10) | this folder; `10_INTERNAL_TRIAL_GO_NO_GO.md` |

**Verdict today: NOT READY.** Candidate branch `claude/duet-a-release-20261221` exists and passes the 18 local gates; backup/restore proof on real data and browser acceptance not run.

## DUET-01 — state at start (21 Dec 2026, read at 22:05 UTC 20 Dec)

- **main:** `99f8fa2d5` (PROGRESS-only commit after #681's squash `1fa58b65b`). Standard CI on `1fa58b65b`: success. `99f8fa2d5` is docs-only, so CI did not run (ci.yml skips doc-only pushes).
- **Migrations on main:** through 0326, with 0320 absent (reverted by #670). Ledger: next free 0327.
- **CI:** `.github/workflows/ci.yml`, one job on the owner's self-hosted macOS ARM64 runner; push to main or manual dispatch. No hosted-runner spend. The runner list endpoint is not readable from this session (proxy 403).
- **Second line of work:** `release/v1-internal-trial` (`ce53b5e4`, 33 ahead / 3 behind main) is the owner's trial branch. It carries 0320 (via the #669 merge) and 0321-0325 under the #669 numbering, plus release-only commits (OS-001 to OS-024 records, F02-F04 fixes, guard-gate fix). #678 and #679 target it.
- **Worktrees here:** `/home/user/babin-rentals-os` (checkout of #678's branch, used by this thread earlier) and `/home/user/duet-a` (Agent A, branch `claude/duet-a-release-20261221` from main). Agent B's checkout is not touched.
- **Tooling (cloud session):** Node 22.23.5 (CI pins Node 24), npm 10.9.9, PostgreSQL 16 client and server binaries (`/usr/lib/postgresql/16`); no PostgreSQL 17; Docker client 29.10.1 present, daemon not running. 58 GB free disk. *(Later on 21 Dec Agent A started the Docker daemon and pulled `postgres:17`; DUET-07 ran on 17.12 there.)*

### Open PRs at start

| PR | Target | Head | CI on head | Merges with target | Notes |
|---|---|---|---|---|---|
| #686 sweep fixes as 0327 + R-1218.3 | main | `5d1e4216c` | not run | clean | Bug-review thread's; claims **0327** |
| #685 Completion Phase 1 rebuilt on main | main | `763a4692c` | not run | clean | Also claims **0327**; its 0327 repeats main's 0321 (O-71, O-72) |
| #684 revert files 0315, 0316, 0319 | main | `1c3eff22a` | success | clean | Rollback files only |
| #682 Completion Phase 1 (old base) | main | `a98f0fb8c` | not run | conflicts | Superseded by #685 per #685's text; carries a backend-security commit #685 does not |
| #678 P0 trial repairs | release/v1-internal-trial | `79c012eb2` | success | conflicts again (release moved: `f16d7e30` made the same guard fix) | |
| #679 cockpit figures | #678's branch | `e49302633` | success | clean | Stacked on #678 |

Closed: #644 (quotation PDF, closed 18 Dec without merge) — whether its fix is on main is checked in DUET-02.

### Stale or conflicting instructions found

1. **Duplicate migration number 0327:** #685 and #686 both add a 0327. One must renumber before either merges.
2. **Two implementations of O-71/O-72:** main's 0321 (R-1219.10, R-1219.11) already guards floor purchase costs and limits ID-document writes to Owner, Admin, Manager, Coordinator. #685's 0327 adds a second trigger and re-creates the same two policies.
3. **Two release lines:** main and `release/v1-internal-trial` each hold the same sweep SQL under different numbers (0320 on release, 0327 in #686) and the 0322-0325 chain from different merges. One canonical candidate needs one line.
4. **`docs/OPEN_DECISIONS.md` duplicate headings:** O-74 appears as OPEN and as ANSWERED; the 18 Dec OS-02 and batch-2 sections appear twice with different states.
5a. **`CLAUDE.md` N-5 note "Live DB has 246 bookings"** is out of date: live has 0 bookings and 0 clients (21 Dec count).
5. **`CLAUDE.md` line 34 (W74, 26 Oct):** "Claude in a cloud chat session is read-only on GitHub". The owner has since allowed this channel's sessions to push branches and open PRs (18 Dec); the line is stale but not edited here.
6. **Conflicting decision records (D-8):** O-65 has two different answers in `RULINGS-2026-12-19.md` (R-1219.13 and R-1219.14) and is "still open" in `RULINGS-2026-12-20.md`; O-69 is answered in R-1219.12 and "still open" in `RULINGS-2026-12-20.md`.
7. **Duplicate ruling numbers in `RULINGS-2026-12-19.md`:** R-1219.3 to .9 appear twice and R-1219.14 to .16 three or four times (separate PRs numbered independently, then merged). Code comments cite these numbers, so they are left as they are; each row names its PR or topic.

## DUET-06 — reservations, first pass (Agent A)

- Serialised units: the gist exclusion `inventory_reservations_no_double_booking` (asset, period, live holds) refuses a second live hold of one unit; a database constraint, safe under concurrency.
- Quantity items: `enforce_inventory_reservation_capacity` (0310) locks the product row before counting, so two sessions serialise. 0 over-booked in every run. Before 0330 the lock was `for update` and 61 of 150 same-moment rounds ended in "deadlock detected" (review F-12); 0330 uses `for no key update`, and 150 of 150 now end in the stock refusal (05).
- Authoritative assignment: `create_booking` writes `booking_line_units` (asset per line) and the stage transition writes `inventory_reservations` (0100, 0124); releases go through `trg_booking_line_units_release_reservation`; rows are never deleted (`trg_booking_line_units_reject_delete`) and released rows are frozen.
- **Finding (P3, not fixed; Freebuff owns assignment files):** `src/actions/inventory/reserveEquipment.ts` inserts `product_unit_id`, `assigned_at` and `assigned_by` into `booking_line_units`, which has none of those columns, so that path fails if called; and a UUID that is neither a booking nor a line returns `success: true, status: 'Reserved'` while doing nothing. No screen calls the action today (`grep` finds no caller outside its test).
- A new transactional assignment RPC is not needed for the trial; any new assignment authority needs Babin's yes.
