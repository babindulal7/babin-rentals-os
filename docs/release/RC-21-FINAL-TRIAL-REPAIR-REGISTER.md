# RC-21 Final trial repair register

22 Dec 2026. Candidate branch `claude/project-thread-5div6q`. Agent A = engineering and integration (this thread). Agent B = independent reviewer subagent in its own worktree (`/home/user/agentb`), read-only on the candidate.

Status words: **Fixed** = changed and proven by a test that fails without the change. **Done** = finished, no code. **Open** = not done. **Blocked** = needs access or a ruling.

| Task | Sev | Root cause | Agent | Status | Changed files | Commit | Test evidence | Blocker | Owner decision |
|---|---|---|---|---|---|---|---|---|---|
| FX-01 FIX-01 one candidate | P0 | Five release lines with different fixes | A | Done | merges only | `10cab411`, `b496fae4`, `716df3a8`, `25f2288a`, `da52289d` | `RC-21-RELEASE-CONSOLIDATION-MATRIX.md`: every listed branch has 0 commits outside the candidate | RC19-1 not ruled | RC19-1: is this the trial line? |
| FX-02 FIX-02 0329 collision | P0 | PR #687 and the RC both used 0329; #690 too | A | Fixed | `0335_external_hold_sync_sums_bulk_lines.sql`, ledger, `stagingInventory20261121.test.ts` | `716df3a8`, `4e87cb7d` | check:pglite exit 0; lifecycle green; nothing from 0323 up applied on live or staging (`list_migrations`, 22 Dec) | — | — |
| FX-03 Audit fixes F1 to F10 | P1 | Law 8 keys, VAT rounding, downtime holds, Extend clash id | A | Fixed | see `FINDINGS.md` | `188cdf28`, `78b3e841`, `3cdb42ce` | unit tests and lifecycle steps listed in the commits | — | — |
| FX-04 Rulings R-1222.11 to .15, T9-02, W65 | P1 | Owner picks not yet built | A | Fixed | `0340`–`0344`, app code | `17c00d66`, `4e87cb7d` | lifecycle steps L158–L160 and unit tests | — | — |
| FX-05 O-99 damaged quantity stock | P1 | A damage finding needed a serial unit | A | Fixed | `0345_quantity_damage_findings.sql` (+ revert) | `a411a5bf` | lifecycle steps for 0345 | — | O-106 write-off threshold |
| FX-06 FIX-03 payment security (AGB-01 to AGB-16) | P1 | See `RC-21-SECURITY-VERIFICATION.md` | B found, A fixed | Fixed (15 of 16) | `0346`–`0349` (+ reverts) | `da52289d` | lifecycle L170–L182; negative proof 138/150 with 0346–0349 removed | — | O-100 to O-105, RC19-6 |
| FX-07 AGB-17 online receipt attribution | P3 latent | No system user for online receipts | B | Open | — | — | — | needs a ruling | yes |
| FX-08 Provider signature verification | P1 before online pay | Online payments are on hold; `pay-verify` returns 503, so no signature code exists | B | Open | — | — | read only | must be built before online payments are switched on | — |
| FX-09 FIX-04 schema drift | P1 | Live lacks 0291, 0293, 0294, 0296, 0297, 0301, 0303 that staging has | A | Done (report) | `RC-21-MIGRATION-RECONCILIATION.md` | this branch | read-only `list_migrations` on both | applying needs Babin | approve staging apply |
| FX-10 FIX-07 Booqable | P1 | Bulk lines not summed; two hold keys | A (from PR #687) | Fixed in code, not live | `0335`, `0341`, `0343`, `0345` | `716df3a8`, `4e87cb7d` | lifecycle; bridge report `docs/bridge/BRIDGE_2026-12-22_*` | live bridge and Sheets untouched; O-97 open | O-97 |
| FX-11 FIX-09 staff and approvals | P2 | PR #688 threshold; #690 staff profiles | A | #688 merged into candidate; #690 deferred | `0334` | `25f2288a` | lifecycle L160 | #690 needs 0336 and review | defer #690? |
| FX-12 PR #689 calendar-feed revoke | P2 | `get_calendar_feed(text)` was executable by any signed-in user; the feed token is the credential | A | Fixed | `0329_backend_security_hardening.sql`, `scripts/e2e-lifecycle.mjs` | `f89117cd` | lifecycle L183 passes; with the revoke removed it fails ("expected false, got true") | — | — |
| FX-13 Password minimum | P1 gate | Config said 8 (R-1221.2); newer pick R-1222.11 says 12; the gate test still pinned 8 | A | Fixed | `supabase/config.toml`, `backend-security-patch-20261220.test.ts`, rulings files | `f89117cd` | the test passes at 12 and fails at 8 | — | confirm 12 (the 22 Dec question said wrongly that the 21 Dec answer was 12) |
| FX-14 Coverage `Cannot find module 'text'` | P1 gate | Not reproduced on Linux after a clean `npm ci` | A | Open on Windows | — | — | coverage step green here | needs Babin's Windows runner | — |
| FX-15 Missing revert files | P2 | 0323–0329, 0335 and 0340–0344 have no revert file | A | Open | — | — | — | recovery for these is restore from backup | — |
| FX-16 FIX-08 browser audit | P0 for acceptance | Cloudflare Access; no Playwright browser here; no staging role accounts | A | Blocked | `RC-21-BROWSER-ACCEPTANCE-MATRIX.md` | — | none run | access | approve staging accounts and Access |
| FX-17 Upgrade path and PG17 concurrency | P1 | Not runnable without a staging copy or a local Postgres 17 | A | Open | — | — | not run | staging copy or runner | — |
| FX-18 Unguarded definer helper | P2 | 0349's `booking_advance_anchor_invoice(uuid)` was SECURITY DEFINER and executable by any signed-in user, so it returned an invoice id past invoice RLS; `check:security` stopped the gates | A | Fixed | `0349_payment_integrity_and_identity.sql` (now SECURITY INVOKER) | see PR | `check:security` exit 0; check:pglite exit 0; lifecycle 160/160 incl. L178 (AGB-09) as Accounts and Manager | — | — |
