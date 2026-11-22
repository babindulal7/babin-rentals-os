# Live migration drift: project `sxguwvgoserhdolewibb`

**Status: read-only comparison. Nothing was applied to any database.**
Recorded 23 Nov 2026. Live side: Supabase connector `list_migrations` and `list_tables`
(public schema, names only). Repo side: `supabase/migrations/` on `main` (260 files).

## How this was checked

- Matching is by migration name with the number stripped. A migration applied under a different
  name, or a different number, shows here as missing. Two cases are listed below as probable renames.
- Tables were checked to confirm part of the gap. This is not a full schema comparison.
- The category and the one-line description come from file names and header comments. They are a
  triage aid. Each migration must be read in full before it is applied anywhere.

## Summary

- Repo migrations with no matching name on live: **107**
- Security-related: 20 · Money/billing: 29 · Feature/schema: 58
- Every repo migration numbered 0001–0156 has a matching name on live, apart from the two probable
  renames below. The gap starts at 0157. Live also has some migrations out of order and some under
  timestamp versions, so its applied list is not a clean copy of the repo.

## Tables confirmed absent on live

`delivery_zones`, `shift_handovers`, `payment_intents`, `booking_requests`, `opening_balances`,
`saved_views`, `push_subscriptions`, `problem_reports`, `team_notes`.
Live has `system_settings`; the repo's `0158_settings_table` (missing on live) creates `settings`.

## Probable renames (verify before counting as missing)

- Repo `0056_0_auth_role_falls_back_to_auth_uid` — live has `0056_auth_role_falls_back_to_auth_uid`.
- Repo `0060_staff_row_for_the_current_owner_identity` — live has `0058_staff_row_for_babindulal7`,
  a live-only name for what looks like the same change.

## Live-only (no repo file)

- `archive_bakery_pos_schema` — looks like a leftover from another product. Not investigated.
- `0047_seed_tail_b917_equipment_line` — not in the repo under this name.

## Missing migrations

| File | Category (triage) | Header comment (first line) |
|---|---|---|
| `0047_seed_reference_corpus.sql` | feature/schema | Seed corpus — GENERATED FILE. Do not edit by hand. |
| `0056_0_auth_role_falls_back_to_auth_uid.sql` | security | 0056_0 — RECOVERED 16 Aug 2026. Superseded one minute after it was applied. |
| `0060_staff_row_for_the_current_owner_identity.sql` | feature/schema | A staff row for the Owner's current auth identity. |
| `0157_audit_triggers_for_trigger_less_tables.sql` | feature/schema | 0157_audit_triggers_for_trigger_less_tables.sql — written 06 Oct 2026. NOT APPLIED to live (N-5). |
| `0158_settings_table.sql` | feature/schema | 0158_settings_table.sql — written 07 Oct 2026. NOT APPLIED to live (N-5). |
| `0159_saved_views.sql` | feature/schema | 0159_saved_views.sql — written 07 Oct 2026. NOT APPLIED to live (N-5). |
| `0160_pricing_structures.sql` | money/billing | 0160_pricing_structures.sql — written 07 Oct 2026. NOT APPLIED to live (N-5). |
| `0161_grant_booking_project_type.sql` | security | 0161_grant_booking_project_type.sql — written 07 Oct 2026. NOT APPLIED to live (N-5). |
| `0162_grant_non_money_columns.sql` | security | 0162_grant_non_money_columns.sql |
| `0163_close_six_anon_business_rpcs.sql` | security | 0163_close_six_anon_business_rpcs.sql |
| `0165_delivery_jobs_and_event_rpc.sql` | feature/schema | 0164_delivery_jobs_and_event_rpc.sql |
| `0166_booking_transport_dispatch.sql` | feature/schema | RULING 2026-10-16: one dispatch per booking_transport; Driver remains read-only. WRITTEN, NOT APPLIED (N-5). |
| `0167_rental_revert_archive.sql` | feature/schema | RULING 2026-10-16: Manager+ may revert only before handover; archive only |
| `0168_booking_line_totals_and_breakdown.sql` | feature/schema | 0168_booking_line_totals_and_breakdown.sql — written 16 Oct 2026. NOT APPLIED to live (N-5). |
| `0169_pin_intel_and_guard_search_paths.sql` | security | Pin application-owned invoker helpers and guard triggers found by the live |
| `0170_astra_phase0_authorization.sql` | security | ASTRA Phase 0. WRITTEN locally; never apply remotely without N-5 cutover. |
| `0171_operations_branch_grants.sql` | security | RULING 2026-10-23 (P0-B, second half): a grant is meaningless without a site. |
| `0172_reset_branch_write_boundary.sql` | security | RULING 2026-10-23: an unbooked Reset item follows its unit's CURRENT |
| `0173_section_saves_and_unit_lifecycle.sql` | feature/schema | Migration 0173: Unified Section Saves, Equipment Unit Lifecycle (Intake & Retirement), |
| `0174_change_client_membership.sql` | money/billing | 0174 — change_client_membership: put a client on a membership plan, or move them to another. |
| `0176_partial_return_reservation_release.sql` | money/billing | 0176 — RULING 2026-10-24: Release reservations on verified physical return. |
| `0177_verified_return_reservations.sql` | security | RULING 2026-10-24: only a verified, persisted usable Return releases stock. |
| `0178_quantity_only_reset.sql` | feature/schema | 0178_quantity_only_reset.sql |
| `0179_gate1_override_by_handover_staff.sql` | feature/schema | 0179_gate1_override_by_handover_staff.sql |
| `0180_technician_floor_verbs.sql` | feature/schema | Migration 0180: Technician can do every floor verb (T2-05, Ruling D3) |
| `0181_collateral_deposit_id_card.sql` | money/billing | 0181_collateral_deposit_id_card.sql |
| `0182_client_collectors_and_id_on_file.sql` | feature/schema | 0182_client_collectors_and_id_on_file.sql |
| `0183_reset_self_qc_when_alone.sql` | feature/schema | 0183_reset_self_qc_when_alone.sql |
| `0184_repair_job_closes_damage.sql` | feature/schema | Migration 0184: Repair job closes damage finding and restores unit availability (T2-06, Ruling D4) |
| `0185_team_notes.sql` | feature/schema | 0185_team_notes.sql |
| `0186_shift_handovers.sql` | feature/schema | Migration 0186: Shift handover on the database (T4-05, Ruling S6, Ruling W32, Law 6 Money Isolation) |
| `0187_delivery_dispatch_rpcs.sql` | feature/schema | 0187_delivery_dispatch_rpcs.sql |
| `0188_smart_reservation_holds.sql` | security | 0188_smart_reservation_holds.sql |
| `0188_staff_renting_gear.sql` | feature/schema | 0188_staff_renting_gear.sql |
| `0189_delivery_zones.sql` | feature/schema | 0189_delivery_zones.sql |
| `0190_one_time_rider_links.sql` | feature/schema | 0190_one_time_rider_links.sql |
| `0191_delivery_reschedule_job.sql` | feature/schema | 0191_delivery_reschedule_job.sql |
| `0192_notification_records.sql` | feature/schema | 0192_notification_records.sql — Notification records (T5-01) |
| `0193_invoice_write_hardening.sql` | security | Migration 0193: Harden the invoice write path (T3-14a) |
| `0194_reset_damage_opens_case.sql` | feature/schema | Migration 0194: Damage found during reset opens a case (T2-15) |
| `0195_load_membership_plans.sql` | money/billing | Migration 0195: Load Babin's Membership Plans (T8-01, D21, D32) |
| `0196_membership_plans_admin.sql` | money/billing | Migration 0196: Membership Plans Admin (T8-02, Law 3, Law 6, D21, D32) |
| `0197_membership_plan_change_credit.sql` | money/billing | 0188_membership_plan_change_credit.sql |
| `0198_renew_client_membership.sql` | money/billing | 0189_renew_client_membership.sql |
| `0199_tds_on_crew_payouts.sql` | money/billing | 0199_tds_on_crew_payouts.sql |
| `0200_draft_at_confirm_and_resync.sql` | feature/schema | Migration 0200: Draft invoice at Confirm + re-sync function (T3-14b) |
| `0201_fix_collateral_masking_chars.sql` | security | Migration 0201: Fix collateral_documents_v masking characters |
| `0202_staff_discount_is_money_setting.sql` | money/billing | Migration 0202: staffDiscountPercent is a money setting (Law 6) |
| `0203_restore_driver_client_view_scopes.sql` | security | SEC-05 / T8-09 W68 — Restore the Driver client-directory exclusion lost in |
| `0204_rider_link_v2_contract_fix.sql` | feature/schema | 0204_rider_link_v2_contract_fix.sql |
| `0205_extend_booking_without_draft.sql` | feature/schema | Migration 0205: extend_booking must not require a Draft invoice (T3-14b fix) |
| `0206_delivery_route_map_pins.sql` | security | 0206_delivery_route_map_pins.sql |
| `0207_crew_overtime_half_full_day.sql` | money/billing | 0207_crew_overtime_half_full_day.sql |
| `0208_staff_pin_four_digits.sql` | security | Migration 0208: staff PIN is FOUR digits — Babin's ruling, 28 October 2026. |
| `0209_calendar_feed_tokens.sql` | money/billing | 0209_calendar_feed_tokens.sql |
| `0210_problem_reports.sql` | feature/schema | 0210_problem_reports.sql — Report a Problem (T4-11) |
| `0211_delivery_proof.sql` | feature/schema | 0211_delivery_proof.sql |
| `0212_cancellation_fee_tiers.sql` | money/billing | 0212_cancellation_fee_tiers.sql — written 31 Oct 2026. NOT APPLIED to live (N-5). |
| `0213_non_vat_bills.sql` | money/billing | 0213_non_vat_bills.sql — written 31 Oct 2026. NOT APPLIED to live (N-5). |
| `0214_opening_balances.sql` | money/billing | 0214_opening_balances.sql — written 31 Oct 2026. NOT APPLIED to live (N-5). |
| `0215_email_sending_and_log.sql` | feature/schema | 0215_email_sending_and_log.sql — Email sending service & audit log (T5-03) |
| `0216_morning_digest_schedule_and_query.sql` | feature/schema | Migration 0216: Morning digest schedule and query (T5-04, Ruling O-4) |
| `0217_notification_preferences.sql` | feature/schema | Migration 0217: Notification preferences (T5-05) |
| `0218_client_message_events.sql` | feature/schema | 0218_client_message_events.sql — Automatic client emails & message events (T5-07) |
| `0219_payment_reminders.sql` | money/billing | 0219_payment_reminders.sql — Automatic payment reminders & client pause (T5-08) |
| `0220_push_subscriptions.sql` | feature/schema | 0220_push_subscriptions.sql — Phone Pop-ups & Web Push Subscriptions (T5-09) |
| `0221_guard_unit_identity_edits.sql` | security | T2-17: preserve Technician floor updates without granting Technician unit-identity edits. |
| `0222_repair_confirm_booking_atomic_and_reservation_dedup.sql` | money/billing | 0222_repair_confirm_booking_atomic_and_reservation_dedup.sql |
| `0223_product_aliases.sql` | feature/schema | 0223_product_aliases.sql |
| `0224_offer_campaigns_and_recipients.sql` | feature/schema | 0224_offer_campaigns_and_recipients.sql |
| `0226_bulk_update_products.sql` | feature/schema | Migration 0223: Bulk update products (T4-12) |
| `0227_message_templates.sql` | feature/schema | 0225_message_templates.sql |
| `0228_membership_change_keep_join_date.sql` | money/billing | 0228_membership_change_keep_join_date.sql |
| `0229_booking_tags.sql` | feature/schema | 0229_booking_tags.sql |
| `0230_project_name_and_shoot_location.sql` | feature/schema | 0230_project_name_and_shoot_location.sql |
| `0231_pro_forma_document_type.sql` | feature/schema | 0231_pro_forma_document_type.sql |
| `0232_secure_temporary_hold_rpcs.sql` | security | Forward-only repair of temporary-hold RPC authorization. |
| `0233_extend_booking_and_resync_auth.sql` | security | Forward-only migration 0233: harden extend_booking authentication and revoke direct resync_draft_invoice |
| `0234_return_damage_photo_per_unit.sql` | feature/schema | The floor action advances the booking before sealing the session. |
| `0235_delivery_route_branch_hardening.sql` | security | 0209_delivery_route_branch_hardening.sql |
| `0236_opening_balances_append_only.sql` | money/billing | T3-07 requires append-only opening balances: a correction is a new row. |
| `0237_planned_equipment_downtime.sql` | feature/schema | Migration 0237: Planned Equipment Downtime with a Reason (T2-21, B10, Law 3, Law 8) |
| `0238_rental_day_start_setting.sql` | feature/schema | 0237_rental_day_start_setting.sql |
| `0239_consumables_pricing_restock_and_low_stock.sql` | money/billing | Migration 0239: Consumables pricing, restock movements, add consumable line, and low stock alerts (T3-30) |
| `0240_time_between_rentals.sql` | feature/schema | Migration 0240: Time between rentals (Account-wide or Per product) (T2-22) |
| `0241_extension_clash_manager_decision_and_at_risk.sql` | feature/schema | Forward-only migration 0241: Extension clash Manager decisions, booking at-risk tracking, and Pack gate (T3-29, B39, B41, B42) |
| `0242_return_damage_signature_and_refusal.sql` | feature/schema | T2-19: Signature at Return when damage or missing gear is found (B19, R-39) |
| `0243_change_confirmed_booking.sql` | feature/schema | 0243_change_confirmed_booking.sql |
| `0244_counter_sale.sql` | feature/schema | Migration 0244: Atomic Counter Sale & Cancellation RPCs (T3-31, B46, B51) |
| `0245_delivery_zone_vehicle_fee_grid.sql` | money/billing | 0245 — Delivery fee grid: zone × vehicle class (R-9.18), quoted zones (R-9.20). |
| `0246_dispatch_zone_fee_from_grid.sql` | money/billing | 0246 — Dispatch reads the delivery fee grid by booking zone and job vehicle |
| `0247_retire_per_zone_fee_on_create.sql` | money/billing | 0247 — Retire the per-zone fee at creation (O-28, answered 18 Nov 2026). |
| `0248_delivery_zone_distance_band.sql` | feature/schema | 0248 — Delivery zone road-distance band (O-28b). |
| `0249_late_night_delivery_is_money_setting.sql` | feature/schema | Migration 0249: lateNightDeliveryRupees is a money setting (Law 6) |
| `0250_outsourced_vehicle_quote.sql` | money/billing | 0250 — Outsourced vehicle: manual quote with an approval note (S2 row 8). |
| `0251_waiting_charge_line.sql` | money/billing | 0251 — Waiting charge added after the trip (S2 row 6). |
| `0252_allow_overbooking_on_chosen_products.sql` | feature/schema | 0245_allow_overbooking_on_chosen_products.sql |
| `0253_temporary_stock_from_partners.sql` | feature/schema | Migration 0253: Temporary Stock from Partners (T2-24, B13, B36, B47, Law 6) |
| `0254_draft_invoice_resync_integrity_and_settlement_numbering.sql` | money/billing | Migration 0255: Draft invoice resync integrity + settlement numbering (T3-14) |
| `0255_booking_site_and_public_catalogue.sql` | feature/schema | Migration 0255: Booking site and public catalogue (T7-02, S9, D34, W64, B3, B7, B45) |
| `0256_booking_requests_and_staff_queue.sql` | feature/schema | 0252_booking_requests_and_staff_queue.sql |
| `0257_client_accounts_and_portal_binding.sql` | feature/schema | Migration 0253: Client accounts and portal binding (T7-03) |
| `0258_payment_intents_and_fonepay.sql` | money/billing | 0254_payment_intents_and_fonepay.sql |
| `0259_payment_link_from_any_booking.sql` | money/billing | 0255_payment_link_from_any_booking.sql |
| `0260_online_payment_refunds_and_reconciliation.sql` | money/billing | Migration 0260: Online payment refunds and reconciliation (T7-07, D30, D31, B39, O-2, Law 4, Law 6) |
| `0261_external_holds_and_double_booking_prevention.sql` | security | 0261_external_holds_and_double_booking_prevention.sql |
| `0262_online_booking_away_mode.sql` | feature/schema | Migration 0262: Away switch for online booking (T7-14 / B6) |

## Before anything is applied

1. Babin decides whether live is brought up to the repo. Applying to live is blocked without approval
   and the backup step (N-5, `PHASE-0-PLAN` backup-first rule).
2. Confirm or reject the two probable renames above.
3. Read each security-category migration in full.
4. Do not apply to live from this document. It is a list, not an approval.

## Grants check on live (read-only, 23 Nov 2026)

- **The six functions named in `0163_close_six_anon_business_rpcs` are not executable by `anon` on
  live.** Their ACLs list only `postgres`, `authenticated` and `service_role`. `authenticated` still
  has EXECUTE. The exposure 0163 describes is already closed on live, although 0163 itself is not
  recorded there. Its verification block, run against live, would pass.
- **Other `anon` EXECUTE grants on live, in `public`: 68 functions.**
  - 31 are `SECURITY DEFINER`, including the auth helpers (`auth_user_id`, `auth_user_role`,
    `auth_client_id`, `auth_user_branch_id`, `auth_can_approve_*`) and many trigger functions.
  - 37 are `SECURITY INVOKER`, including `invoice_outstanding`, `invoice_vat_amount`,
    `invoice_discount_amount`, `invoice_credit`, `next_booking_stage`, `validate_payment`.
  - 0163's header says these need separate classification and behavioural tests before any revoke.
    They are not classified yet. Do not revoke from this list.
  - Trigger functions cannot be called directly through the API. Their `anon` grant is probably
    harmless, but that has not been checked against each function's return type.

## Classification of the 68 `anon`-executable functions (read-only, 23 Nov 2026)

Method: function kind from `pg_proc` (return type, SECURITY DEFINER flag). Dependents from
`pg_policies`, `pg_views`, other function bodies, `pg_trigger`, column defaults and check
constraints. App callers from a text search of `src/` and `supabase/` for each name. The text search
is approximate and can miss dynamic calls. Nothing was changed on live.

| Group | Count | Who relies on it | Recommendation |
|---|---|---|---|
| Trigger functions (return type `trigger`): 24 SECURITY DEFINER, 24 SECURITY INVOKER | 48 | Nothing can call these directly, because Postgres refuses direct calls to trigger functions. The `anon` grant has no effect. | Leave. Revoking is cosmetic cleanup. |
| RLS helpers used by policies (12): `auth_user_id`, `auth_user_role`, `auth_client_id`, `auth_user_branch_id`, `auth_is_staff`, `auth_is_manager_or_above`, `auth_is_finance_or_admin`, `auth_can_view_money`, `auth_can_approve_damage`, `auth_can_approve_late_fee_waiver`, `auth_can_approve_purchase`, `intel_field_allowed` | 12 | Policies and views call them. Some views reference them 26 times. | Do not revoke `anon` without behavioural tests. A revoke changes what policies return for the anon role. |
| Invoice and stage helpers, called only from other function bodies (5): `invoice_credit`, `invoice_discount_amount`, `invoice_outstanding`, `invoice_vat_amount`, `next_booking_stage` | 5 | No app RPC call, no policy, view, column default or check constraint uses them. | Candidate to revoke from `anon`, after a behavioural check. |
| No references found (3): `auth_is_owner`, `retired_stage_to_canonical`, `set_request_context` | 3 | Nothing found. `set_request_context` appears in the generated types only. | Candidate to revoke from `anon`. Confirm nothing calls it through the connection layer first. |

Next steps, none done yet:
1. Babin approves any revoke on live. The change would be a new migration, applied under N-5.
2. Check which views are granted to `anon`, since views can run policy helpers on its behalf.
3. Run the behavioural tests (`check:pglite`, `check:lifecycle`) with the candidate revokes applied locally first.
