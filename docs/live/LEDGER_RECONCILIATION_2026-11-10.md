# T1-03 — Read-only ledger reconciliation, 10 November 2026

Source: Supabase connector `list_migrations` for the project identified in `docs/plans/README.md`. The resulting metadata-only snapshot is `schema_migrations_2026-11-10.txt`. No migration or data was applied or modified.

`node scripts/plan-migrations.mjs docs/live/schema_migrations_2026-11-10.txt` exits 2 and refuses to issue an apply plan. It finds 228 local files, 157 live ledger rows, 148 exact matches, 73 pending names, seven candidate renames, two hazard findings (both concern `0047_seed_reference_corpus.sql`), two unexplained names, and the known duplicate 0188 prefix. These are name comparisons, not proof of migration equivalence or safety.

The ledger includes `0225_owner_approved_glossary_revisions` at version `20261107105159`, absent from the 17 October snapshot. A matching name does not establish identical statements, ordering safety, deployment intent, or current function state; compare against the restored staging copy before forming an apply plan.

Read-only metadata on the two unexplained entries: the recorded statement for `archive_bakery_pos_schema` contains a CREATE SCHEMA, and a `bakery_archive` schema exists; this does not establish ownership or permission to change it. The recorded statement for `0047_seed_tail_b917_equipment_line` contains an INSERT; its relationship to the local seed remains unverified. Preserve both and their data. No row contents were queried.

The seven candidate renamed entries and their local files have different raw body hashes and sizes. Local migration files include documentation and may have evolved; byte inequality alone neither proves nor disproves semantic equivalence. Do not accept any rename until the actual bodies and current objects are compared, later replacements are considered, and the comparison is checked on staging. Do not re-run the one-shot seed.

Remaining: T1-01 backup and T1-02 restored staging; detailed comparison of the seven candidate pairs and both unexplained statements, with sensitive values kept private; resolve the one-shot collision with Babin; review the out-of-order 0225 dependencies; then re-run the planner. No apply plan is authorized by this report.

## T1-02 staging provisioning

Created `babin-staging` in the production organization (`ujuzxeowrexnysglqajw`) with the quoted $0/month project cost. Reference: `klhmsrunqrdxjudyhnkm`; region: `ap-southeast-1`; status observed: ACTIVE_HEALTHY; PostgreSQL 17.11. Public schema table inventory is empty. Production project reference remains `sxguwvgoserhdolewibb`.

Restore NOT RUN. The project-creation connector returned no database password. A private staging connection URI is required for psql restore; never substitute the production URI. Off-site backup copy, restored row-count reconciliation, staging login restrictions and restore-duration proof remain outstanding. No production data was copied into this project.
