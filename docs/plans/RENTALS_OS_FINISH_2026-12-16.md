# Babin Rentals OS | Internal trial and release plan

16 December 2026 · Kathmandu time · Proposed engineering order. All live actions require separate approval.

**The first goal is a complete rental at the counter.** A staff member can quote a real price, get the required approval, reserve the correct equipment, collect money, hand it out, take it back and close the day with matching stock and accounts. The owner sees only unresolved business decisions.

## One release candidate

Use [OS #655](https://github.com/babindulal7/babin-rentals-os/pull/655) for the combined trial. Freeze unrelated feature work until the counter flow is proven. Keep every source branch until its unique changes, reviews and tests are accounted for. One maintainer integrates at a time. Record the OS commit, Skin commit, result, failing step, evidence link and next action after each run. Rerun the combined checks after each change. A pass on an older revision cannot clear a new one.

- Of 20 open OS drafts, #650, #643, #644, #634 and #636 already contribute to the candidate. Compare them for later fixes before marking any duplicate. Preserve the full progress history.
- [Previous OS run](https://github.com/babindulal7/babin-rentals-os/actions/runs/49628155441) at 068e58b4 passed 8,827 unit tests and 299 disposable migrations. L104 failed on minimum notice at approximately 01:19 NPT. UTC and Kathmandu had different dates. The test now consistently uses Kathmandu and reports any unexpected rejection. Confirm the actual result in a fresh run.
- [Disposable browser run](https://github.com/babindulal7/babin-rentals-os/actions/runs/49628155008) had no executed steps. Confirm runner availability and the GitHub annotation. Use an existing isolated runner with the required disposable services or keep this check open. The mock browser suite covers a different risk.
- [Skin #46](https://github.com/babindulal7/uiux-skin-bros/pull/46) at 575e9ce336509e9d45f3d4fe35572124af087b6f is the design reference. Its [Windows verifier](https://github.com/babindulal7/uiux-skin-bros/actions/runs/49398844825) passed 18 checks including 504 renders. Artifact upload failed during DNS resolution. Restore the evidence upload before accepting it. Keep the published prototype unchanged.

## Working schedule and exit conditions

| Target | Work | Evidence required to move on |
| --- | --- | --- |
| Dec 16–18 | Stabilize #655 and browser runs. Check both sides of Kathmandu midnight. | Full CI, all lifecycle scenarios, clean build, and actual browser results on the same revision. Investigate every skip or missing result. |
| Dec 19–22 | Finish the New Rental and Rentals screens below. Verify quotations and approvals. | A coordinator makes a draft, reloads it, adds standalone accessories and a kit, requests approval and prints an itemized PDF. A manager approves from another session. Saved figures and the downloaded PDF agree. |
| Dec 23–26 | Reconcile payment, cancellation, ID privacy, partial handover and stock controls. | Two simultaneous pickups cannot issue the same unit. Retries cannot double-charge. Unauthorized reads and actions fail. Returns, damage, cleaning, cancellations, cash and deposits reconcile. |
| Dec 27–30 | Rehearse import, restore and staff shifts with synthetic records after privacy preflight. | Compare stock by unit, open bookings, deposits and receivables. Zero unexplained differences. Prove rollback, train both shifts and record unresolved defects. |
| Dec 31–Jan 30 | Conditional internal trial alongside Booqable. | Booqable remains authoritative. Compare both systems daily at 20:00 NPT. Log any mismatch with its resolution. If rehearsal fails, continue normal Booqable operations. |
| Jan 31, 2027 | Conditional internal handoff after owner sign-off. | Verify backup and recovery, import active rentals and future bookings, reconcile balances, staff readiness and all critical tests. On approval switch authority to OS and disable duplicate public booking. Stop and use the rehearsed fallback on any unexplained difference. |
| Feb 18, 2027 | Separate public site and portal target. | Check archive and non-renewal plan by Jan 15. Verify guest requests, manual confirmation, private prices, domain routing and notifications before separate publication approval. |

## Skin integration checklist

Use the FIX1 build in [the pinned design revision](https://github.com/babindulal7/uiux-skin-bros/tree/575e9ce336509e9d45f3d4fe35572124af087b6f/ux1/build). Keep OS authorization, pricing, routing, data and accessibility behavior. Port React components in order. For future design revisions, record the changed screens and rerun their comparisons before advancing the pinned revision.

- [x] First code slice for #655. Add Show serials in equipment filters, preserve serial selection by default, gate draft totals and membership details, and use the reviewed client health masking from #642. Verification pending.
- [ ] New Rental. Group client and dates together, then equipment with compact rows and totals. Keep copy previous, paste list, add bundle and save kit available in search. Preserve tab order, draft recovery and all confirmation guards.
- [ ] Equipment and Rentals. Check category and free-for-dates filters, hold popover on desktop, phone controls, header filter drawer, quick actions and Open booking. Keep sidebar state and focus recovery on close.
- [ ] Add New Rental to the OS browser coverage. Compare desktop 1440, tablet 820 and phone 390 in both themes, plus the existing width and density checks. Save screenshots and keyboard, overflow, console and touch results. A prototype screenshot alone cannot establish OS behavior.
- [ ] Verify Owner and Coordinator permissions separately. For Warehouse, Technician and Driver inspect rendered text, accessibility names, tooltips, search results, popovers, print views and responses for restricted money, PAN, membership, payment terms and billing details. Preserve operational holds. Confirm direct access is denied using synthetic role tests.
- [ ] Check the D153 member example against the OS rules. Rs 19,500 × 20% plus a Rs 25,500 kit × 12% gives Rs 6,960 discount. Check non-member and lapsed cases, VAT, rounding and approvals. Escalate a policy disagreement before changing rates.

## Remaining branches and data safety

1. Compare #652 against #647, #648 and #651 by change. Verify #640 and #645 evidence on the integrated revision. Keep security SQL isolated until review. Preserve the history and confirm the deployment record for 0295 independently of #637.
2. Keep configuration 0296–0297 intact. Recheck reserved 0298–0300 and conflicts with #642 and #646 against the latest ledger. Use unique unused numbers only for unapplied migrations. Verify ledger, clean install, upgrade and rollback in a disposable database.
3. Recover remaining #642 custody and partial pickup work separately. Verify QR lookup from #646 using synthetic tokens and keep private unit data out of public links. Defer #574 print queue and #649 fleet pilot unless needed for the trial.
4. Use #653 for read-only reconciliation. Review #639 target restrictions before any recovery run. Require a disposable target and separate evidence directory. Match duplicates manually. #633 retains the decision to remove samples and disable Pokhara. No live removal is authorized here.

**Release decision** — Any unresolved privacy exposure, incorrect charge, stock conflict, missing critical test or failed restore blocks handoff. Keep Booqable operating and report the specific failure. No merge, deployment, live change, spending or external communication is authorized by this plan.
