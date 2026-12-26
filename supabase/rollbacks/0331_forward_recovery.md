# 0331_rc19_client_write_and_identity_privacy — forward recovery (no SQL rollback)

**Why there is no revert SQL.** The previous `0331_revert.sql` re-granted `insert, update, delete, truncate`
on `public.online_profiles`, `delete, truncate` on `client_collectors` and `client_id_documents`, and
restored the pre-RC-19 client write policies. Those privileges were removed deliberately by RC-19.
Running that file would reopen client-side write paths and must not be done.

**What to do instead, if a defect is found in 0331:**
1. Do not run any rollback that grants write or truncate privileges to `authenticated` on the identity tables.
2. Write a new forward migration with the next free number (confirm it against the global collision check first)
   that narrows or corrects the specific policy or grant at fault.
3. Verify with the PGlite security tests and the lifecycle probes for client identity before applying it.
4. Apply only after the Owner's separate hosted-migration approval (N-5).

**Note on the other RC-19 change.** The manager-approval default moved in 0369 (not 0331). Its revert is in
`supabase/rollbacks/0369_revert.sql`, which changes only the routing function and one seed row and grants nothing.
