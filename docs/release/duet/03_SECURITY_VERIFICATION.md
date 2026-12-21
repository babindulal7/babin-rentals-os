# DUET-04 — Security verification

Agent A, 21 Dec 2026, candidate `claude/duet-a-release-20261221`. Evidence is what Agent A ran or read here. Agent B's own probes are in `/mnt/project-files/duet-review/findings.md`; they are listed as B's, not as proof for this file.

Runs: `npm run gates` on the candidate (18/18; `check:security` = phase 3 13/13, cancellation boundary 34/34, null-role gate: 360 functions checked, 0 NULL-unsafe guards, 0 of 187 authenticated-executable definer RPCs without a caller check; `check:lifecycle` 132/132; `check:pglite` anon and definer gates 0 violations). Read-only catalogue SELECTs on staging and live for storage policies (no rows read).

| Item | Result | Evidence |
|---|---|---|
| Financial reads (Law 6) | Pass in PGlite | lifecycle L145, L148, L149 (Warehouse/Technician/Driver/Client see no amounts; masked ID, no PAN for floor); column grants checked by `check:pglite` |
| Financial writes | Pass in PGlite | L145 (money-blind cannot set a money column on 11 tables; store credit Owner/Admin/Manager), L149 (invoice number, status, paid amount only through issue/pay/void; credit notes only by void), phase 3 0298 checks |
| Purchase-request cost | Pass | L147 (floor drafts without a cost; money role sets it) — 0321 |
| Client ID documents: access | Pass | L39, L146 (read by Owner/Admin/Manager/Coordinator/Accounts only; Driver refused) |
| Client ID verification authority | Pass | L146 (portal and floor cannot write; verifier must be the signed-in staff member) |
| Cross-client isolation | Pass in PGlite | L-step "client accounts, KYC upload, and D-5 tenant isolation (T7-03)"; L148 |
| Branch isolation | **D-7 answered 21 Dec: no change for the trial, Pokhara stays off; branch-scoped reads before Pokhara trades (R-1221.8)** | Floor operations and revert/archive are branch-scoped (cancellation boundary 34/34, phase 3 0300 cross-branch denial). Reads of bookings and money across branches are not scoped, and no ruling asks for it. |
| Storage | Pass by policy read (staging and live identical) | `documents` and `evidence`: restrictive policies forbid anon, update and delete; reads and inserts go through `auth_storage_object_allowed`. `catalogue` public read, writes Owner/Admin/Manager only. `request-ids` client inserts into its own folder; read by owner of the folder or Owner/Admin/Manager; no update or delete. `problem-reports` staff insert own folder; Owner/Admin may delete (P3: a delete path on staff evidence). Not exercised with real uploads. |
| Unauthorised RPC execution | Pass | `check:pglite` "no unauthorized RPC is executable by anon"; null-role gate (360 functions, 0 unguarded); 0329's `cancel_booking_with_fee` not executable by anon (L155) |
| Deactivated staff | Not run by Agent A | Policies key on `users.is_active` (e.g. catalogue writes). B reports deactivated Warehouse and Accounts read 0 rows and write nothing. |
| Audit log integrity | Pass | Law 4/5 immutability backstops (0046, 0091) exercised in lifecycle; no audit UPDATE/DELETE path added by 0321-0329 |
| Direct API access | Pass for covered tables | 0328 revokes TRUNCATE everywhere and direct DML on `payment_intents`, `calendar_feed_tokens`; 0327 makes `qr_tokens` read-only; L149 refuses forged invoices and credit notes |
| Rental Intelligence pilot | Pass | L151 (switch Owner/Admin only, R-1219.5); gate on booking detail (main) |
| Public QR exposure | Pass | phase 3 "0302 + 0327" (public facts only; hidden product stays internal), L154 |
| Anonymous access | Pass | `check:pglite` anon gates (no view readable, catalogue privacy 7 cases); T7-02 lifecycle step |
| Session expiry and permission changes | **Not tested here** | Needs a hosted session (JWT expiry, role change mid-session). AAL2 for money roles (T1-17) and sign-in history (T1-18) are covered in lifecycle; a live session test needs staging and Babin's yes. |
| Floor booking of tiered products (new) | Pass | L156 (Warehouse refused; plain product still books; Coordinator books it) |

## Not proven

- Real PostgreSQL 17 concurrency (two connections) for quantity items: PGlite is one connection. DUET-07.
- Edge Functions (CORS allow-list, client-unsubscribe, verify_jwt): syntax only; no Deno runtime or deployed function here.
- Browser acceptance per role.
