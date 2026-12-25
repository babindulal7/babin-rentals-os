import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('T1-02 exact-head 21 Nov 2026 staging inventory (no database writes)', () => {
  const inventoryPath = join(process.cwd(), 'docs/verification/STAGING_SQL_INVENTORY_2026-11-21.json')
  const inventory = JSON.parse(readFileSync(inventoryPath, 'utf8')) as {
    migration_files: number
    source_main_commit: string
    current_live_ledger_rechecked: boolean
    target_staging_project_ref: string
    protected_production_project_ref: string
    must_not_run_automatically: string[]
    duplicate_numeric_prefix_exception: string[]
    source_drift_since_prior_snapshot: { added_files: string[]; changed_files: unknown[]; removed_files: string[] }
    files: Array<{ filename: string; git_blob_sha: string; bytes: number; live_exact_name_found: boolean; review_state: string }>
  }

  it('keeps the 21 Nov 2026 exact-head snapshot covering all 260 migrations', () => {
    expect(inventory.migration_files).toBe(260)
    expect(inventory.source_main_commit).toBe('3a8d90b9fa197d1a69326483a89140e404385b85')
    expect(inventory.target_staging_project_ref).toBe('klhmsrunqrdxjudyhnkm')
    expect(inventory.protected_production_project_ref).toBe('sxguwvgoserhdolewibb')
    expect(inventory.files).toHaveLength(260)
    expect(inventory.must_not_run_automatically).toEqual([
      '0012_seed_data.sql',
      '0047_seed_reference_corpus.sql',
      '0082_seed_operational_stage_corpus.sql',
    ])
    expect(inventory.duplicate_numeric_prefix_exception).toEqual([
      '0188_smart_reservation_holds.sql',
      '0188_staff_renting_gear.sql',
    ])
    expect(inventory.source_drift_since_prior_snapshot.added_files).toHaveLength(20)
    expect(inventory.source_drift_since_prior_snapshot.changed_files).toHaveLength(1)
    expect(inventory.source_drift_since_prior_snapshot.removed_files).toEqual([])
  })

  it('reports every migration added after this snapshot as blocked drift', () => {
    const child = spawnSync(process.execPath, ['scripts/staging-schema-preflight.mjs', '--inventory', 'STAGING_SQL_INVENTORY_2026-11-21.json'], {
      cwd: process.cwd(),
      encoding: 'utf8',
      timeout: 60000,
    })
    expect(child.error).toBeUndefined()
    const result = JSON.parse(child.stdout) as {
      mode: string
      localFileCount: number
      pinnedFileCount: number
      sourceBaseline: string
      sourceIdentityVerified: boolean
      approvalToApplyStaging: boolean
      databaseConnected: boolean
      sqlExecuted: boolean
      errors: string[]
      status: string
      attention: string[]
    }
    expect(result.mode).toBe('READ_ONLY_PINNED_SOURCE_INTEGRITY')
    expect(result.sourceBaseline).toBe('3a8d90b9fa197d1a69326483a89140e404385b85')
    // RC-19 adds migrations 0330-0334 (0334 from PR #688), the Booqable bridge audit adds 0335 and the 22 Dec owner rulings add 0340-0345, and the 22 Dec security fixes add 0346-0349, and the PR #692 port adds 0350-0354, after this snapshot; the checker must report them as drift (fail closed).
    // 0356 (booking line amounts follow edits) is added too; 0355 (R-1222.20 permission switches) and 0357 (confirmed lines need Edit booking) too.
    expect(result.localFileCount).toBe(385)
    expect(result.pinnedFileCount).toBe(260)
    expect(result.approvalToApplyStaging).toBe(false)
    expect(result.databaseConnected).toBe(false)
    expect(result.sqlExecuted).toBe(false)
    expect(result.errors).toEqual([
      'migration file count differs from pinned inventory: local=385, pinned=260',
      '0263_product_families.sql: absent from pinned inventory',
      '0264_public_product_family_options.sql: absent from pinned inventory',
      '0265_submit_request_rates_in_paisa.sql: absent from pinned inventory',
      '0266_manager_approvals_to_owner.sql: absent from pinned inventory',
      '0267_database_enforced_aal2_money_roles.sql: absent from pinned inventory',
      '0268_sign_in_events_and_new_device.sql: absent from pinned inventory',
      '0269_mfa_provider_proof_and_session_safety.sql: absent from pinned inventory',
      '0270_email_rpc_least_privilege_and_disable_mock_payment_sends.sql: absent from pinned inventory',
      '0271_payment_allocation_service_only.sql: absent from pinned inventory',
      '0272_partner_stock_read_contract.sql: absent from pinned inventory',
      '0273_reconcile_sign_in_events_immutability.sql: absent from pinned inventory',
      '0274_close_external_hold_sync_bypass_and_drift_grants.sql: absent from pinned inventory',
      '0275_null_safe_staff_role_guards.sql: absent from pinned inventory',
      '0276_rls_initplan_wrap_auth_calls.sql: absent from pinned inventory',
      '0277_capture_production_only_functions.sql: absent from pinned inventory',
      '0278_revoke_anon_execute_on_trigger_functions.sql: absent from pinned inventory',
      '0279_drop_validate_mfa_provider_proof.sql: absent from pinned inventory',
      '0280_notification_security_consolidated.sql: absent from pinned inventory',
      '0281_transactional_email_requester_scope.sql: absent from pinned inventory',
      '0282_transactional_email_audit_scope.sql: absent from pinned inventory',
      '0283_email_active_recipient.sql: absent from pinned inventory',
      '0284_payment_reminder_whatsapp_queue_isolation.sql: absent from pinned inventory',
      '0285_morning_digest_service_only.sql: absent from pinned inventory',
      '0286_numbering_registry_least_privilege.sql: absent from pinned inventory',
      '0287_settings_business_details_read_scope.sql: absent from pinned inventory',
      '0288_booking_rental_day_start_immutable.sql: absent from pinned inventory',
      '0289_client_block_and_deactivation_reasons.sql: absent from pinned inventory',
      '0290_branch_contact_details_read_scope.sql: absent from pinned inventory',
      '0291_live_only_external_hold_conflict_checks.sql: absent from pinned inventory',
      '0292_definer_views_read_only_and_row_scoped.sql: absent from pinned inventory',
      '0293_settings_server_contract.sql: absent from pinned inventory',
      '0294_read_booking_for_change_money_and_vat.sql: absent from pinned inventory',
      '0295_definer_views_staff_scope.sql: absent from pinned inventory',
      '0296_booking_rules.sql: absent from pinned inventory',
      '0297_settings_revisions_and_reasons.sql: absent from pinned inventory',
      '0298_payment_security_rpc_hardening.sql: absent from pinned inventory',
      '0300_identity_doc_privacy_hardening.sql: absent from pinned inventory',
      '0301_partial_pickup_quantity_guards.sql: absent from pinned inventory',
      '0302_dual_purpose_qr_tokens.sql: absent from pinned inventory',
      '0303_damage_finding_decline.sql: absent from pinned inventory',
      '0305_client_message_processor_service_only.sql: absent from pinned inventory',
      '0306_booking_request_catalogue_items_only.sql: absent from pinned inventory',
      '0307_booking_request_portal_binding_only.sql: absent from pinned inventory',
      '0308_staff_helper_functions_staff_only.sql: absent from pinned inventory',
      '0309_capacity_counts_holds_spanning_window_start.sql: absent from pinned inventory',
      '0310_capacity_trigger_restores_partner_stock.sql: absent from pinned inventory',
      '0311_external_hold_sync_idempotent.sql: absent from pinned inventory',
      '0312_external_hold_conflict_ignores_released_reservations.sql: absent from pinned inventory',
      '0313_booking_vat_rate_readable.sql: absent from pinned inventory',
      '0314_bind_online_account_requires_confirmed_email.sql: absent from pinned inventory',
      '0315_create_booking_included_parts_unpriced.sql: absent from pinned inventory',
      '0316_membership_discount_follows_current_gear.sql: absent from pinned inventory',
      '0317_confirm_booking_releases_surplus_units.sql: absent from pinned inventory',
      '0318_confirm_booking_capacity_uses_effective_window.sql: absent from pinned inventory',
      '0319_client_message_events_hardening.sql: absent from pinned inventory',
      '0321_law6_money_write_guard_and_id_verification.sql: absent from pinned inventory',
      '0322_law6_clients_credit_guard.sql: absent from pinned inventory',
      '0323_os02_invoice_numbering_server_owned.sql: absent from pinned inventory',
      '0324_os02_credit_note_numbers_and_client_identity_columns.sql: absent from pinned inventory',
      '0325_collateral_documents_row_scope.sql: absent from pinned inventory',
      '0326_os03_coordinator_delivery_booking.sql: absent from pinned inventory',
      '0327_sweep_2026_12_18_fixes.sql: absent from pinned inventory',
      '0328_law6_floor_cost_and_id_write_guards.sql: absent from pinned inventory',
      '0329_backend_security_hardening.sql: absent from pinned inventory',
      '0330_client_identity_suspended_and_role_gate.sql: absent from pinned inventory',
      '0331_rc19_client_write_and_identity_privacy.sql: absent from pinned inventory',
      '0332_rc19_evidence_isolation.sql: absent from pinned inventory',
      '0333_rc19_financial_authority.sql: absent from pinned inventory',
      '0334_purchase_request_owner_threshold.sql: absent from pinned inventory',
      '0335_external_hold_sync_sums_bulk_lines.sql: absent from pinned inventory',
      '0340_extend_clash_decision_per_booking.sql: absent from pinned inventory',
      '0341_external_hold_planning_key.sql: absent from pinned inventory',
      '0342_settings_crew_tds_staff_rate.sql: absent from pinned inventory',
      '0343_public_availability_counts_booqable_holds.sql: absent from pinned inventory',
      '0344_booking_request_tiered_advance.sql: absent from pinned inventory',
      '0345_quantity_stock_damage_findings.sql: absent from pinned inventory',
      '0346_deposit_balance_and_expense_authority.sql: absent from pinned inventory',
      '0347_evidence_lock_on_close_and_anchor_scope.sql: absent from pinned inventory',
      '0348_purchase_request_decision_integrity.sql: absent from pinned inventory',
      '0349_payment_integrity_and_identity.sql: absent from pinned inventory',
      '0350_purchase_request_no_self_approval.sql: absent from pinned inventory',
      '0351_signature_needs_its_image.sql: absent from pinned inventory',
      '0352_crew_payout_column_lockdown.sql: absent from pinned inventory',
      '0353_rc19_warehouse_id_and_owner_refund.sql: absent from pinned inventory',
      '0354_coordinator_sees_crew_day_rate.sql: absent from pinned inventory',
      '0355_permission_switches.sql: absent from pinned inventory',
      '0356_booking_line_total_follows_edits.sql: absent from pinned inventory',
      '0357_confirmed_booking_lines_need_the_edit_screen.sql: absent from pinned inventory',
      '0358_server_drift_reconciliation.sql: absent from pinned inventory',
      '0359_undoing_an_approval_is_a_decision.sql: absent from pinned inventory',
      '0360_records_change_through_their_own_action.sql: absent from pinned inventory',
      '0361_money_locks_and_safe_retries.sql: absent from pinned inventory',
      '0362_record_security_deposit.sql: absent from pinned inventory',
      '0363_additional_bill_after_issue.sql: absent from pinned inventory',
      '0364_deposit_refund_waits_for_dues.sql: absent from pinned inventory',
      '0365_daily_closing_counts_deposits.sql: absent from pinned inventory',
      '0366_clear_failed_equipment_check.sql: absent from pinned inventory',
      '0367_bills_are_written_by_the_system.sql: absent from pinned inventory',
      '0368_os035_owner_only_deposit_release_and_refunds.sql: absent from pinned inventory',
      '0369_manager_approvals_standard_default.sql: absent from pinned inventory',
      '0370_calendar_feed_and_anon_payment_intent_revokes.sql: absent from pinned inventory',
      '0371_staff_profiles.sql: absent from pinned inventory',
      '0372_client_finalized_invoices_view.sql: absent from pinned inventory',
      '0373_client_identity_inactive_accounts.sql: absent from pinned inventory',
      '0374_o114_option_a_refund_rpc_and_balance_helper.sql: absent from pinned inventory',
      '0375_o108_o112_daily_closing_server_cash_and_invoice_date_lock.sql: absent from pinned inventory',
      '0376_o109_booqable_stale_feed_and_reconciliation_guards.sql: absent from pinned inventory',
      '0379_o72_collector_id_write_scope.sql: absent from pinned inventory',
      '0380_sole_owner_purchase_self_approval.sql: absent from pinned inventory',
      '0381_settings_and_audit_hardening.sql: absent from pinned inventory',
      '0382_delegated_financial_approvals.sql: absent from pinned inventory',
      '0383_auth_login_lockout.sql: absent from pinned inventory',
      '0384_phase_d1_security_closure.sql: absent from pinned inventory',
      '0385_cancellation_fee_billing_o87.sql: absent from pinned inventory',
      '0386_universal_pricing_engine_o88.sql: absent from pinned inventory',
      '0387_o88_booking_pricing_integration.sql: absent from pinned inventory',
      '0388_audit_phase_f_consolidation.sql: absent from pinned inventory',
      '0389_expenses_payment_method.sql: absent from pinned inventory',
      '0390_collector_id_default_masking.sql: absent from pinned inventory',
      '0391_manager_accounts_branch_scope.sql: absent from pinned inventory',
      '20261124223021_backend_stabilization_search_paths_and_subrental_constraint.sql: absent from pinned inventory',
      '20261124223053_backend_stabilization_targeted_foreign_key_indexes.sql: absent from pinned inventory',
      '20261124223115_backend_stabilization_client_policy_initplans.sql: absent from pinned inventory',
      '20261125150654_cancellation_branch_boundary.sql: absent from pinned inventory',
      '20261223150000_recorded_cancellation_and_audit_actor.sql: absent from pinned inventory',
    ])
    expect(result.sourceIdentityVerified).toBe(false)
    expect(result.status).toBe('BLOCKED_SOURCE_DRIFT')
  })
})
