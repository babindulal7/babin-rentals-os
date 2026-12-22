# RC-16: the 20 open REVIEW decisions, in four batches of five

Source: `docs/release/RC-STEP3-DECISION-REGISTER.md`. The 20 open items are #1–#18, #21 and #22. Three items are decided and not listed here: #19 (password length, 8, decided 21 Dec), #20 (`pay-init` body-only token, decided 21 Dec) and #23 (0319, decided 21 Dec).

Each item shows the default the candidate currently carries. The default stands until Babin answers. Answer by item number, for example "1 keep, 2 fold, 3 b".

## Policy confirmations (not in the 20; these change approved policy)

These need Babin's written confirmation before the candidate ships. None is changed by RC-16.

| Item | Current state on the candidate | Confirm |
|---|---|---|
| O-69 allow client amounts (R-1221.1) | Allowed, through role-gated views | Confirm; this reverses R-1219.12 on release and main |
| 0319 client views (R-1221.3) | Local version, with the client path as views | Confirm the deviation from release's 0319 |
| Password (R-1221.2) | 8 characters | Confirm 8, and decide the character classes (item 3) |
| Coordinator credit override (R-1221.11) | Kept, as ruled 19 Dec | Confirm before release; release code must follow |
| Batch-2 POST_CHECKS | Candidate follows the 20 Dec ruling (0291 and 0302 sections removed) | Confirm; release still has them |
| Email confirmations and TOTP on (config) | On, per candidate and RULING 2026-12-20 fix 5 | Confirm for the trial |

## Batch 1: records and rulings (items 1–5)

| # | Item | Question | Candidate default | Options |
|---|---|---|---|---|
| 1 | `PLAN.md` | Which status stands for the open decisions in PLAN §4.2? O-69 is now ALLOW (21 Dec), and O-65 is answered on release but open here. | Release's PLAN, plus the 21 Dec answers | (a) release's PLAN with 21 Dec answers added; (b) the local PLAN |
| 2 | `PROGRESS.md` | Fold in the local 21 Dec entries (O-69 record, static audit)? Those entries contradict release on O-69 in places. | Both release entries kept; RC-16 entry added | (a) keep as is; (b) fold the local entries after correcting the O-69 wording |
| 3 | `RULINGS-2026-12-20-backend-security.md` | Password character classes (letters and digits, or not) under R-1220.17. The length is already 8. | Length 8, no classes | (a) 8 with letters and digits; (b) 8 with no classes; (c) 12 with classes |
| 4 | `RULINGS-2026-12-20.md` | Where does the O-61 revert live: `supabase/rollbacks/`, inside the migration files, or both? | Not decided; the 0319 revert is in both places | (a) rollbacks folder; (b) inside the migration; (c) both |
| 5 | `docs/OPEN_DECISIONS.md` | O-66, O-67 and O-68 are answered on the local branch, with no ruling on release or main. Accept those answers? | Release's entries (open), plus the O-78 and O-81 block | (a) accept the local answers and write rulings; (b) keep open until Babin confirms in writing |

## Batch 2: data, ledger and tests (items 6–10)

| # | Item | Question | Candidate default | Options |
|---|---|---|---|---|
| 6 | `docs/live/batch-2/STAGING_BUNDLE_2026-12-18.sql` | Which staging bundle? The verifier recommends main's file. Not applied either way. | Candidate's file | (a) main's file; (b) candidate's file; (c) main's, with release's F03 revert comments |
| 7 | `docs/plans/MIGRATION_LEDGER.md` | Confirm the number map. Local has 0325 backend security and 0327 sweep. Main has 0325 collateral and 0327 for another change. | Candidate's map (0325 backend security, 0327 sweep, 0328 O-71/O-72, 0329 backend, 0330 RC-16) | (a) candidate's map; (b) renumber to main's map |
| 8 | `scripts/e2e-lifecycle.mjs` L147 | Add L147 (floor roles cannot enter a purchase cost; money roles can)? The behaviour is already enforced by 0321. | L147 not added | (a) add L147; (b) rely on 0321 and skip it |
| 9 | `src/__tests__/backend-security-patch-20261220.test.ts` | Keep the local regression tests for O-81 (rider body-only token) and the other local security checks? | Kept | (a) keep; (b) remove the local-only checks |
| 10 | `src/actions/clients/__tests__/idAndCollectors.test.ts` | Collector ID recording: leave Warehouse and Technician able to record a collector's ID (owner, 20 Dec)? | Unchanged (collectors unchanged) | (a) confirm unchanged; (b) restrict collectors to the four ID roles |

## Batch 3: refusals, stale checks and inventory (items 11–15)

| # | Item | Question | Candidate default | Options |
|---|---|---|---|---|
| 11 | `src/actions/clients/recordIdDocument.ts` | Refusal text: the fixed message that names no role (candidate), or release's message that names the role? The capability is `client.manage_id`. | Fixed message | (a) fixed message; (b) release's message |
| 12 | `src/lib/__tests__/stagingInventory20261121.test.ts` | The test pins the migration folder count (local 323, release 326). Engineering only: update the expected count to the candidate's folder. | Candidate's count | (a) update to the candidate's count; (b) remove the count pin |
| 13 | `src/lib/__tests__/stagingSecretsNotCommitted.test.ts` | Keep release's removal of the 120-second scan timeout (commit `5ff3d7300`, "leave the scan allowance unchanged"), or re-add 120 s? | Release's (no timeout) | (a) keep release's; (b) re-add 120 s |
| 14 | `src/modules/inventory/MaintenanceJobDetail.tsx` | Delete the `MT-2026-104*` mock fallback, which is fabricated maintenance data? The `.eq` filter fix is kept either way. | Release (fallback kept) | (a) delete the fallback, keep the filter fix; (b) keep the fallback for the trial |
| 15 | `src/modules/inventory/__tests__/CreatePurchaseRequestModal.test.tsx` | Add the new test for the Law 6 cost gate and the no-false-save rule? It fails on release. | Not added | (a) add it with item 16; (b) leave it out |

## Batch 4: purchase, Today and migration comments (items 16–18, 21, 22)

| # | Item | Question | Candidate default | Options |
|---|---|---|---|---|
| 16 | `src/modules/inventory/modals/CreatePurchaseRequestModal.tsx` | Create path: release builds a draft PR with generated `PR-2026-NN` numbers. Local drafts a floor request without a cost (O-71). Which create path? | Release's modal | (a) local O-71 draft path; (b) release's path |
| 17 | `src/modules/today/Today.tsx` | Fleet Intelligence was removed (R-1219.7, O-73). Confirm the removal stays. The master date picker is still open. | Release's Today (Fleet Intelligence removed) | (a) confirm the removal; (b) restore Fleet Intelligence |
| 18 | `src/modules/today/__tests__/TodayWorkbarAlignment.test.tsx` | Which Today behaviour is the trial's: the "Next 7 Days" window, the master date picker, inspector totals, the overdue pickup label? The local tests fail on release. | Release's behaviour (local tests not added) | (a) local behaviour (needs a `Today.tsx` change); (b) release's behaviour, and drop the tests |
| 21 | `supabase/migrations/0300_identity_doc_privacy_hardening.sql` | Accept the local comment-only additions (a RULING line and a commented REVERT block)? No SQL changes. | Candidate's comments | (a) accept; (b) release's comments |
| 22 | `supabase/migrations/0301_partial_pickup_quantity_guards.sql` | Accept the local comments? Its commented REVERT block drops the handover views and triggers unconditionally, so it must not be run as written. | Candidate's comments | (a) accept, with the warning kept; (b) release's comments |
