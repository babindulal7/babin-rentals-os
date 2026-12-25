# RC-19.2 Client portal write restrictions

Migration `0331_rc19_client_write_and_identity_privacy.sql` (revert `supabase/rollbacks/0331_revert.sql`). Negative cases: `scripts/rc19-security-negatives.mjs`. Results: RC-19-VERIFICATION.md.

## Reproduced defects (baseline: migrations 0330 to 0333 skipped)

| Case | Defect | Result on base |
|---|---|---|
| D-OP-1 | Client A updates its own online profile | allowed (1 row) |
| D-OP-2 | Client A deletes its own online profile | allowed (1 row): a physical delete, against Law 3 |
| D-CC-1 | Client A inserts a collector with an ID number | allowed (1 row) |
| D-CC-1 | Accounts inserts a collector | allowed (1 row); the app's collector set excludes Accounts |
| D-CC-3 | Client A updates the collector of its client | allowed (1 row) |
| D-CC-3 | Accounts updates the collector of client A | allowed (1 row) |

Root cause: `online_profiles_self` is `FOR ALL` (0257, re-altered by 20261124223115). `client_collectors` insert and update carry Client branches (0182). The table grants give `insert, update, delete, truncate` to authenticated by default (0093), and no migration revokes them.

## Fix

- `online_profiles`: write privileges (`insert, update, delete, truncate`) revoked from authenticated. The client keeps `online_profiles_self` for its own row. Profile writes still go through `online_profile_save` (0257), a security-definer RPC, which does not depend on these grants. The 2026 migration names `online_profiles_self`, so the policy is not dropped (dropping it broke the chain; see the verification record).
- `client_collectors`: the Client branches of insert and update are removed. Staff writes follow the application's approved collector set, `canManageClientCollectors` in `src/lib/rbac.ts`: Owner, Admin, Manager, Coordinator, Warehouse, Technician. Accounts and Driver are refused, which matches the application.
- DELETE and TRUNCATE revoked from authenticated on `client_collectors` and `client_id_documents`. No identity row can be physically removed by an application role (Law 3).
- `client_id_documents` writes are unchanged: Owner, Admin, Manager and Coordinator only (0328, O-72). Clients cannot write them.

Email matching, the other half of RC-19.2 ("a staff account must not acquire client permissions through email matching"), is closed by `0330` (RC-16, R-1221.9): `auth_client_id()` resolves a client only for the Client role. Case R-EM-1 fails on base and passes after `0330`.

## Preserved functionality

- A client reads its own profile through `online_profiles_v` (case R-OPV-1) and its own collectors (R-CC-1), and its own ID number in full through `client_id_documents_v` (R-CIDV-5).
- A client saves its profile through `online_profile_save` (case A-OP-1, passes after the fix).
- Staff record and update collectors in the approved set (A-CC-1, A-CC-2) and ID documents in the O-72 set (A-CID-1, A-CID-2).

## Denied operations and mutation check

Every denied write is run inside `begin` and `rollback`. The target table is hashed before and after the statement. The case fails if the statement succeeds, or if the table hash differs. On the post-fix chain every denied write is refused by privilege or policy, and no table changes (see RC-19-VERIFICATION.md).
