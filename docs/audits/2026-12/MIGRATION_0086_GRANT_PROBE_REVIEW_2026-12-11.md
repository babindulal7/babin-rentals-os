# 0086 probe: the two table grants it needs (review draft)

Dated review, 11 Dec 2026. **Draft for review. Not committed. Not applied anywhere. Live untouched.**

Patch: [0086_grant_fix.patch](0086_grant_fix.patch). The working-tree migration is unchanged; the patch was tested in a temporary edit and reverted.

## What failed

The local rebuild (`npm run db:apply`) applied 82 migrations, then stopped at `0086_invoice_write_rights_and_draft_without_number.sql`:

`ERROR: permission denied for table invoices`

It is raised by the Accounts insert in the behavioural probe (line 302). Nothing after 0086 was applied.

## Root cause

- The probe runs as `authenticated` (`set local role authenticated`, line 299). PostgreSQL checks table privileges before any row policy is consulted, so the policies never get to decide.
- No migration before 0093 states a base-table privilege for `authenticated`. 0093's header says the hosted platform's default privileges supplied it on live, and a fresh database does not get that default. 0086's probe was written against live, so it cannot pass in a rebuild.
- Measured in the local database at the 0085 state: `authenticated` holds INSERT on 1 of 125 public base tables. `invoices`, `invoice_lines` and `users` hold no SELECT, INSERT or UPDATE for it.
- Not the cause: the policies, the catalogue post-conditions (they passed), or `auth_user_role()`. That function is SECURITY DEFINER since 0073, so it needs no grant on `users`.

## Proposed change

Two statements and a comment, placed after the policies and before the post-conditions in 0086:

```sql
grant select, insert, update on public.invoices to authenticated;
grant select, insert, update on public.invoice_lines to authenticated;
```

- Same pattern as 0078, which states `grant insert, update on daily_closings to authenticated` for the same reason.
- SELECT covers `RETURNING` and the probe's reads. INSERT and UPDATE match the policies 0086 creates. No DELETE, per Law 3.
- Convergent: 0093 revokes all table privileges and re-grants the same shape, so a rebuild ends in 0093's state.
- Expected to be a no-op on live, because 0093's header records that live already holds this shape. Not re-read today. Check live before 0086 is ever applied there (N-5).
- `invoice_lines` UPDATE is not exercised by the probe. It is granted because 0086 creates `invoice_lines_update`, and 0093 grants it too.

## Evidence

| Check | Result |
|---|---|
| Control: 0086 as written, ending in ROLLBACK | Fails with `permission denied for table invoices`, the known error |
| Candidate: 0086 with the two grants, ending in ROLLBACK | Passes. Post-conditions pass. Behavioural probe passes: Accounts raises a numberless Draft, the line moves the totals, and Coordinator is refused by RLS on both tables |
| 0086 to 0093 forward, candidate, one rolled-back transaction | 0086, 0087, 0088, 0089, 0090, 0091 and 0093 pass. 0092's behavioural half is skipped (see below). One transaction rather than file by file, so the file-by-file gate below is the authority |
| Database after the runs | Unchanged: policy fingerprint identical, `invoice_no` still NOT NULL, no INSERT grant for `authenticated` on `invoices` |
| `npm run check:rebuild` on the patched file (scratch database `rebuild_check_9436`, left in place by the gate) | **282 of 284 applied, 2 failed** (0170 and 0182, below). The gate then skipped its grants check. Not green |
| `npm run check:pglite` and `npm run check:lifecycle` (R-35) | Not run |
| `scripts/windows-disposable-verify-manifest.mjs` | Fails on the patched file with `Working migration content drift`. The manifest pins 0086's blob. Expected. Regenerating it is a reviewed step |

All psql runs used `ON_ERROR_STOP=1`, as the apply script does. Runs that were meant to be tests were rolled back.

## Rebuild gate result (patch applied in the working tree for this run only)

`npm run check:rebuild` applied 282 of 284 files. Two failed:

- **0170_astra_phase0_authorization.sql**: `schema "storage" does not exist`. The gate's scratch database has an `auth` schema and no `storage` schema. The dev database has `auth`, `extensions`, `realtime` and `storage`. That points at the gate's bootstrap rather than the migration. Not verified: whether 0170 passes in the dev database, because `db:apply` has only been run up to 0086.
- **0182_client_collectors_and_id_on_file.sql**: `function public.auth_driver_has_open_booking(uuid) does not exist`. A cascade. 0170 defines that function.

Because files failed, the gate skipped its grants check. The 0093 shape was checked in the forward run above, not by the gate.

The gate printed `282 applied, 2 failed.` The background wrapper reported exit 0, but the script calls `process.exit(1)` when failures exist. I did not re-run the gate to settle that. Treat the printed result as the result.

The working-tree migration was returned to the committed text after the run.

## 0170 follow-up: the failure is in the gate's storage bootstrap

- 0170 creates policies on `storage.objects` with no guard. The gate builds its scratch database by copying `auth` from the running stack and nothing else, so `storage` does not exist there. The dev database has the hosted-style `storage` schema (buckets, objects, and the storage functions).
- 0182 calls `auth_driver_has_open_booking`, which 0170 defines. It fails only because 0170 does.
- The PGlite prelude (`supabase/pglite-prelude.sql`, lines 70 to 72) stubs `storage.buckets` and `storage.objects`. That is why `check:pglite` runs 0170 green. The Postgres gate has no storage at all.
- **Probe** (scratch, not the repo): the gate's bootstrap, plus `storage` copied from the running stack, plus the patched 0086. Result: **284 applied, 0 failed.** Bootstrap check `1|1|1|1`. The gate's six grant probes `1|1|1|1|1|1`.
- **The gate itself** with the change in [check-rebuild-storage.patch](check-rebuild-storage.patch), run from a scratch copy of the repo, with the patched 0086: **green. 284 applied, 0 failed. Grants verified. "The migration set builds a database from scratch."** The gate dropped its own scratch database on success. The repo itself was not changed by the run.
- Alternative not recommended: guard 0170 the way 0129, 0133 and 0152 are guarded (`if exists ... storage.objects`). That would make the gate green too, but no rebuild would ever run the storage policies, so their behaviour would never be proven there. The gate change keeps them under test.

## 0092 has the same gap, and skips where 0086 would fail

0092's behavioural probe (Law 6: a Warehouse user cannot rewrite a price) checks for UPDATE on `products`. When that is missing it prints a NOTICE and returns. Its own comment calls this the DR gap. On any rebuild the price-guard proof therefore does not run. It runs only where grants exist, which is live. The trigger itself is still installed. The forward run shows the notice:

`0092: authenticated holds no UPDATE on products in this database, so the behavioural probe cannot distinguish this guard from the missing grant.`

The same fix would make that probe run: state the grant it needs in 0092. It is not in this patch. The skip is a deliberate, documented choice in a Law 6 file, so it is for the owner to decide.

## Options considered for 0086

- **A. State the grants in 0086 (proposed).** The probe then tests the policies. Matches 0078.
- **B. Grant inside the probe's rolled-back subtransaction.** Proves the policy, but the migration's committed text still lacks the grant its own probe needs.
- **C. Skip the probe when the grant is missing, as 0092 does.** A rebuild would then never prove that Accounts is admitted or Coordinator is refused. Rejected, because it makes the gate weaker.
- **D. Move the probe after 0093.** Correct ordering, but it needs a ledger number and separates the proof from the policies it proves.

## Not checked

- A green rebuild: 0170 and 0182 fail in the gate, and the gate's grants check did not run.
- `check:pglite` and `check:lifecycle`: R-35 requires both green in one run before a migration is marked Verified. Not run here.
- Live: nothing applied; live grants not re-read.
- The app: not driven. No UI path was touched.

## Decisions for the owner

1. Accept option A and the patch. Then regenerate the Windows disposable manifest, as the earlier lane did.
2. 0092: keep the rebuild skip of the Law 6 price probe, or state its grant too.
3. Apply the gate change in [check-rebuild-storage.patch](check-rebuild-storage.patch). It copies `storage` the way the gate already copies `auth`. Recommended. It changes a verification script, not a migration.
4. Observed, not decided here: live gives `authenticated` direct INSERT on `invoices`, while invoices are created through the `create_invoice` RPC (0096). Whether direct table writes should be narrowed is a permissions question for `PERMISSIONS.md`, separate from this fix.

## Apply or revert

- Apply after review: `git apply docs/audits/2026-12/0086_grant_fix.patch`. Applying it makes the Windows manifest verify fail until the manifest is regenerated.
- Revert: delete the patch. The working-tree migration is already the committed text (checked with `git diff`).
