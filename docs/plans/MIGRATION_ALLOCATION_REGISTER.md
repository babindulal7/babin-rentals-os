# Migration allocation register — the single authoritative record (RC-24, 24 Dec 2026)

Rule: a number is allocated here before any migration file takes it. Numbers never change once a
migration is applied to a hosted database. A number listed as PROPOSED is not yet confirmed by the Owner.

## Global checks performed (read-only)
- **Repo refs (1,322 local and remote refs):** highest numbered migration in any ref is 0378. No ref contains
  0379 to 0399. Found 0377 on `integrate/rc23-review-fixes`, `integrate/rc23-merge-prep-20261225` (refund money view)
  and `rc18/o72-on-rc24-local` (collector scope). Found 0378 on the two rc23 integration refs.
- **Staging hosted history** (`klhmsrunqrdxjudyhnkm`, read-only `list_migrations`): highest applied is `0334`
  (`20261222234332`). Nothing from 0335 upward is applied on staging. Production (`sxguwvgoserhdolewibb`) was not queried
  (no production access); its migration history is UNVERIFIED.
- **Collateral audit for 0380** (another agent's proposal): not found in any ref or document reachable here. UNVERIFIED.

## Allocation
| Number | Content | Status | Evidence / dependency |
|---|---|---|---|
| 0377 | RC-23 refund money-view enforcement (`online_refund_requires_money_view`) | PROPOSED (keep rc23 file) | On `integrate/rc23-review-fixes`. Touches `record_online_payment_refund`, booking and money-view objects. Does not touch damage tables. |
| 0378 | RC-23 review fixes | PROPOSED (keep rc23 file) | On rc23 integration refs. Large booking-object changes. Does not touch damage tables. |
| 0379 | O-72 collector ID write scope | PROPOSED (Owner-reserved) | Currently named 0377 on `rc18/o72-on-rc24-local`. Must be renamed to 0379 when integrated. |
| 0380 | Collateral audit | PROPOSED (other agent) | Not found in repo. Do not allocate to damage. |
| 0381 | Damage authorization (zero-charge and DM series) | PROPOSED (this work) | Currently named 0332 in the damage series. Depends only on migrations before 0370: 0057, 0058, 0266, 0303, 0331/0369 routing. No dependency on 0377 to 0380. |
| 0382 | OD-27 deposit application | PROPOSED (not yet inspected) | Source not located in this pass. |

## Retired or historical numbers (unchanged; never reused silently)
- `0332`: RC-19 evidence isolation (`0332_rc19_evidence_isolation.sql`) keeps the number. The damage file is renamed to 0381.
- `0304`, `0320`, `0336`, `0337`, `0338`, `0339`, `0083`, `0084`, `0175`, `0299`: see `docs/plans/MIGRATION_GAP_REGISTER_20261224.md`.

## Open
- Owner confirmation of 0377 to 0382, including which rc23 or rc18 0377 keeps the number.
- Production migration history, read-only, once an authorised check is available.
- Locate the collateral-audit (0380) and OD-27 deposit-application sources.
