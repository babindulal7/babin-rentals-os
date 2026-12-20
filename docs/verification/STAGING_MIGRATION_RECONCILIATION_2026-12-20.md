# Staging migration reconciliation — read-only (20 Dec 2026)

Project: `babin-staging` (`klhmsrunqrdxjudyhnkm`). Repo side: `release/v1-internal-trial` `4fcf67bf0` plus PR #678. **Only SELECTs and log reads were run. Nothing was written, applied or changed.**

## 1. Result in one paragraph
Staging's ledger has 309 rows. Of the 319 migration files on the release branch, **23 are not applied**. Staging also holds one applied migration whose file is not on the release branch (**0322**). Two further "missing" numbers are ledger renames, not gaps.

## 2. The 23 unapplied
`0293, 0294, 0296, 0297, 0298, 0300, 0301, 0302, 0303, 0306, 0307, 0308, 0309, 0310, 0311, 0312, 0313, 0314, 0315, 0316, 0317, 0318, 0319`

Object probes on staging confirm it, with these nuances: objects that 0294, 0308, 0316 (`booking_estimate_total`) and 0319 define as *functions* already exist (an earlier version of the same function). What is absent is the new part: for example `settings.revision` and `settings.last_reason` (0297), `damage_findings.declined_at/decline_reason/declined_by` and the rebuilt `damage_findings_v` (0303), `handover_pickup_totals`, `handover_resumable_sessions` and `booking_stage_transitions.handover_session_id` (0301), `document_access_tokens` (0300), `qr_tokens` (0302), `external_holds.superseded_at` (0311), and the two member-discount columns (0316).

## 3. Not gaps
| Repo file | Staging ledger row | Meaning |
|---|---|---|
| 0271 | `20261203172933 payment_allocation_service_only` | applied under a timestamp |
| `20261125150654_cancellation_branch_boundary` | `20261212081205` (same name) | applied under a later timestamp |

## 4. Applied on staging, absent from the release branch
`0322_law6_clients_credit_guard` (ledger version `20261219153955`). Its file exists only on PR #668's branch (`os01/law6-reverts-20261219`) and PR #669's branch; both PRs claim number 0322. Its header says it was never to be applied before approval; the PROGRESS log of 20 Dec already records this finding for the owner. The rehearsal (§6) applied it before the 23 and found no conflict.

## 5. Ledger hygiene (not blocking, not changed)
Thirteen numbers have two ledger rows: 0188, 0262–0265, 0267–0270, 0273–0276. The repo also has two files numbered 0188. Several `20261123…` rows carry no name.

## 6. Rehearsal on a private throwaway PostgreSQL 17.12 (127.0.0.1, deleted afterwards)
Base = every repo file except the 23, then 0322 from PR #668's branch, then the candidate set. Nothing hosted was touched.

| Set | Result |
|---|---|
| All 23, in numeric order | 23/23 applied, no failure; `damage_findings_v.declined_at`, `settings.revision/last_reason`, `handover_session_id` present; cockpit query and settings query run |
| Tier A: 0297, 0303 | applied; cockpit and settings queries run |
| Tier B: 0293, 0294, 0296, 0297, 0303 | applied; both queries run |
| Tier C: 0293, 0294, 0296, 0297, 0298, 0300, 0301, 0303 | applied; both queries run |

Two earlier tier runs showed a failure in the *base* build (`0088` bigint cast, `0091` deadlock). Both came from several rehearsals sharing one cluster at the same time; the serial re-runs of tiers A and C passed. Treat concurrency of rehearsals, not the migrations, as the cause. This is an inference, not a separate proof.

PGlite (`check:pglite`, 319/319; `check:lifecycle`, 121/121) passed in CI on #678. PGlite is not Supabase: no JWT, no PostgREST.

## 7. What this does not prove
Row data on staging, RLS under a real JWT, PostgREST cache reload, and the effect on the review site. The final step after any apply is `notify pgrst, 'reload schema'`.
