# RC-19.3 Identity privacy

Migration `0331` (base table) with the existing views. Negative cases: `scripts/rc19-security-negatives.mjs`. Results: RC-19-VERIFICATION.md.

## Requirement

Coordinator must not read full customer ID numbers by default. Accounts, Warehouse, Technician and Driver receive only approved fields. Owner, Admin and Manager follow the existing approved policy. Views and base-table grants must not give an alternate route.

## Defect (baseline)

| Case | Result on base |
|---|---|
| R-OP-4 Coordinator reads `online_profiles` base table | 2 rows, with `id_doc_number` in full (0257: `online_profiles_staff_select` admitted Coordinator) |

The masking view `online_profiles_v` already masked `id_doc_number` for Coordinator (0295), so the defect was the base table, which is an alternate route around the mask.

## Fix

- `online_profiles_staff_select` now admits Owner, Admin and Manager only. Coordinator reads profiles only through `online_profiles_v`, which masks the number (R-OPV-2 passes).
- Owner, Admin and Manager keep the base-table read they had (R-OP-3).
- Accounts, Warehouse, Technician and Driver read no base-table profile (R-OP-5).
- Anon reads no profile (R-OP-6). The earlier grant of table SELECT to anon is still present, and RLS refuses every row.

## Identity fields that remain by design

These are unchanged and listed so the owner can see them:

- `client_id_documents_v`: Owner, Admin and Manager see the full number; Coordinator and Accounts see the last four digits (R-CIDV-1 to R-CIDV-3). This matches O-75 (R-1219.16).
- `client_id_documents` base table: no role can read `id_number` (column grant, R-CID-1). The view is the only route, so there is no bypass.
- `client_collectors` base table: no role can read `id_number` (R-CC-5). `client_collectors_v` masks it, but this pass did not add a negative case for that view, so its role matrix is not verified here. Recorded as an open verification item in RC-19-VERIFICATION.md.
- `online_profiles_v`: Warehouse sees one row for an open profile, with the last four digits of `id_doc_number` and name, phone, company and ID type unmasked (the view as written in 0295). Under the T7-03 spec, Warehouse keeps a masked read. The O-75 ruling says floor roles read no client ID document row, and it names `client_id_documents`, not this view. This conflict is recorded as an owner decision (RC-19-CANDIDATE-IDENTITY.md, decision 3). It is not changed here.

## Views and grants

Both views are owner-run (no `security_invoker`), so base-table RLS does not apply inside them. Their own `WHERE` and `CASE` are the gates. Each was checked against the role matrix (R-OPV-*, R-CIDV-*, R-EM-*). No view was changed in this pass.
