/**
 * financialApprovals.ts — Babin Rentals OS
 *
 * RULING 2026-12-25 (DEC-UAT2-3): Two-party delegated financial approval workflow
 * for payment reversals and security deposit releases.
 *
 * - Per-transaction inclusive limits in integer paisa:
 *     Owner:       Unlimited (null)
 *     Admin:       5,000,000 paisa (NPR 50,000)
 *     Manager:     2,500,000 paisa (NPR 25,000)
 *     Accounts:    1,000,000 paisa (NPR 10,000)
 *     Coordinator:   500,000 paisa (NPR  5,000)
 *     Floor/Driver/Client: Unauthorized (0)
 * - Strict two-party separation: requester_id !== approver_id (even for Owner).
 * - Server-enforced in Postgres via `request_financial_approval` and `approve_financial_action`.
 */

import { supabase } from '../../lib/supabase'
import { getSetting } from '../../lib/settingsStore'
import type { Paisa } from '../../lib/money'
import type { SystemRole } from '../../types/database'

export type FinancialApprovalRequestType = 'payment_reversal' | 'deposit_release'

export function getFinancialApprovalLimitPaisa(role: SystemRole): Paisa | null {
  switch (role) {
    case 'Owner':
      return null
    case 'Admin':
      return Number(getSetting('approvalLimitAdminPaisa')) as Paisa
    case 'Manager':
      return Number(getSetting('approvalLimitManagerPaisa')) as Paisa
    case 'Accounts':
      return Number(getSetting('approvalLimitAccountsPaisa')) as Paisa
    case 'Coordinator':
      return Number(getSetting('approvalLimitCoordinatorPaisa')) as Paisa
    default:
      return 0 as Paisa
  }
}

export function isWithinFinancialApprovalLimit(role: SystemRole, amountPaisa: Paisa): boolean {
  if (!Number.isFinite(amountPaisa) || amountPaisa <= 0) return false
  const limit = getFinancialApprovalLimitPaisa(role)
  if (limit === null) return true
  return amountPaisa <= limit
}

export interface RequestFinancialApprovalParams {
  clientUuid: string
  requestType: FinancialApprovalRequestType
  targetId: string
  amountPaisa: Paisa
  reason: string
  method?: string
  bankAccountId?: string | null
  transactionRef?: string | null
}

export async function requestFinancialApproval(params: RequestFinancialApprovalParams) {
  const { data, error } = await supabase.rpc('request_financial_approval', {
    p_client_uuid: params.clientUuid,
    p_request_type: params.requestType,
    p_target_id: params.targetId,
    p_amount_paisa: params.amountPaisa,
    p_reason: params.reason,
    p_method: params.method ?? 'Cash',
    p_bank_account_id: params.bankAccountId ?? null,
    p_transaction_ref: params.transactionRef ?? null,
  })
  if (error) throw new Error(error.message || 'Failed to submit financial approval request')
  return data
}

export interface ApproveFinancialActionParams {
  requestId: string
  decision: 'Approved' | 'Rejected'
  rejectionReason?: string | null
  overrideUnresolvedDues?: boolean
}

export async function approveFinancialAction(params: ApproveFinancialActionParams) {
  const { data, error } = await supabase.rpc('approve_financial_action', {
    p_request_id: params.requestId,
    p_decision: params.decision,
    p_rejection_reason: params.rejectionReason ?? null,
    p_override_unresolved_dues: params.overrideUnresolvedDues ?? false,
  })
  if (error) throw new Error(error.message || 'Failed to process financial approval')
  return data
}
