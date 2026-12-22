# PR 669 security and permission acceptance

Status: **NOT ACCEPTED.** The security patch is committed on the candidate as `710cff19d`. Several
controls listed in the brief are enforced in SQL that has not been replayed on the final candidate.

## 1. Security patch (`aa8b8bb02`)

Committed as `710cff19d` (unverified). Done, then pending:

- Done: apply the patch's source and test changes to the candidate.
- Done: renumber `0325_backend_security_hardening.sql` to `0328`, update its header, and update the
  inventory test and the planner that name `0325`.
- Pending: review `supabase/config.toml` (verify_jwt per function) before any deploy. **Deployment
  requires owner approval** and is outside this task. Do not deploy.

## 2. Permission checks

Status is per control. "Backend" means enforced in SQL or a server action. A frontend-hidden
control is not counted.

| Control | Backend enforcement | Test in this session | Status |
| --- | --- | --- | --- |
| Pilot switch: Owner and Admin only | `set_setting` (migration `0297`) | pilot focused tests (V, unit) and lifecycle step `L152` (not run) | partly verified |
| Pilot view: Owner, Admin, Manager, Coordinator | client menu gate and `rbac.canViewRentalIntelligencePilot` | `BookingDetail.layout` (39 of 39, V) | verified (unit) |
| Store credit: Owner, Admin, Manager | `0322` and the lifecycle steps | not run in this session | prior evidence (`e6b0520a2`) |
| Warehouse and Technician: no money writes | `0327` (re-landed Law 6 guards) | not run in this session | prior evidence (`e6b0520a2`) |
| ID documents: floor sees masked digits only, no PAN (O-75) | `client_id_documents` policies in `0327`; `client_directory_v` | not run in this session | prior evidence |
| Driver minimum access | RLS and RPC grants | not checked | N |
| Client isolation | portal RLS (`0110`) and the `0319` views | lifecycle steps (not run) | N |
| Reservation ownership | RPC checks | not checked | N |
| Privileged RPC authorization | grants in `0093`, `0150`, `0288` | not checked | N |
| Payment and settlement safeguards | `0107`, `0118`, `0136`, `0164` | not checked | N |
| Audit-event integrity | `0046`, `0091`, `0154` | not checked | N |
| Inventory custody restrictions | `0102`, `0173` | not checked | N |

## 3. Tests this session

- Unit-level permission tests on the pilot gate pass (168 of 168 in the focused set).
- The lifecycle suite (`check:lifecycle`) and the migration replay (`check:pglite`) were **not
  run on the final candidate**. The earlier green results (127 of 127, 325 of 325) are from
  `e6b0520a2` and are stale after the pilot and P0 ports.
- No unauthorized role has been shown, on this candidate, to be refused by a privileged RPC.
  That requires the lifecycle run.

## 4. Known risks

- Production has no `0291` (see the migration reconciliation). Not a security change but a
  schema-state risk.
- `anon` holds table-level SELECT on `damage_findings` in replays. RLS is the guard. Pre-existing,
  not changed by this candidate, and recorded in the P0 note.

## 5. Pre-push audit findings

An independent read-only audit ran before the push (workflow `wf_b6cd1a7e-975`: secrets, scope, claims,
pilot and port fidelity, security risk, with each finding re-checked against the code).

Changed after the audit, in the fix-up commit:
- 0328 revokes DML on `payment_intents` from `anon` as well as `authenticated`. Post-condition 2 checks
  both roles, so the migration would otherwise have aborted.
- 0328 revokes EXECUTE on `get_calendar_feed(text)` from `authenticated`, with a post-condition. The
  calendar-feed function calls it with the service-role key (`SUPABASE_SERVICE_ROLE_KEY`), so the
  function is unaffected. Before this change `authenticated` could execute the function.
- 0328 header says "Privilege changes only", not "Grants only": the file has no GRANT statement.

Not changed. For owner review before any deploy:
- `pay-verify` is set to `verify_jwt = false` in `supabase/config.toml` and has no provider-signature
  check. The config comment says a real implementation must verify the signature before any write. It is
  inert today.
- `rider_complete_delivery` (migration 0190, reached from `rider-link`, which has `verify_jwt = false`)
  stores the anonymous caller's signature and photo URL in `delivery_job_events.metadata`, with
  minimum-length checks only. Pre-existing; not changed by this branch.
- Replaying a valid unsubscribe token increments `offer_campaigns.unsubscribed_count` on every call
  (0224). Pre-existing; not changed by this branch.
- The `opening_balances` post-condition in 0328 guards the app's direct write path. It does not depend on
  a privilege this migration changes.
