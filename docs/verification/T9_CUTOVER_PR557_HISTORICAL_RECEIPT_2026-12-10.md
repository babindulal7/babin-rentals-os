# Archived T9 cutover evidence — PR #557

This is a historical source receipt, not current release acceptance or a current progress counter. Source [PR #557](https://github.com/babindulal7/babin-rentals-os/pull/557), pinned head `95c71d2948908c15062e05bb6f18ca53b234be28`. The original branch and complete diff must be preserved. The isolated Windows 18-gate and 8,330-test receipt and independent exact-head [Mac CI](https://github.com/babindulal7/babin-rentals-os/actions/runs/47472588682) are recorded in the original PR. They supersede the narrower historical local run below only at their respective tested source. No hosted acceptance is inferred.

The three trial/rehearsal documents and U1–U12 helper are byte-identical in #573 at `f593178ec140eeaa6cca128d9a4c019bf1a92f66`; the exact-end reservation regression added to lifecycle L98 is present there. The release candidate's packet retains all other added nonblank lines; the omitted historical runtime gap is preserved separately below. #563 carries the additional booking and external-hold review work; keep launch and refresh gates pending until approved staging/real concurrency and independent review. Do not activate any provider sync.

## Historical packet caveat (verbatim, as of the source review)

On main, the staff availability readers query `inventory_reservations` and the external-hold preview helper is only called from tests. The repository has no runtime or scheduled caller for `sync_external_holds`. The DB gate and its neutral view label can be tested independently. The staff calendar chip and daily refresh remain open acceptance gaps. Review the T9-02 status once these are verified or repaired. [Staff availability reader](../../src/lib/queries/availability.ts) · [Hold helper](../../src/lib/externalHolds.ts) · [Database lifecycle](../../scripts/e2e-lifecycle.mjs)

## Original progress entry (verbatim)

## 2026-12-03 — Cutover decision packet and local hold rehearsal

### Did

- Prepared the [T9 owner decision packet](docs/verification/T9_CUTOVER_DECISION_PACKET_2026-12-03.md) with G1–G10 evidence and open decisions. Updated the trial and rehearsal instructions, preserving blank live outcomes.
- Extended lifecycle L98 to test availability at the exact Booqable return time while the hold remains active. Added the missing Manager assertion to the U1–U12 helper.

### Ruled

- Applied R-24.1 and R-25.1, R-25.2 and R-25.7. The last five clean trial days, 14 consecutive clean freeze days and written owner/accountant sign-off require separate receipts. The owner must reconcile the schedule with the current subscription terms.

### Verified

- On Windows Node 24.19.0, source `3137ec2c36fe67ee11014acd1a613e0b51d513b0` passed 275/275 migrations and 102/102 lifecycle checks in one local run. L98 verified overlap refusal, release after cancellation and eligibility from the exact end boundary.
- Four focused mock suites passed 51/51, and standalone synthetic reconciliation and migration rehearsal passed 10/10. The U1–U12 helper and 16 local evidence links passed.
- Configured local Booqable raw files have 6 July 2026 filesystem timestamps. Main has no runtime or scheduled external-hold sync caller and no staff calendar integration for the hold view. A fresh Booqable export and independent parity receipt remain open.
- The unchanged lockfile audit reported 15 moderate, 1 high and 3 critical advisories. Full ordered gates, coverage and remote CI remain outstanding for this local branch.

### Completion
| Dimension | Counts | Now | Δ |
|---|---|---|---|
| Backend | actions implemented / total | 118 / 118 (100%) | +0 |
| Real data | DB-only · mixed · seed · none / 72 | 58 · 0 · 0 · 14 |  |
| DB enforcement | gates in Postgres / 9 | 9 / 9 (100%) | +0 |
| Permissions | capabilities mapped / declared | 89 / 89 (100%) | +0 |
| Lifecycle | steps green / total | 102 / 102 (100%) | +0 |
| Overall | structural mean of five | ≈ 96% | — |
Migrations 275 files · check:pglite 275/275 applied, 0 failed (recorded 2026-12-03T17:23:44.543Z). Suite: NOT VERIFIED — focused or unspecified run: 51/51 passed, 0 failed (recorded 2026-12-03T17:26:09.825Z).
Coverage suite: NOT VERIFIED — invalid test receipt.
Gates read from .lifecycle-result.json, written 2026-12-03T17:26:05.517Z.
Counted by `npm run completion`, not typed.
Structural coverage only. Functional, hosted, integration and device acceptance: NOT VERIFIED by this counter.

### Remaining

- T9-01 needs approved current exports, four legacy rate dispositions and fresh three-day pricing parity. Existing records were preserved.
- T9-02 needs an approved caller, observed calendar/booking visibility, and source-to-staging hold reconciliation. Review its current roadmap marker against the runtime gap.
- T9-03, T9-07 and T9-09 need the approved staging preflight, staff sign-ins and practical assessment, a three-person U1–U12 desktop round and actual trial receipts. T9-04 requires Babin's dated decision after evidence review.


## Review disposition

Reconcile current T9-02 implementation status, actual source freshness, staff calendar coverage and approved sync caller; confirm trial dates and subscription terms, independent parity and written sign-off. Preserve the source-only run evidence without copying historical completion counters to the current roadmap. Links inside the verbatim entry retain their original text and may refer to the original file location.
