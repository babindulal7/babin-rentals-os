# Migration number gaps — evidence register (RC-24, 24 Dec 2026)

Scope: every number in 0001–0376 with no file in the RC-24 tree (`supabase/migrations`, 372 .sql files,
367 numeric plus 5 timestamp-named; 0188 is a documented duplicate prefix). Classification uses only
the evidence cited. No placeholder migration is created for any of these numbers.

| Number | Classification | Evidence (file and text) |
|---|---|---|
| 0083 | Unverified | Named only as a "historical gap" in the migration-inventory note (`docs/` status text). No ledger row, no PR, no deletion record found. |
| 0084 | Unverified | Same as 0083. |
| 0175 | Superseded (renumbered on a branch) | A 25 Oct status banner says "0175" on disk is `0177_verified_return_reservations.sql`, renumbered on its branch. |
| 0299 | Superseded (omitted deliberately) | PROGRESS entry for R-03: "Omitted `0299` so `main`'s `20261125150654_cancellation_branch_boundary.sql` …" |
| 0304 | Intentionally unused (skipped) | `docs/plans/MIGRATION_LEDGER.md` note: "0304 skipped: #659's email hardening moved to 0319." PR #659 superseded by #662 (0319). |
| 0320 | Superseded by 0327 | Ledger row 0327: "written as 0320 on 18 Dec; dropped by the #666 revert #670." PROGRESS: "Kept migration `0327` as the re-numbered 0320 sweep … the old `0320` file is not reintroduced." |
| 0336 | Reserved, never written | Ledger: "0336 staff profiles (deferred; 0336 reserved)." RC-23 staff profiles is `0371_staff_profiles.sql`. No file. |
| 0337 | Superseded (renumbered) | Ledger row 0350: "was 0337 on PR #692." |
| 0338 | Superseded (renumbered) | Ledger row 0351: "was 0338 on PR #692." |
| 0339 | Unverified | Ledger: "0339 client invoice view (waits for Babin, N-1)", not ported. RC-23 has `0372_client_finalized_invoices_view.sql`, but equivalence is not verified. Do not assume. |

## Open items raised by this register
- 0083, 0084 and 0339 need source evidence (git history or the originating PR) before closing.
- 0336 is a reserved number with no file. Keep it reserved or release it through the ledger; do not reuse silently.
- 0377 is not claimed. Allocate only after the global collision check across all branches and PRs.
