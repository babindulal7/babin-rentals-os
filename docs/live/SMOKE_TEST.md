# Live Multi-Role Smoke Test Runbook (T1-11)

**Authority:** [AGENTS.md](../../AGENTS.md), [PERMISSIONS.md](../PERMISSIONS.md), [T1-11](../plans/T1_RELEASE.md), [cutover protocol](../verification/CUTOVER_DRY_RUN_PROTOCOL.md).
**Status:** Preparation only; no acceptance assertions have been executed by authoring this runbook.

## 1. Separate the evidence lanes

| Lane | Allowed scope | Evidence |
|---|---|---|
| Offline / disposable | Synthetic data, isolated tests, no hosted services or outbound integration | Engineering regression only |
| Existing staging | Read-only until separately approved synthetic write window; verify target, privacy and role isolation first | Hosted rehearsal, not production proof |
| Production | Owner-authorized real-role read-only inspection; no test writes without separately approved change window | Production read-only smoke |
| Production test quote | Only after explicit owner approval of the T1-11 audited create/cancel window | Additional production acceptance |

Do not run seed, reset, packing, handover, return, payment, document generation, outbound messages or any other business mutation on production as part of the read-only smoke. Do not treat this runbook as authorization to sign in, provision accounts, send notifications, deploy or change database settings. No new service or spending. Real credentials and personal PINs are never recorded.

## 2. Preflight (all unchecked until witnessed)

- [ ] Exact deployed candidate SHA and database migration state identified; required CI and backup/restore prerequisites recorded.
- [ ] Correct environment and approved identities confirmed; no staging credentials used against production.
- [ ] Owner approves read-only session scope; stop on unexpected writes, unauthorized access or private data exposure.
- [ ] No screenshots, HAR files, tokens, financial values, client identities or staff credentials uploaded to GitHub. Retain only sanitized results.
- [ ] Money-role AAL2 enforcement state recorded; verify the second factor where armed, never disable it.

## 3. Production read-only smoke

Use real authorized staff accounts for the four primary T1-11 roles. Additional role boundaries remain mandatory for release security; do not infer them from a four-role pass. Open existing records only. Avoid actions with uncertain side effects; mark those checks BLOCKED rather than invoking them.

| Role | Positive read check | Negative access check | Result |
|---|---|---|---|
| Owner | Today, existing booking, finance overview; authorized totals formatted correctly | No money shown on money-blind floor surfaces | Pending |
| Coordinator | Rentals, existing booking, availability display, authorized client balance/deposit | No purchase costs, ROI, P&L, crew payout or floor action authority | Pending |
| Warehouse | Today, Rentals, existing packing or return checklist view | No monetary values in DOM, state or network payload; no finance access | Pending |
| Accounts | Finance overview, existing closing ledger, receivables and separated deposit liabilities | No unauthorized KYC/floor access | Pending |

Supplemental security evidence for Admin, Manager, Technician, Driver and Client: use their authorized sessions and the applicable PERMISSIONS.md/RLS boundary. Technician and Driver must be money-blind; Client is not staff and must be limited to the authorized own-client portal scope, never internal staff financial records or another client's data. Check anonymous and cross-role access in the approved isolated/staging security test lane. Do not bypass role checks or use privileged credentials to simulate a staff session.

## 4. Mutation checks — separate from read-only production

Use only approved synthetic staging fixtures or disposable test data for the following rehearsal. Verify each expected denial and resulting audit state. Do not touch real rentals, stock, client data, balances or messaging.

- [ ] Owner creates a synthetic draft quote with system-generated booking number and cancels with reason; audit actor and timestamp verified.
- [ ] Coordinator verifies availability, permitted quote preview and pricing including VAT where applicable; external holds prevent conflicting reservations.
- [ ] Warehouse tests manual pack/return selection, signature and damage gate, without money in any payload. Physical scanner/printer acceptance stays in Phase 2 under the owner ruling; do not waive manual workflow or security gates.
- [ ] Accounts checks synthetic closing, receivables document and separate deposit liabilities; no actual payment or external message.

The T1-11 card still requires one audited production test quote created and cancelled during an explicitly authorized owner window. Until that action is separately approved and witnessed, mark it PENDING, even if all read-only and synthetic checks pass. Do not replace it silently with staging evidence.

## 5. Usability checklist — record per witnessed screen

| Check | Expected | Result |
|---|---|---|
| Screen heading and record context | Clear module and entity identification | Pending |
| Navigation and exit | Visible current location, search and safe exit | Pending |
| Next action | Unambiguous primary action; minimum 44px, floor 56px | Pending |
| Save integrity | Success only after confirmed RPC (synthetic lane) | Pending |
| Layout | Supported desktop counter browser usable; responsive regression evidence separately recorded | Pending |
| Contrast and ergonomics | WCAG AA and accessible controls | Pending |
| Forms | Inline errors and preserved typed values (synthetic lane) | Pending |

## 6. Sanitized receipt and release decision

Record environment, exact head/deployed SHA, migration version, NPT time, operator initials, role, check ID, PASS/FAIL/BLOCKED/NOT RUN and sanitized evidence reference. Do not pre-check boxes or convert engineering CI into live acceptance. Stop release progression on any critical failure. T1-11 remains pending until required roles, owner-authorized production quote exercise and all applicable gates have genuine evidence and owner sign-off. No release approval or production change is granted by this document.
