# PR 669 Phase A UI acceptance

Status: **NOT ACCEPTED.** The patch is applied to the candidate, staged and not yet committed.
Its tests have not been run on the consolidated candidate.

Source: `66f2075e8` (Phase A frontend audit), whose parent is `aa8b8bb02`. The commit touches 74
source and test files and one PROGRESS entry. Only its source and test changes are applied.

## 1. What the patch changes

- Transition duration tokens.
- Blocking `alert()` dialogs removed; inline error feedback and success toasts added.
- Internal ruling and spec codes removed from user-facing copy.
- The retired `completePickup` barrel export removed.
- Updated test expectations.

## 2. Conflicts resolved during the port

| File | Conflict | Resolution |
| --- | --- | --- |
| `src/modules/clients/ClientDetail.tsx` | the "Record ID on File" action | kept the consolidation line's role gate (only roles that may record an ID see the action); took Phase A's copy without the `W51` code |
| `src/modules/today/RoleTaskCockpit.tsx` | the Approvals Inbox card | kept the consolidation line's unavailable-state guard for an unreadable count; took Phase A's subtitle without the `T5-10` code |

Both resolutions keep the security and honesty rules from the consolidation line. Neither
widens access, and neither shows a number that could not be read.

## 3. Tests

The focused run covers the 12 test files the patch touches, plus four files whose expectations
depend on the copy this patch changes: `idAndCollectors.test.ts`, `approvals.test.ts`,
`ApprovalsInbox.test.tsx` and `handoverCollectors.test.tsx`.

**Result: not yet run.** The first attempt failed at vitest startup because the shared
`node_modules` lost the vitest package (see `PR669_FULL_GATE_RESULTS.md` §3). A local install
is required first.

## 4. What still has to be checked

- No missing error messages (check each replaced `alert()` has an inline or toast equivalent).
- No broken notification providers (the toast provider is mounted where the new toasts render).
- No changes to approved financial behaviour (the patch touches invoice and deposit actions only
  through copy and error display; confirm by diff review).
- No inadvertent public API regressions (the barrel export removal: confirm no importer remains).
- No removal of functional buttons (the browser button audit, `PR669_BUTTON_AUDIT.md`).
