# RC-16: reconciliation of the candidate with release, integrate and main

Written 21 Dec 2026 on `claude/release-step3-20261221`. Commit SHAs are in the PROGRESS entry and the issue #676 comment, not repeated here.

## 1. What contains what

| Comparison | Result |
|---|---|
| `origin/release/v1-internal-trial` (171eafb6d) into candidate | Release is fully contained. 0 release-only commits. |
| `origin/main` (343798ce5) into candidate | Main is fully contained. 0 main-only commits. |
| `origin/integrate/release-rc-20261221` (787d196b1) into candidate | Integrate has 2 commits the candidate lacks: `21f01a772` (RC-13 reports) and `787d196b1` (RC-14 reports). Both are docs only. Merged in RC-16 by a normal merge. The integrate branch is not written to. |
| Integrate code versus candidate code | 42 files differ. These are the candidate's own work: KEEP fixes, 0319, 0328, 0329, the release merge, and the records. |
| Integrate was not assumed finished | Its last commit was 787d196b1 (RC-14). The session is not known to have stopped, so the integrate branch is read, never written. |

## 2. Release lines the candidate removed

106 files differ from release. The removed release lines were checked one by one for the 25 files that carry security, money or policy logic. Each removal falls into one of these groups.

| Group | Files | Verdict |
|---|---|---|
| **Stronger replacement** of release code | `supabase/functions/_shared/pushDispatchHold.ts`, `push-send/index.ts`, `_shared/notificationGuards.ts` (constant-time service-key compare; CORS allow-list), `calendar-feed/index.ts` (fixed error text), `supabase/migrations/0325_collateral_documents_row_scope.sql` (null-safe `is distinct from` branch check; notes gated to Owner, Admin, Manager) | Kept. Each is the RC-12 or RULING 2026-12-20 form, which is stricter than release. |
| **Injection fix** (PostgREST `.or()` interpolation replaced by refusal) | `globalSearch.ts`, `cases.ts`, `documents.ts`, `entityLookup.ts`, `productAvailability.ts`, `BarcodeLookupModal.tsx`, `packEquipment.ts`, `readyForPickup.ts`, `createMaintenanceJob.ts` | Kept (R-1221.8). Release interpolated user input into filter syntax. |
| **Money correction** | `CasesReport.tsx`, `CustomReport.tsx`, `PlansAdmin.tsx` (paisa converted once, not twice); `CreatePurchaseRequestModal.tsx` (floor drafts send cost 0, O-71); `LogMaintenanceModal.tsx` (no invented `MJ-2026-` number; a real `recordNo` or an error) | Kept. |
| **Ruled policy change** | `0319` (O-69 allow, R-1221.1 and R-1221.3); `pay-init` (body-only token, R-1221.4); password minimum 6 → 8 (R-1221.2); `canOverrideCreditLimit` gains Coordinator (R-1219.15, ruled 19 Dec, R-1221.11) | Kept, pending Babin's confirmation (see the policy list in `RC-16-REVIEW-DECISIONS.md`). Release code lags the ruling on credit override. |
| **Configuration** | `supabase/config.toml`: email confirmations on (release off), TOTP enrol and verify on (release off; RULING 2026-12-20 fix 5) | Kept. Both are the stricter setting. Email confirmation has no ruling of its own, so it is listed as a trial decision. |
| **Migration renumbered** | `0320_sweep_2026_12_18_fixes` → `0327_sweep_2026_12_18_fixes` (content unchanged) | Kept. The file's own header records the move (the #666 revert took 0320 off main). **Check:** confirm no environment has recorded 0320 as applied. |
| **Transaction wrappers** | `0301`, `0315`, `0316` (`begin;` and `commit;` present once each on the candidate) | Kept. `begin` and `commit` are counted in each file. |
| **Docs and comments only** | `PROGRESS.md`, `RULINGS-*.md`, `PLAN.md`, `docs/live/batch-2/*`, `docs/OPEN_DECISIONS.md`, `docs/plans/MIGRATION_LEDGER.md` | Decided in the register (#1–#7, #21, #22). |
| **Test changes** | `e2e-lifecycle.mjs` (139 removed lines, the L148 rewrite and the L14a additions); `stagingSecretsNotCommitted.test.ts`; `stagingInventory20261121.test.ts` | Register #8, #12, #13. |
| **Feature removal kept from release** | `Today.tsx` (Fleet Intelligence, R-1219.7, O-73); `MaintenanceJobDetail.tsx` (mock fallback still present) | Register #14, #17. |

Release's own fixes are all present. The removed lines were replaced by the same fix, a stricter one, or a ruled change.

## 3. Conflicting rulings, and which one stands

| Subject | Sources that disagree | Stands on the candidate | Status |
|---|---|---|---|
| Client amounts | R-1219.12 (hide, release and main) vs O-69 (allow, local) | Allow (R-1221.1, owner answer) | Confirm |
| Password length | R-1220.17 (12) vs release (6) vs owner's wording (8) | 8 (R-1221.2, owner answer) | Confirm; character classes open (item 3) |
| Coordinator credit override | R-1219.15 (19 Dec, "Yes") vs release code (O/A/M) | Coordinator allowed (ruled) | Release code must follow before release |
| Store credit | R-1219.6 and O-73 (Manager and above) | Manager and above (0322) | Agreed |
| Client ID documents | R-1219.11 and O-72 (Owner, Admin, Manager, Coordinator) | Same on every target | Agreed. Collectors unchanged (item 10). |
| Payment link token | R-1220.16 names only rider-link; payment link has no ruling | Body token (pay-init); fragment link (R-1221.10) | Done; rider path open |
| Fleet Intelligence | R-1219.7 (remove) vs local (keep) | Removed | Item 17 |
| O-66, O-67, O-68 | Answered on local; open on release and main | Open (release's state) | Item 5 |
| Migration 0327 | Release has 0320; candidate has 0327 | 0327 | Item 7; check 0320 never recorded as applied |

## 4. Verification of the security and money fixes that must survive

Each item is verified by a check in the suite, not by reading the diff:

- Service-key compare is constant-time: `src/__tests__/backend-security-patch-20261220.test.ts`.
- The push hold returns 503 for every request: `scripts/test-phase3-security.mjs`.
- Identifier filters refuse PostgREST syntax: `src/__tests__` identifier tests, and `check:security`.
- A client sees only its own rows, and no base message table: lifecycle L14, L14a, and L148.
- A suspended portal identity and a staff account sharing a client's email resolve to no client: lifecycle L14a (new, fails on the 0110 body, passes on 0330).
- The collateral branch check is null-safe: `0325`, checked by `check:pglite` and the security suite.
- A payment link token is never read from the query string or path: `src/booking/pay/__tests__/paymentLink.test.tsx`.
