# Card verification against the 11 Dec gate run

Date: 12 December 2026. Read-only reconciliation of the roadmap cards in this folder.

**Result: no open card meets all of its "Done when" checks.** The gate run proves the code tree
builds and passes its tests. It does not prove hosted, live, device or owner acceptance. So no card
moved to `done`. Each card below records the part the receipts do verify, and the part that stays
open.

## Receipts used

All receipts come from the PROGRESS.md entry "2026-12-11 - Full 18-step CI gate + isolated DB +
Playwright on HEAD c25738d0". That entry is the source. Nothing here was re-run for this
reconciliation, and no code was changed.

| Ref | Receipt | Result |
|---|---|---|
| R1 | `npm run gates` (full 18 steps), HEAD `c25738d0` | PASS 18/18. Test 8711/8711 (843 files, 0 failed, 0 skipped). Coverage 8711/8711. `check:pglite` 284/284. `check:lifecycle` 102/102. Security cancellation boundary 34 PASS. Contrast 97/97. Build exit 0. `sourceChanged: false`. |
| R2 | Isolated disposable DB tests | Nine-role isolation 17/17. Reschedule and double-booking invariants pass. Booking financial integrity pass. |
| R3 | Playwright, chromium desktop and mobile | 12 passed, 0 failed, 40 skipped (need a disposable CI database or fixtures). iPad/webkit not run. |
| R4 | Offline Windows contracts | 156/156 pass. |
| R5 | Windows migration manifest verifier | PASS, 284 files, `sqlExecuted: false`. |

The migration set is Verified under R-35: R1 has `check:pglite` and `check:lifecycle` green in one
run.

**Scope limit.** R1 to R4 are receipts for `c25738d0`. The branch head is now `16e91d02`. The diff
`c25738d0..16e91d02` touches PROGRESS.md, RULINGS files, audit documents, `scripts/check-rebuild.mjs`
and the manifest `sourceCommit` only. No migration and no app code changed, so R1's app and database
evidence still describes the same files. No gate was re-run after `c25738d0`.

## Cards that stay open

`status` below is the status at the time of this check. It did not change.

| Card | status | What the receipts verify | What stays open |
|---|---|---|---|
| T0-04 Branch triage | doing | Nothing. Branches and owner approval are outside the gate. | Owner approval for deletion batches; full classification. |
| T0-09 Active CI + local gates | acceptance_pending | R1 records the local verification outputs without credentials (done-when 3). | GitHub `main` branch protection or ruleset (done-when 1, 2, 5). Owner action. |
| T1-01 Backup and restore drill | ready | Backup and dump validator tests pass inside R1. | A real `.sql` dump with a recorded SHA-256, stored off the laptop. Babin. |
| T1-07 Cloudflare Pages | doing | R1 build step passes (`tsc --noEmit && vite build`, PWA precache). | Hosted Pages deploy, `_headers`, single-page fallback, Cloudflare Access, DNS. |
| T1-08 Error monitoring | doing | The telemetry PII tests pass inside R1. | A forced error on staging must appear in Sentry with path only. |
| T1-11 Live smoke test per role | ready | The cutover E2E invariants pass inside R1. | Sign-in and checklist on live, per role, after each batch. |
| T1-13 Real staff accounts on live | ready | Nothing. Live accounts are outside the gate. | Roster logins and one sign-in each. Babin. |
| T1-14 Performance on real devices | doing | R1 build passes and reports bundle sizes. | First-load timing on a phone and iPad over 4G. Phase 2 for iPad. |
| T2-11 Device day | todo | Nothing. | Physical iPad, scanner and printer day. Owner deferred to Phase 2. |
| T2-14 Scan a label | acceptance_pending | Nothing. | Bluetooth scanner timing. Phase 2. |
| T7-05 Fonepay | acceptance_pending | Code is in the gated tree. | Live merchant credentials, sandbox runs, one real Rs 10 payment. |
| T7-09 Bot and abuse protection | acceptance_pending | The standalone abuse helper tests pass inside R1. | Portal and server integration, and acceptance on the configured domain. |
| T9-01 Catalogue and clients | acceptance_pending | Nothing. | Staging evidence and independent pricing evidence. |
| T9-03 The trial | doing | Nothing. | Counter trial with real staff on real accounts. |
| T9-04 Go / no-go | todo | Nothing. | Owner decision. |
| T9-05 Day X | todo | Nothing. | The cutover day itself. |
| T9-06 Run-off | todo | Nothing. | Work after day X. |
| T9-07 Staff training | acceptance_pending | Nothing. | Phase 1 desk and floor training sessions. |
| T9-08 Archive Booqable, then cancel | todo | Nothing. | Cutover archive and the owner's cancellation. |
| T9-09 Usability test rounds | doing | Nothing. | Staff usability rounds. |

(Card T2-01 appears in `README.md` only as the card-format example. It is a real card in
`T2_FLOOR.md`, not an open item in this list.)

## Cards that were already `done`

They keep their status and their own evidence. R1 adds no new claim to them: a green gate is not a
merge, a hosted acceptance or a device receipt. This file does not re-certify them.

## What would move these cards

- Hosted staging runs and role sessions: T1-07, T1-08, T7-05, T7-09, T9-01.
- Live work by Babin: T1-01, T1-11, T1-13, T9-03 to T9-08.
- Physical devices: T1-14, T2-11, T2-14, T9-07.
- Owner approval: T0-04, T0-09, T9-04.
