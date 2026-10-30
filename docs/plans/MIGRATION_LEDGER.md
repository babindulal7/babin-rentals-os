# Migration ledger — claim a number before writing SQL

Three lanes write migrations in parallel. To stop two branches using the same number:

1. In your branch's **first commit**, add a row below with the next free number, your task id,
   a slug and your branch, status `claimed`.
2. Name the file `supabase/migrations/<number>_<slug>.sql`.
3. Update the status as it moves: `claimed → written → verified (check:pglite + check:lifecycle
   green in one run) → staging → live (batch N)`.
4. If a merge conflict on this file shows a collision, **the later merge renumbers** its file and
   its row (as 0175 → 0177 did on 25 Oct) and fixes every comment that cites the number.
5. Never reuse a number that exists in the repo **or** in the live ledger
   (`docs/live/schema_migrations_*.txt`). `0175` is unused on purpose — do not take it.

**Next free number: 0200**

| Number | Task | Slug | Branch | Status |
|---|---|---|---|---|
| 0178 | T2-reset | quantity-only-reset | lane-a/T2-quantity-reset | verified |
| 0179 | T2-04 | gate1-override-by-handover-staff | lane-a/T2-04-gate1-override | verified |
| 0180 | T2-05 | technician-floor-verbs | lane-a/T2-05-technician-floor | verified |
| 0181 | T2-03 | collateral-deposit-id-card | lane-a/T2-03-collateral-deposit | verified |
| 0182 | T2-12 | client-collectors-and-id-on-file | lane-a/T2-12-client-collectors-and-id-on-file | verified |
| 0183 | T2-13 | reset-self-qc-when-alone | lane-a/T2-13-self-qc-when-alone | verified |
| 0184 | T2-06 | repair-job-closes-damage | lane-a/T2-06-repair-job-closes-the-damage | verified |
| 0185 | T2-15 | reset-damage-opens-case | lane-a/T2-15-damage-found-during-reset | claimed |
| 0186 | T8-01 | load-babin-s-plans | lane-a/T8-01-load-babin-s-plans | verified |
| 0187 | T8-02 | plans-admin-screen | lane-a/T8-02-plans-admin-screen | claimed |
| 0188 | T8-09 | staff-renting-gear | lane-a/T8-09-staff-renting-gear | verified |
| 0189 | T4-04 | team-notes | lane-b/T4-04-team-notes-on-the-database | verified |
| 0190 | T4-05 | shift-handovers | lane-b/T4-05-shift-handover-on-the-database | verified |
| 0191 | T4-07 | delivery-zones | lane-b/T4-07-delivery-zones-and-fees | verified |
| 0192 | T5-01 | notification-records | lane-b/T5-01-notification-records | verified |
| 0193 | T5-03 | email-sending-service-and-log | lane-b/T5-03-email-sending-service | verified |
| 0194 | T5-04 | morning-digest-schedule-and-query | lane-b/T5-04-morning-digest | verified |
| 0195 | T5-05 | notification-preferences | lane-b/T5-05-notification-preferences | verified |
| 0196 | T5-07 | automatic-client-emails | lane-b/T5-07-automatic-client-emails | verified |
| 0197 | T5-08 | payment-reminders | lane-b/T5-08-payment-reminders | verified |
| 0198 | T5-09 | push-subscriptions | lane-b/T5-09-phone-pop-ups | verified |
| 0199 | T4-08 | one-time-rider-links | lane-b/T4-08-one-time-rider-link | claimed |

## Expected migrations (not yet claimed)

Listed so lanes can see what is coming. A card marked "if needed" may turn out not to need one.

| Task | What the migration does |
|---|---|
| T2-06 | Maintenance job ↔ damage finding link; clearance on completion |
| T3-03 | Cancellation tiers table (if not a settings key) |
| T3-04 | Invoice VAT treatment + backfill |
| T3-07 | Opening balances (append-only) |
| T4-02 | Delivery reschedule RPC (if needed) |
| T4-03 | Delivery proof evidence link (if needed) |
| T4-04 | `team_notes` |
| T4-05 | `shift_handovers` + acknowledgements |
| T5-01 / T5-05 | `notifications`, event triggers, `notification_preferences` |
| T5-03 | `email_log` |
| T5-04 | Morning digest query function + cron schedule |
| T7-02 | `public_catalogue_v`, `public_availability()`, `catalogue` bucket |
| T7-03 | Portal binding + RLS ending the `portal_*` deny-all |
| T7-04 | `booking_requests` + lines |
| T7-05 | `payment_intents` + allocation function |
| T7-07 | Online refunds (if a separate table is needed) |
| T8-02 | `save_membership_plan` RPC (if needed) |
| T8-03 / T8-04 | Membership change with credit; renewal |
| T8-06 | Crew overtime fraction (if needed) |
| T8-08 | Stored TDS on payouts |
| T9-02 | `external_holds` in the availability check |
| T2-12 | `client_id_documents` (or the client document store) + `client_collectors`, masked ID columns |
| T2-13 | `qc_self_checked` flag; CHECK becomes `qc_by <> cleaned_by or qc_self_checked` |
| T3-12 | `product_aliases` (if needed) |
| T3-13 | product "similar to" link (if needed) |
| T3-14 | Draft invoice on Confirm, re-sync while Draft, issue on full payment |
| T3-18 | `change_booking(jsonb)` RPC, linked-booking column, `rental.change` |
| T3-21 | search indexes (if a query is slow) |
| T4-07 | delivery zones table (if not a settings key) |
| T4-08 | `delivery_job_links` (hashed tokens, expiry, revoke) + link RPCs |
| T5-07 / T5-08 | `client_message_events`, cron jobs, `reminders_paused` on clients |
| T5-09 | `push_subscriptions` |
| T7-02 | `show_online`, `online_bundle_only` on products (with the catalogue view) |
| T8-09 | staff-client link (if needed) |
