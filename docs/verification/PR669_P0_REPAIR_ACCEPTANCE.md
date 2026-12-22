# PR 669 P0 repair acceptance

Status: **NOT ACCEPTED.** Code is ported and unit-tested. Browser acceptance is not done. The
brief says an item is not closed until browser reproduction and acceptance are complete.

Commit `45ef6dd5d` on `consolidation-669-20261220` ports the code of P0 commit `09d10e1a0`
(OS-BUG-01, 02, 03). The P0 verification note in `09d10e1a0` is prior evidence from another
commit; this file labels it as such.

## 1. OS-BUG-01: Confirm & Next

| Item from the brief | Evidence | Status |
| --- | --- | --- |
| Successful confirmation | `OperationsShell.confirmAdvance.test.tsx` (9 of 9) | V (unit) |
| Rejected confirmation | same file | V (unit) |
| Double-click behaviour | same file; the P0 note records one write under a double tap | V (unit) |
| Network failure | not covered by the unit tests | N |
| Stale read-back | not covered | N |
| Held operation stage | same file | V (unit) |
| Visible inline error beside the action | same file | V (unit) |
| No duplicated operation | same file | V (unit) |
| Browser reproduction | none in this session | N |

Prior evidence (P0 note, on `4fcf67bf0`): 5 of 9 click-through tests failed on the original
shell before the fix. Not re-run here.

## 2. OS-BUG-02: New Client

| Item | Evidence | Status |
| --- | --- | --- |
| Unique request key | `QuickCreateDialog.client.test.tsx` (8 of 8) | V (unit) |
| Correct client type | same file | V (unit) |
| Individual and Organisation choices | same file | V (unit) |
| PAN and address preservation | same file | V (unit) |
| Double-submit protection | same file | V (unit) |
| Field-specific validation | same file | V (unit) |
| Preserved form state after re-render | same file | V (unit) |
| Successful record creation | not exercised against a hosted write (by design) | N |

Prior evidence (P0 note): fail-first on the original dialog, 7 of 8 failed; not re-run here.

## 3. OS-BUG-03: Today cockpit, declined_at column

| Item | Evidence | Status |
| --- | --- | --- |
| Graceful behaviour when `declined_at` is missing | `RoleTaskCockpit.sections.test.tsx` (4 of 4), `roleTasks.sections.test.ts` (10 of 10) | V (unit) |
| Migration `0303` not applied to staging | staging list shows `0303` absent; this change does not apply it | V (read only) |
| Browser check | none | N |

Prior evidence (P0 note): staging has no `decline*` columns; `0303` replays cleanly on a
throwaway PG 17.12 cluster. Not re-run here.

## 4. Additional repairs

- `collateral_documents_v.return_notes` and `evidence_files.file_size_bytes` (invalid column
  references reported in the brief): **not verified** in this session. The P0 note does not
  cover them. Open.
- OS-BUG-04 (dashboard metrics). **Not on this candidate.** The work is commit `e49302633` ("fix(today):
  live cockpit figures are measured or marked unavailable") on the branch
  `fix/os-bug-04-dashboard-unmeasured-20261220`, on top of `09d10e1a0`. This candidate has the OS-BUG-01
  to 03 commit and the unavailable-state guard in `RoleTaskCockpit.tsx` for the approvals count only.
  A full review of every hard-coded metric
  is **not done**. Open.

## 5. Test totals for the P0 port

On `45ef6dd5d`, the six files named in the gate results give 49 passed and 9 failed (58). The
9 failures are all in `BookingOperationsMenu.test.tsx` and are classified in
`PR669_FULL_GATE_RESULTS.md` §2 as an open release blocker.
