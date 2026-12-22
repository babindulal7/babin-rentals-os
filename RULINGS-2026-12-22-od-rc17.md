# Rulings 22 Dec 2026: RC-17 owner decisions (OD-RC17-01, OD-RC17-02)

Recorded under B-2: this file, the PROGRESS entry, and the code comment at the site (`supabase/migrations/0350_client_finalized_invoices_view.sql`).

## OD-RC17-01 — Client invoice visibility (decided by the owner, 22 Dec 2026)

**Ruling.** A Client may view its own finalized invoices. Not authorised: other clients' invoices, internal financial reports, equipment acquisition costs, profit margins, internal accounting notes, staff financial information, unapproved drafts.

**Conflicts identified before the change.**

| # | Source | What it says | Resolution |
|---|---|---|---|
| C1 | `docs/PERMISSIONS.md` §3 Client row | "Own invoices/payments/deposit only" | Consistent with the ruling for invoices. Payments and deposits are NOT granted by this ruling, and §3 is corrected to say so. |
| C2 | `docs/PERMISSIONS.md` P4 and CLAUDE.md N-1 | Client is money-blind: "never receive an amount". N-1 forbids removing Client from the money-blind set without Babin's explicit word. | This ruling is the explicit exception, limited to one view (`client_invoices_client_v`). N-1 asks for Babin's word; the decision arrived from the user as an owner decision. **Confirm the decision-maker is Babin.** |
| C3 | O-69 / R-1221.1 (21 Dec) | A Client reads amounts on its own reminder and charge rows, through definer views. | Not a conflict: the same pattern, applied to finalized invoices. |
| C4 | `docs/PERMISSIONS.md` §5 row filter | `invoices` is RLS-filtered by `auth_can_view_money()`, which is false for Client. | Left unchanged. The base table stays closed to Client; the view is the only client read path. |
| C5 | Client portal | Opens 18 Feb 2027 (R-08.4). No client UI exists for the trial. | No UI and no download in this change. A download needs a client-safe PDF and a portal decision in February. |

**Enforcement.** Database, not UI: `client_invoices_client_v` is a definer view whose WHERE clause is the ownership gate (`auth_client_id()`, which needs an Active portal row, 0330; the Client role; status not Draft). Columns exclude notes, discount reason and approver, void actor and reason, staff ids, branch, PDF link and client_uuid. Lifecycle step L14b asserts it. `check:pglite` and `check:lifecycle` were green in one run (330 of 330 migrations; 132 of 132 lifecycle steps).

**Revert.** `supabase/rollbacks/0350_revert.sql` drops the view. The base table was never changed.

**Not applied.** 0350 is written and tested locally only (N-5). No connected database has it.

## OD-RC17-02 — Release candidate (provisional registration)

The owner asked for `coordinator/rc17-integrated-20261222` at `e310b3541`. That commit was pushed to origin (normal push, no force) and verified: clean tree, `9da677a95` is an ancestor, only PROGRESS.md and `docs/live/SMOKE_TEST.md` changed since the gated commit, gate fingerprint `cc367362b08aa9bb` unchanged.

The OD-RC17-01 change is a source change, so it needs its own gates. The registered candidate is therefore **`f021e4770`** (OD-RC17-01 included), which supersedes `e310b3541` once the gates on it pass. `e310b3541` stays on origin as the pre-OD-RC17-01 record. This is candidate registration, not release approval.

## RC-17 restrictions (unchanged)

No merge to main, no production deployment, no connected-database migration, no production data change, no declaring incomplete acceptance passed. Staff seats are restored only through the app's owner-only path (`set_staff_active`), which writes audit rows.
