# RC-19.8 Staging and browser acceptance

Status: **not executed**. No hosted staging test is marked as passed, and no browser test was run for this SHA.

## What was not done, and why

- **Hosted staging.** No staging URL, no authorized role credentials and no `SUPABASE_ACCESS_TOKEN` are present in this environment (RC-13, RC-14 and RC-19-CANDIDATE-IDENTITY.md record the same blocker). The work order also forbids applying remote migrations or creating staging users without separate authorization, so none was attempted.
- **Local Playwright acceptance for nine roles.** Not built or run in this pass. On this machine, with other agents' gates running, the browser runs were not reliable, and the time went to the database security work the work order puts first. The plan below lists what the acceptance must cover.

## Plan for the acceptance (to be executed, not claimed)

For each of the nine roles (Owner, Admin, Manager, Coordinator, Accounts, Warehouse, Technician, Driver, Client), with a session isolation check between roles:

| Area from the work order | What the acceptance must show | Negative-set coverage already in place |
|---|---|---|
| Login and session isolation | a session for one role cannot read another role's pages or data | database-level only |
| Client profile and ID document access | a client sees its own profile and ID number; Coordinator sees the masked number | R-OPV-1, R-OPV-2, R-CIDV-5, R-CIDV-2 |
| Booking and branch isolation | a Warehouse user does not see or link a booking in another branch | D-EV-1 (link only) |
| Evidence upload, linking and locking | a locked booking's evidence cannot be changed in the UI or by API | D-EV-4 to D-EV-9 |
| Deposits, refunds and expenses | the release control is hidden or refused for every role except Owner; self-approval is refused | D-DEP-1, D-EXP-1, D-EXP-2 |
| Inventory, dispatch, returns and settlement | unchanged by this pass | not covered |
| Staff permissions and settings | unchanged by this pass | not covered |
| Booqable reconciliation | unchanged by this pass; Booqable stays authoritative during the parallel trial | not covered |

The database negatives cover the authorization rules. A browser test would also check that the UI does not offer an action the database refuses. That is the part not verified here.

## Known UI change that needs a browser check

`canReleaseDeposit` now returns true for Owner only. The deposit-release control is therefore hidden for Admin, Manager and Accounts. No browser test confirmed the control is hidden, so it is marked unverified.
