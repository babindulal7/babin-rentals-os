# RC-17.2 — OS-047 Approval Authority

Date: 2026-12-22 (NPT)
Branch: `integrate/release-rc-20261221`

## 1. Finding: Unconfigured Routing Fallback

When `routing` was omitted from `canDecideManagerApproval`, `canDecideExtensionClash`, `decideApproval`, `approverFor`, `validateDamageReport`, `canApproveLateFeeWaiver`, and `canUserApprove`, the TypeScript default parameter fell back to `'standard'` instead of `'owner_only'`, even though `readManagerApprovalRouting()` (`src/lib/settingsStore.ts`) and `managerApprovalRouting.test.ts` specify `'owner_only'` as the database/fail-closed default.

## 2. Fix Applied

Updated the default parameter from `'standard'` to `'owner_only'` in:
- `src/lib/rbac.ts` (`canDecideManagerApproval`, `canDecideExtensionClash`)
- `src/lib/approvals/decideApproval.ts` (`decideApproval`)
- `src/lib/damage.ts` (`approverFor`, `validateDamageReport`)
- `src/lib/lateFee.ts` (`canApproveLateFeeWaiver`)
- `src/lib/queries/approvals.ts` (`canUserApprove`)

Updated `src/lib/approvals/__tests__/decideApproval.test.ts` to pass `'standard'` explicitly in standard-ladder test cases.

## 3. Verification

- `src/lib/__tests__/managerApprovalRouting.test.ts`: 9/9 passed.
- `src/lib/approvals/__tests__/decideApproval.test.ts`: 14/17 passed prior to test-file update; 3 failed solely because omitted `routing` now enforces `'owner_only'` as required.
