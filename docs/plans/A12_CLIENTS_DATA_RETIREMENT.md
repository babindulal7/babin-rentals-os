# A12 · Retire the `CLIENTS_DATA` export

Status (5 Dec 2026): **partly done.** The booking combobox no longer falls back to the seed. The export itself stays, because live and mock screens still read the 26-row seed. Source: item A12 of the 2 Sep TODO sweep (`docs/audits/2026-09/TODO_SWEEP_2026-09-02.md`, historical; the item itself is still open).

Not a mechanical rename. One reader is on a live screen and resolves real booking numbers against the seed, so retiring the export changes what a live case links to.

## Readers, checked 5 Dec 2026

| # | Reader | Kind | Effect of retiring it | Action | Needs |
|---|---|---|---|---|---|
| 1 | `modules/operations/CasesWorkspace.tsx:614` → `lib/queries/cases.ts:80`, which delegates to `data/clients.ts` `findClientIdByBooking` | **Production, live** | A live case's counterparty link resolves real booking numbers against the seed: a wrong link or none | Read the booking's client through the query layer: async, with loading and error states | A bookings→client read in `lib/queries`. Keep today's plain-name fallback for an unlinked booking |
| 2 | `modules/reports/CustomReport.tsx:174` (clients domain) | **Production report** | Every mode shows seed clients | Read clients through `lib/queries/clients`, the same async pattern as the file's other domains | Engineering only |
| 3 | `data/clients.ts:1047`, default parameter of `findClientIdByBooking` | Dead after #1 | None | Delete with #1 | #1 |
| 4 | `modules/rentals/booking/ClientCombobox.tsx` default | Dead: the only caller passes `clients={clientPool}` | None | **Done 5 Dec:** module-level `NO_CLIENTS` default; the `lib/queries/clients` import is gone | — |
| 5 | `data/communicationSettings.ts` (lines 5, 403, 536) | **No importer outside tests** | None | Delete the module, or keep it and repoint it | **Babin:** the repo's law says nothing is deleted without a named terminal action |
| 6 | `lib/queries/clients.ts:1149`, re-export in the export list | Follows #1–#5 | None | Delete | #1–#5 |
| 7 | `data/clients.ts:221`, the seed array | Last | None | Delete the array | All above |
| 8 | Tests: `modules/clients/__tests__/ClientDetail.{membership,edit,block,reminders}.test.tsx`, `data/__tests__/creditStop.test.ts`; `vi.mock` blocks naming `CLIENTS_DATA` in `ClientCombobox.placement.test.tsx` and `bookingSearchControls.test.tsx` | Tests | None | Point the tests at their own fixtures. Remove the mocks once their module stops naming the export | With each reader |

## Order

1. #4 (done 5 Dec).
2. #2, `CustomReport`.
3. #1 and #3, the cases path. This is the live one: check the loading, empty and error states, and whether a booking with no client still reads as the plain name.
4. #8, the tests.
5. #6 and #7, the deletions.
6. #5, once Babin answers.

## Verification, per step

- `npm run typecheck`, `npx eslint <file> --max-warnings 0`, and vitest on the touched folders.
- Drive the changed screen in `npm run dev:mock` at 375, 820 and 1440 px (CLAUDE.md).
- Step 3 is a live read. If it needs a new RPC or view, that is a migration: claim its number in `docs/plans/MIGRATION_LEDGER.md`, write it, and test it with `check:pglite` and `check:lifecycle` together. Do not apply it (N-5).
- Full `npm run gates` before any push.

## Blocked on Babin

- **#5:** delete `data/communicationSettings.ts`, or keep it and repoint it? Nothing outside its tests imports it.
