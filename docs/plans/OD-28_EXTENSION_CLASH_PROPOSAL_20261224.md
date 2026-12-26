# OD-28 — Extension-clash decisions: inspection and implementation proposal (RC-24, 24 Dec 2026)

**Status: PROPOSAL ONLY. No permission has been changed. Owner approval is required before any change.**

## 1. What exists today
| Layer | Location | Who may decide | Routing respected? |
|---|---|---|---|
| Database RPC | `record_extension_clash_decision` (0241, latest body 0340) | Owner, Admin, Manager (raises otherwise, B41) | **No.** The RPC never reads `managerApprovalsToOwner`. |
| UI gate | `canDecideExtensionClash` (rbac.ts:234) → `canDecideManagerApproval(role, routing)` | Owner, Admin, Manager; Manager excluded when routing is `owner_only` | **Yes**, in the UI only. |
| Caller | `src/actions/rentals/extendRental.ts:139` (one RPC call per clashing booking) | Whatever the RPC allows | Inherits the RPC's gap. |
| Modal | `ExtendRentalModal.tsx:64` (`isManager`) | UI gate above | Hides the control; does not stop a direct RPC call. |

Gap confirmed: a Manager who calls the RPC directly, while the setting is `owner_only`, succeeds. This is the APR-1 finding.

## 2. Decision types (0340)
- `move_next_booking`, `mark_at_risk`, `refuse`. Any other value is rejected.
- `days` must be at least 1. `reason` must be at least 10 characters.
- One decision per clashing booking (R-1222.12). A replay with the same `client_uuid` returns the stored decision.
- A retry with a different decision, days or reason is refused (0361, `GATE:gate.extend.changed_retry`).

## 3. Consequences, separated by type
**A. Ordinary operational resolutions** (no money changes):
- `mark_at_risk` writes a `booking_at_risk` row (0241). Operations reads it.
- `refuse` and `move_next_booking`: the effect on the extended booking's inventory and dates is in `extend_booking`, which was **not inspected in this pass**. Treat as unverified.

**B. Financial exceptions** (money or pricing changes):
- `extendRental` passes a `pricingOption`. Any charge produced by the extension is set by `extend_booking`, not by the decision RPC.
- The decision RPC itself writes no payment, bill or deposit row. Whether a `refuse` or `move_next_booking` decision can change a charge is **unverified** and must be checked in `extend_booking` before the proposal is final.

**C. Confirmed-booking overrides**:
- A clash with a confirmed booking is the case where a Manager decision overrides the normal refusal. Whether the RPC treats a confirmed clashing booking differently is **not established** in 0340. Inspect `extend_booking` and the 0361 guards before deciding.

## 4. Approval requirement
- Today: a single decision by one Owner, Admin or Manager (UI). No second approval.
- Under `owner_only` routing the UI allows the Owner alone. The DB does not enforce this.

## 5. Audit
- Each decision is one row in `extension_clash_decisions` with `decided_by` and `decided_at`.
- No separate audit trigger on that table was found in this pass (compare AUD-4 for `late_fee_findings`). Unverified.

## 6. Proposal for Owner decision (OD-28)
**Option A (recommended, stricter under B-1):** make `record_extension_clash_decision` read `auth_manager_approvals_to_owner()`.
When routing is `owner_only`, only the Owner may record a decision. Standard routing keeps Owner, Admin and Manager.
- Needs a new forward migration with a fresh number after the global collision check (not 0377 yet).
- Admin stays as it is today unless the Owner decides otherwise (DM-07 keeps Admin restrictions pending routing verification).
- Requires a PGlite test for both routings and a direct-RPC refusal test for a Manager under `owner_only`.

**Option B:** keep the current behaviour and record in the register that the DB does not enforce routing for clashes. Least change; leaves APR-1 open.

**Questions the Owner must answer before implementation:**
1. Should Admin decide extension clashes under standard routing? (Today: yes, by both the RPC and the UI.)
2. For a confirmed clashing booking, may a Manager ever override under standard routing?
3. Does a `refuse` or `move_next_booking` decision ever change a charge? (Inspect `extend_booking` first.)

## 7. What is not changed
No migration, RPC, UI gate or test was modified for OD-28. Hosted database unchanged.
