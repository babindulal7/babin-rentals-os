# RC-19 canonical release consolidation (22 Dec 2026)

Status: **recommendation only.** No candidate is made authoritative here. The owner must approve any change to the authoritative branch.

## 1. Authoritative line (owner ruling already on record)

- **R-1222.17 (Babin, 22 Dec 2026, "Make it the trial line"):** the 31 December trial line is `claude/project-thread-5div6q` (RC-21), PR #691 into `rc19/security-remediation-20261222`, at **`ca86d58f2`**. The ruling says it carries the integration line, the proposal line, RC-16 and RC-19.
- So the canonical is RC-21 unless the owner approves a change. This document does not change it.
- The paste asks to "not select a final candidate based only on the latest commit date". This selection rests on the owner ruling, not on dates.

## 2. Comparison of the active release-related refs

| Ref | Exact SHA | Relation to RC-21 | Unique fixes | Missing fixes | Migrations (0328 and up) |
|---|---|---|---|---|---|
| `origin/claude/project-thread-5div6q` (**RC-21, authoritative**) | `ca86d58f2` | base | RC-19 and RC-21 work: 0331 to 0335, PR #688 and #687 items | RC-17.5 UI and sync fixes; RC-17 invoice view; RC-18 unique migrations | 0328 to 0335, 0350 is next free |
| `proposal/rc21-plus-rc17-fixes-20261222` (**this proposal, not pushed**) | `e4d5eca8d` | RC-21 plus 22 commits | RC-17.5 fixes (16 commits, see section 4), RC-17 invoice view as **0350**, RC-18 crew payout as **0351**, RC-18 payment reversal audit as **0352**, reset-gate fix, docs | RC-18 0332 and 0333 (overlap RC-21, not ported); RC-18 lifecycle tests; the 0351 revert | 0328 to 0335, 0350 to 0352; next free 0353 |
| `coordinator/rc17-integrated-20261222` | `10c8b2c67` (local); origin at `e310b3541` | RC-17 line, not RC-21 | RC-17.5 fixes; RC-17 invoice view as 0331 | RC-21 (RC-19 and PR #688 and #687 work); collides on 0331 | 0328 to 0331 |
| `coordinator/rc17-candidate-20261221` | `dc62bf96b` (origin: not pushed) | RC-17 baseline | RC-17 baseline | everything after it | 0328 to 0331 (no 0331 here) |
| `origin/claude/release-step3-20261221` (RC-16) | `f9389294c` | ancestor of RC-21 by content | RC-16 0330 client identity, the same blob as RC-21 | RC-19 and RC-21 | 0328 to 0330 |
| `fix/rc18-lifecycle-l155-20261222` (RC-18) | `7f9ef98cf` | not based on RC-21 | 0330 crew payout, 0331 p6 audit, 0332 collectors, 0333 restrictive guards, plus lifecycle L155 renumber, plus docs | RC-19 and RC-21 migrations (0331 to 0335) | 0328, 0329, 0330 (crew, different blob), 0331 (p6 audit, different blob), 0332, 0333 |
| `rc19/security-remediation-20261222` (RC-19) | `d6abf5d4f` | RC-21's base branch (PR #691 targets it) | RC-19 0331 to 0333 | RC-21 additions (0334, 0335, RC-17 work) | 0328 to 0333 |
| `rc20/consolidation-20261222` | `de51a2ce8` | same migrations as RC-19 | RC-20 go and no-go docs | — | 0328 to 0333 |
| `release/v1-internal-trial` (local) | `eeb5e7b10` (origin `171eafb6d`) | older line | P0 security and OS docs | the release-v1 line is not the trial line | pre-RC-17 numbering |
| `origin/claude/purchase-threshold-0334-20261222` | `05fa36254` | RC-19 plus 0334 | purchase threshold 0334 | in RC-21 already (0334) | 0328 to 0334 |

**Other active release refs noted and not consolidated:** `claude/duet-a-release-20261221` (0328 to 0330, different numbering), `rc19/...` and `rc20/...` (superseded by RC-21 for the trial), `codex/rc17-approval-20261222`, and several older review and lane branches. None is a trial candidate.

## 3. Migration collision audit (unapplied migrations only)

| Number | RC-17 (this line) | RC-18 | RC-19 and RC-21 | Resolution |
|---|---|---|---|---|
| 0330 | client identity (blob `1f34fc34`) | crew payout lockdown (`c3dd5db6`... different content) | client identity (same blob `1f34fc34`) | **Same blob on RC-17, RC-19 and RC-21: no conflict.** RC-18's crew payout is ported as **0351**. |
| 0331 | client invoice view (`3333d676`) | p6 payment reversal audit (`a101935d`) | RC-19 client write and identity privacy (`26d495a9`) | Three different files. The invoice view is ported as **0350**, the p6 audit as **0352**, and RC-21 keeps 0331. |
| 0332 | — | client collectors write scope | RC-19 evidence isolation | RC-18 0332 overlaps RC-21 0331 (client collectors) and is **not ported**. |
| 0333 | — | restrictive guards (nothing deleted, evidence branch scope) | RC-19 financial authority | RC-18 0333 overlaps RC-21 0331 and 0332 and is **not ported**. |
| 0336 | — | — | reserved for PR #690 staff profiles | **Not used.** |
| 0340 to 0349 | — | — | claimed on RC-21 and its audit branch | **Not used.** |
| 0350 | client invoice view | — | — | new number on this proposal |
| 0351 | — | crew payout lockdown | — | new number on this proposal |
| 0352 | — | payment reversal audit | — | new number on this proposal |

**No migration has been applied to any connected database by this work (N-5).** The peers report staging has 0293, 0294, 0296, 0297, 0301 and 0303 applied. Those numbers are not touched. Read-only check of migration history (Skin coordinator session, 22 Dec 2026): no migration from 0323 to 0342 is applied on babin-staging or on the live project, and the ledger says "written" for each. This confirms that 0330 and the numbers above are unapplied. Future edits to 0330 are still safe only while this stays true.

**Open items:** the 0351 rollback is not written (it must restore the 0199 grant and the 0199 view, reviewed by the owner). RC-18's lifecycle steps for 0330 to 0333 are not ported; their numbers collide with RC-21's L150 to L157.

## 4. What the proposal adds to RC-21

RC-17.5 fixes (cherry-picked, unchanged): `080392bf8` (reset stamp), `1a03c91b7` (outbox read), `70b649581` (progress count), `a4c9612a0` (calendar context), `6f4e8e0da` (away-mode toast), `185af42b6` (system summary), `128dc9bbe` (no live-host preconnect), `fd0405dd0` (Late Returns refresh), `3c54ef90a` (pickups CSS, not browser-verified), `2290d6172` (44px dismiss), `6ec8b4cc5` (duration chips), `22bd81f0b` (serial label), `650a63d8c` (schema probe), `b2fa696ac` (reset gate: every row task required), `466413eea` (test typing), plus the RC-17 docs and the OD-RC17-01 invoice view.

## 5. Client invoice policy (owner proposal) — verified against the actual model

**Status model (from `invoice_status`, 0001):** Draft, Sent, Partially Paid, Paid, Overdue, Void. Draft is the only non-issued status. Issue moves Draft to Sent (the seed and the issue path set Sent). Partially Paid, Paid and Overdue follow payments (0010 trigger). Void is an issued invoice cancelled with a credit note (PERMISSIONS: `invoice.void` plus credit note, Owner, Admin, Manager or Accounts; reason of at least 10 characters). So **non-Draft means issued and finalized**, and Void is a finalized record that carries a credit note number.

| Owner requirement | How it is met | Verified by |
|---|---|---|
| Draft invoices excluded | `status <> 'Draft'` in the view | L14b (draft exists for the Client and is not visible) |
| Other clients' invoices inaccessible | `client_id = auth_client_id()` | L14b (zero rows with `client_id <> CLIENT`) |
| Internal notes and staff information excluded | explicit allowlist; no `notes`, `discount_reason`, `discount_approved_by`, `void_reason`, `created_by`, `updated_by`, `branch_id`, `pdf_url`, `client_uuid` | L14b (column check) |
| Anonymous users cannot read the view | `revoke all ... from anon`; L14b checks the grant | L14b; `check:pglite` view-leak gate (anon readable views: 0) |
| Money-blind staff gain no access | the view returns zero rows unless `auth_user_role() = 'Client'` | L14b (Owner returns zero rows); Warehouse not yet checked in a lifecycle step — **open** |
| Client identity cannot be substituted | `auth_client_id()` needs an Active portal row, or an email match with no conflicting portal row (0330) | L14a (suspended and invited identities resolve to no client) |
| Base invoices table stays closed to Client | RLS on `invoices` filters on `auth_can_view_money()` (false for Client) | L14b (`select count(*) from invoices` is zero as Client) |
| Cancelled, voided and credited invoices | shown with status `Void`, `voided_at` and `credit_note_no`; `void_reason` withheld | rule read from PERMISSIONS; **owner to confirm that a Void invoice should be visible to the Client** |
| Secure document download | **not built.** Invoice PDFs are stored privately (`exportPdf.ts` persists a private object path in `invoices.pdf_url` and fetches signed URLs for staff). No Client download path, storage policy or signed-URL RPC exists. | **Not verified. Needs its own design, a client-safe PDF, a signed URL issued only after an ownership check, and a test. The portal opens 18 Feb 2027.** |

**Recommendation:** approve the view now (the database rules above), defer download to the portal design, and confirm that Void invoices with their credit note number are acceptable to show.

## 6. The 18 reported failures (RC-17 register, FAIL on the review build)

**Tested deployment SHA:** not confirmed. The review build's commit is not shown in the UI (the constant `v3.0.0`), and the Cloudflare Pages record is needed. The peer inferred an old P0 build (`1640ec70e`, before the RC-17 fixes). These results therefore do **not** describe this candidate, and must not be carried over to it without a reproduction.

| ID | Severity | Status on the proposal `e4d5eca8d` | Action |
|---|---|---|---|
| RC17-01 cockpit figures as literals | P0 | Literals are only in the `isMock` branch of `roleTasks.ts` (lines 324 to 330); the live path reads the database | Not reproduced in code. Confirm on the deployed build. |
| RC17-02 quick client dialog "no idempotency key" | P0 | Still present in `createClient.ts` on RC-21 | **Open defect.** Needs a fix in the quick-create path with a test. |
| RC17-03 project types refused by `create_booking` | P0 | Not fixed; the list differs between the form and the migrations | **Owner decision** (which list is canonical) before a migration or form change. |
| RC17-05 scan rows with no `created_by` | P1 | `floorScanStorage.ts` payload has no `created_by` on RC-21 | **Open defect.** Fix needs the actor on the payload and a test against the policy. |
| RC17-07 `return_notes` column missing | P1 | Not referenced anywhere on RC-21 code or migrations | Not reproduced on this candidate (it was in the old build). |
| RC17-08 calendar feed without user context | P1 | Fixed: `483e863d9` | Ported. |
| RC17-10 away mode "turned OFF" when already off | P2 | Toast fixed: `5372b9f9a`. Lost-update check still needs a schema revision column | Toast ported; revision check **open** (schema, owner). |
| RC17-12 preconnect to the live host | P2 | Fixed: `7666897dc` | Ported. |
| RC17-16 seats reactivated without audit rows | P2 | Not a code defect in the release line. Audit gap on the staging seats | **Owner-led investigation.** No database write from this work. |
| RC17-17 touch targets under 44 px | P3 | Fixed: `007cdf9b7` (Dismiss), `f2a133c4b` (date control) | Ported. Browser check on the proposal still needed. |
| RC17-18 "Bulk stock" label on serialised line | P3 | 18a fixed: `7bf42b0e9`; 18b (PAY-4 label) is an owner decision | 18a ported; 18b open. |
| RC17-19 Pickups header collision at 850 px | P2 | CSS fix `f2a133c4b` removes the collision and truncates the subtitle | **Design decision** before it counts as fixed. |
| RC17-20 header clipping at 375 px | P2 | Not fixed | **Owner decision** (phone header design). |
| RC17-21 queued reset stamp counted as reset | P0 | Fixed: `cca99264c` | Ported. |
| RC17-23 settings save with no revision check | P1 | Not fixed | **Schema change needed** (owner approval, N-5 for application). |
| RC17-24 System Summary literals | P1 | Fixed: `3ce6e22d8` | Ported. |
| RC17-28 failed outbox read shown as synced | P2 | Fixed: `4f8b7475b` | Ported. |
| RC17-29 Overall Progress 14 of 4 | P3 | Fixed: `1f6333475` | Ported. |

**Regression evidence:** each ported fix carries the test that failed before it (Agent B's record, 14 files and 114 tests, plus the regression run of 388 files). This is inherited from the Agent B branch and is **not** exact-SHA evidence for `e4d5eca8d`. The full gates on `e4d5eca8d` are the exact-SHA evidence (section 7).

## 7. Verification

- **Gates on the registered RC-17 candidate `432ad7ce0`** (`coordinator/rc17-integrated-20261222` line): the run started 19:25 NPT and its receipts are preserved in `D:/ClaudeCodeTemp/rc17-final-status.txt` and its logs. Its result is recorded in the RC-17 PROGRESS entry when it finishes.
- **Gates on the proposal `e4d5eca8d`:** to run after the RC-17 run finishes (the verification worktree is in use). **Result pending.**
- Earlier individual-branch results (RC-17.5 18 of 18 on `9da677a95`, RC-18 on `7f9ef98cf`, RC-19 on `65a94dc3c`) do **not** certify the combined candidate.

## 8. Acceptance coverage

The register (`docs/acceptance/COVERAGE_REGISTER_2026-12-22.md`) lists **201** criterion IDs named by the 30-step plan. The earlier inventory counted **252** (86 T1-11, 18 T9-09, 8 T1-14, 9 T2-01, 131 others). The 51 missing criteria **cannot be reconstructed from this repository as it stands**: the plan keeps ranges such as `M01-M13` and does not list their lines, and no single source file holds the 252. **No criteria have been invented.** The reconciliation needs an extraction from the original card and checklist documents, reviewed by a second reader, or the owner accepting 201 as the register size.

Acceptance status: **T1-11 PARTIAL.** No criterion is PASS. Browser acceptance has not run on the registered candidate.

## 9. Owner decisions and approvals needed

1. Approve or refuse the change of the authoritative branch (currently RC-21, PR #691) to the proposal `e4d5eca8d`. The recommended route is to stack the proposal on PR #691 rather than create another competing trial branch.
2. Confirm the view policy for Void invoices and the owner's download requirement (defer to the portal, or build a secure download now).
3. RC17-03 project-type list; RC17-20 header design; RC17-19 layout; RC17-23 settings revision (schema, owner-approved); RC17-18b PAY-4 label.
4. Confirm the decision-maker for OD-RC17-01 is Babin (N-1 asks for Babin's explicit word for widening Client's money visibility). The paste states Babin is the decision-maker.
