# RC-21 Booqable reconciliation (FIX-07)

22 Dec 2026. Booqable stays the authority for the parallel trial. No live Booqable data, Apps Script or Google Sheet was changed.

The full bridge audit is in `docs/bridge/BRIDGE_2026-12-22_*` (PR #687): readiness report, reconciliation results, discrepancy register, root causes, owner decisions and the Apps Script recovery plan. Its verdict stands: **not ready for a live rollout**, because the live Apps Script source is not reachable and its repairs exist only as tested reference rules.

## What changed on the candidate

| Item | Where | Evidence |
|---|---|---|
| Hold sync sums several order lines for the same product (was: last line wins) | `0335_external_hold_sync_sums_bulk_lines.sql` (was 0329 in PR #687) | Lifecycle L158, L159 |
| One hold per Booqable planning (R-1222.14), keeping 0335's checks | `0341_external_hold_planning_key.sql` | Lifecycle green 159/159 on `da52289d` |
| Public availability counts Booqable holds (T9-02) | `0343_public_availability_counts_booqable_holds.sql` | Lifecycle green |
| Quantity damage stays out of availability (R-1222.16) | `0345` (`quantity_damage_out()` in the capacity functions) | Lifecycle L161 to L169 |

## Mission checklist

| Check | Status |
|---|---|
| Bulk hold quantities, several lines per product | Verified on PGlite (0335 + 0341) |
| Serial equipment, one unit at most once | Verified on PGlite (0335 check kept in 0341) |
| Duplicate order prevention | Verified on PGlite (key refuses duplicate rows without distinct line ids) |
| Booking dates, cancelled orders | Covered by 0335's status and period checks; cancelled-order release not re-run on live data |
| Refund, deposit and outstanding accounting | Booqable outstanding Rs 3,121,814.89 matched Finance_Check on 22 Dec ~05:10 NPT (PR #687 report, read-only). Not re-read for this report |
| Google Sheets reconciliation, incremental sync, pagination, retry, last successful sync time | Reference rules written in PR #687; **not runnable here** (Apps Script source not reachable) |
| Honest reconciliation status | The bridge monitor shows STALE where data is old (O-97 asks the freshness limit per dataset) |

## Owner decisions

O-97 (freshness limit per dataset) and the bridge decisions in `docs/bridge/BRIDGE_2026-12-22_OWNER_DECISIONS.md` (§30 in OPEN_DECISIONS) are still open.
