# Babin Rentals OS

> **Development Workflow:** Read [`docs/DEVELOPMENT-WORKFLOW.md`](docs/DEVELOPMENT-WORKFLOW.md) before making any changes (**Local First → Main → Verify → Fix → Verify Again**).

**Before writing any code in this project:**

1. Read [`docs/00_READ_FIRST.md`](docs/00_READ_FIRST.md) — documentation governance and rules of truth.
2. Read [`PLAN.md`](PLAN.md) — the go-live roadmap: finish line, tracks, calendar, decisions index and how agents work in parallel. Build-ready task cards are in [`docs/plans/`](docs/plans/README.md). *(Re-created 26 Oct 2026 by Babin's ruling — `RULINGS-2026-10-26.md` S4. It is a new plan, not a reconstruction of the pre-October file: laws live in [`docs/PRODUCT_RULES.md`](docs/PRODUCT_RULES.md); open decisions are indexed in `PLAN.md` §4.2 with full text in [`docs/OPEN_DECISIONS.md`](docs/OPEN_DECISIONS.md).)*
3. Read [`PROGRESS.md`](PROGRESS.md) — what state the build is actually in.

**Before ending a session:** update [`PROGRESS.md`](PROGRESS.md) with what changed, **how it
was verified**, and what is now blocked. Log verification, not intention — "typechecks" and
"works" are different claims.

---

## The #1 product priority

**Ease of use — fewest clicks possible (ruled 19 Sep 2026, R-39).** Every flow carries a tap
budget counted from intent to committed success; a flow over budget is a defect. Defaults are
doctrine: a field that could be prefilled but is not is a defect. This never loosens a law,
permission or named-action gate — it removes *avoidable* steps only. Budgets:
`RULINGS-2026-09-19.md`; measured baseline in `PROGRESS.md` under 2026-09-19 (d).

## Hard rules

- **Stay inside the current phase** in `PLAN.md`. The ordering is dependency-driven.
- **Never invent a product decision** to unblock yourself. Mark `TODO(decision)`, add it to
  `docs/OPEN_DECISIONS.md`, index it in `PLAN.md` §4.2, and work on something unblocked.
- **One agent per checkout.** Work in your lane's own git worktree and branch (`PLAN.md` §6);
  claim migration numbers in `docs/plans/MIGRATION_LEDGER.md` before writing SQL.
- **Never apply a migration to a live Supabase project** without explicit approval.
- **Verify by driving the app**, not by reading the code you just wrote.
- **Claude in a cloud chat session may push its own branches and open PRs on this repo**
  (Babin's "Allow branches and PRs", 12 Dec 2026, which replaced W74's "Files only, never push"
  of 26 Oct; written here 22 Dec 2026 at his request, R-1222.4): push only its own `claude/…`
  session branch, without force, and open or update that branch's PR. Never merge, enable
  auto-merge, push `main`, push or close another person's branch or PR, deploy, or comment on
  GitHub unless Babin asks. Codex and Gemini build locally; Babin merges.
- **CI is one `Standard CI` job on pushes to `main`** (Babin's Mandatory Minimal CI Policy, 18 Dec 2026, R-1218.2 in `RULINGS-2026-12-18.md` and `docs/DEVELOPMENT-WORKFLOW.md`; it replaces the per-PR exact-head gate of R-9.9). Develop locally, run `npm run gates` (the same 18 commands as `.github/workflows/ci.yml`), push to `main` without force when authorized, then read that one run and repair locally if it is red. A branch gets CI only by manual dispatch (`gh workflow run ci.yml --ref <branch>`). The local gates in `PLAN.md` §6.4 still run before every push. Deployment, live data changes and migrations on live stay Babin's separate approval (N-5).

## The ones most easily broken

Full list in `PLAN.md §0`.

- Pages never implement business logic — the engines own it
- Nothing is deleted; every entity has a named terminal action
- Payments are immutable — corrections are reversal rows
- Deposits are liabilities — never touch Rental Total or Outstanding
- Warehouse sees no money — enforced by RLS, not the UI
- Store AD in UTC; BS is rendered, never stored
- Every write carries a `client_uuid`; duplicates rejected
- Never colour alone; errors inline, toasts for successes only
- No platform branch in a layout component
- The word "customer" appears nowhere in the UI — they are clients

## Specs

[`../mds and photos/Babin Rentals OS/`](../mds%20and%20photos/Babin%20Rentals%20OS/) —
canonical is `00 Getting Started/Foundation Specification.md`. Follow the authority order in
`docs/00_READ_FIRST.md`: Babin's latest explicit product ruling wins; Foundation is the fallback.
Permission conflicts follow `PERMISSIONS.md` and B-1. See [`docs/AGENT_WORKFLOW.md`](docs/AGENT_WORKFLOW.md) §2 for the topic-specific authority matrix. Never build from `_Archive/`.

---

## Authority to resolve conflicts

The following section is copied verbatim from PERMISSIONS.md §15; the full role matrix remains there.

## 15. Build-time authority — engineering and product decisions

**RULING 2026-11-05 (Babin), superseding the broad 7 Sep delegation:** agents may resolve routine engineering details and implement settled rulings independently. For a new or unresolved product decision, record the question in `docs/OPEN_DECISIONS.md`, index it in `PLAN.md` §4.2, and ask Babin. Continue independent work while waiting. Do not invent a product default to unblock the build. N-1–N-8 and external-action boundaries remain in force.

**End every session with the R-29 blocks.** A session ends with `## Completion` and
`## Remaining`. Run `npm run completion`; **never type a percentage by hand.** Overall is the mean
of the same five dimensions every time — Backend, Real data, DB enforcement, Permissions,
Lifecycle — so two sessions can be compared. A dimension that cannot be counted this run is
written `not measured`, never guessed. `npm run lint:progress` fails an entry missing either
heading.

**A migration is `Verified` only when `check:pglite` AND `check:lifecycle` are both green in the
same run** (R-35, issued as R-27). Unit tests cannot see across the RPC boundary: 2,834 of them
were green over a database that accepted a double booking and refused every discounted booking.

### 15.1 Always

| # | Rule |
|---|---|
| **B-1** | **Stricter wins.** When two sources disagree on a permission: deny over allow, DB over UI, fewer roles over more. A conflict is never resolved by widening. |
| **B-2** | **Three-place log, same commit.** Every decision goes to (1) `RULINGS-<date>.md` in the repo, (2) PROGRESS.md under *Ruled* (house format Did / Ruled / Verified), (3) a `// RULING <date>: <one line>` comment at the code or migration site. |
| **B-3** | **This document moves with the code.** A ruling that changes a cell, a capability or a gate edits §3/§4/§6 and the T-1 fixture in the same commit. The doc never lags. |
| **B-4** | **Gates stay green.** tsc 0, vitest green, build exit 0 after the change — a ruling that breaks a gate is not a ruling, it is a bug. |
| **B-5** | **Business figures use settled defaults only.** Reuse an existing owner-approved §13 default or explicit ruling, marked ⭐ where provisional. A new fee, threshold, percentage or retention decision goes to Babin (RULING 2026-11-05); do not invent one. |
| **B-6** | **Reversible by design.** Prefer the change that can be undone with one edit. Write the revert in the ruling ("revert = remove Warehouse from line 42"). |
| **B-7** | **Silence is not supersession.** A newer document that does not mention a rule has not cancelled it (RULINGS-2026-09-04). |

### 15.2 Never — even to resolve a conflict (Babin's explicit word required)

| # | Boundary | Why it is fixed |
|---|---|---|
| **N-1** | Add a role to the money-visible set, or remove one from `Warehouse · Technician · Driver · Client`. | Law 6 is the product's spine; a "small" widening leaks every figure. |
| **N-2** | Move any item off the Owner-only list (§6.2). | These are the irreversible actions. |
| **N-3** | Make `rbac.ts` more permissive than RLS for any capability (P3). | Produces "saved" toasts on refused writes. |
| **N-4** | Add a delete permission, an audit UPDATE/DELETE path, or a payment edit (P5, P6, Law 5). | Immutability is not configurable. |
| **N-5** | **Apply a migration to the live Supabase project.** Write it, number it, test it locally — do not run it. Babin applies after the backup step. | Live DB has 246 bookings and a Booqable bridge; PHASE-0-PLAN backup-first rule. |
| **N-6** | Rename or drop a `system_role` enum value, or a capability string already in a released build. | 63 files carry the literals; renames invalidate every policy expression. |
| **N-7** | Turn on any Client Portal write path before test D-5 passes. | Cross-client data exposure. |
| **N-8** | Rotate, print, log or commit a credential or API token. | The 5 Sep audit found one in the working tree — the fix is rotate + Edge Function secret, and that is Babin's action. |

Outside this table, agents may decide routine engineering details. New or unresolved product decisions require Babin's answer (RULING 2026-11-05).

### 15.3 Resolution order

When sources conflict, read in this order and stop at the first that answers:

```
1  PERMISSIONS.md (this file)            — for anything about who may do what
2  RULINGS-*.md, newest first            — dated rulings
3  PRODUCT_RULES.md and remaining sources — follow docs/00_READ_FIRST.md
4  Foundation specification               — fallback domain model
5  The module spec                       — page behaviour within the settled rules
6  The code as found                     — what actually runs today
```

If none answers a product question, record the sources consulted and ask Babin. For routine engineering details only, prefer **(a)** stricter, **(b)** least code, **(c)** reversible, in that order.

### 15.4 Session report

Each build session ends with one table Babin can scan on a phone:

| Conflict | Sources that disagreed | Decision | Why | Changed where | Revert |
|---|---|---|---|---|---|
| e.g. Handover required Manager override for unpaid release | Handover v1.1 §gates vs 21 Jul soft gate vs 7 Sep ruling | Any staff, warning + audit | §6.1 row 1; stricter reading would block the floor at 6 AM, which is the one case the soft gate exists for | `handoverRental.ts:88`, Handover checklist, §3.1 W2 | restore the override branch, one `if` |

A row Babin disagrees with is flipped by replying with the row number. That reply becomes the next `RULINGS-<date>.md` entry.

**The table is followed by the two R-29 blocks** — `## Completion` (five counted dimensions, the
mean of them the Overall) and `## Remaining` (features to build · bugs to fix · rulings open, each
with a count in its heading, plus one line naming what the next session starts with). A session
that logs Did / Ruled / Verified and no Completion / Remaining is logged as unfinished.

### 15.5 Where this clause lives

Copy §15 verbatim into `CLAUDE.md` under a heading **"Authority to resolve conflicts"**, so every Claude Code session reads it at start. `CLAUDE.md` points back here for the full matrix; it does not restate §3–§6.

---
