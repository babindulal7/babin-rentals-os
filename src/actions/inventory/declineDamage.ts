import { safeUpdate } from '../../lib/dataAccess'
import { supabase } from '../../lib/supabase'
import { createAction, type ActionConfig, type ActionContext } from '../core'

/**
 * DECLINE_DAMAGE (T12-07) — send a damage charge back.
 *
 * RULING 2026-12-16 (R-1216.1): a decline saves its reason and leaves the
 * finding 'Pending Approval'. The booking cannot close until a corrected charge
 * is approved. It is not the Damage tab's Reject, which absorbs the cost.
 *
 * The app writes `decline_reason` only. Migration 0303's trigger checks the rank,
 * stamps who and when, and writes the audit row, so this action adds neither.
 */
export interface DeclineDamageInput {
  findingId: string
  reason: string
  /** Law 8 — minted where the operator pressed the button. */
  clientUuid: string
}

export interface DeclineDamageResult {
  findingId: string
  declinedAt: string
}

export const MIN_DECLINE_REASON = 10

export const declineDamageConfig: ActionConfig<DeclineDamageInput, DeclineDamageResult> = {
  name: 'DECLINE_DAMAGE',
  permissions: ['case.resolve'],
  implemented: true,

  validate: (input) => {
    if (!input.findingId) throw new Error('findingId is required')
    if (input.reason.trim().length < MIN_DECLINE_REASON) {
      throw new Error(`Give a reason of at least ${MIN_DECLINE_REASON} characters.`)
    }
    if (!input.clientUuid) throw new Error('This decision carries no idempotency key. Nothing was sent. (Law 8)')
  },

  execute: async (input, ctx: ActionContext) => {
    if (ctx.isOnline === false || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      throw new Error('This device is offline. A decision is not saved for later, so decide again when you are online.')
    }

    const { error } = await safeUpdate(
      'damage_findings',
      input.findingId,
      { decline_reason: input.reason.trim() },
      input.clientUuid,
      { returningColumns: 'id, approval_state', queueOnFailure: false },
    )
    if (error) throw new Error((error as { message?: string }).message ?? String(error))

    // Success is what the database holds, not what was sent.
    const { data, error: readError } = await supabase
      .from('damage_findings_v')
      .select('id, approval_state, declined_at, decline_reason')
      .eq('id', input.findingId)
      .maybeSingle()
    const row = data as { declined_at: string | null; decline_reason: string | null } | null
    if (readError || !row?.declined_at || row.decline_reason !== input.reason.trim()) {
      throw new Error('The database did not confirm this decline. Reload the list before you decide again.')
    }

    return { result: { findingId: input.findingId, declinedAt: row.declined_at }, events: [] }
  },
}

export const declineDamage = createAction(declineDamageConfig)
