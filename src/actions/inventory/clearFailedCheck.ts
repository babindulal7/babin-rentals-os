/**
 * RULING 2026-12-23 (R-1223.6, O-111): clear a failed equipment check, with a written reason.
 *
 * The database function (0366) checks the role, open damage and repairs, and keeps the failure in the audit log.
 * Finishing Reset still clears nothing (RULING 2026-10-24).
 */
import { createAction } from '../core'
import { EVENT_TYPES } from '../../events/eventBus'
import { supabase } from '../../lib/supabase'

/** Same length the database asks for (0366). */
export const CLEAR_REASON_MIN = 10

export type ClearFailedCheckInput = {
  unitId: string
  reason: string
  /** Law 8: made once when the form opens and reused by every retry. */
  clientUuid: string
}

export const clearFailedCheck = createAction<ClearFailedCheckInput, { unitId: string }>({
  name: 'CLEAR_FAILED_CHECK',
  permissions: ['inventory.clear_failed_check'],
  implemented: true,

  validate: (input) => {
    if (!input.unitId) throw new Error('Choose the unit to clear.')
    if (!input.clientUuid) throw new Error('This request carries no idempotency key. Nothing was sent.')
    if (input.reason.trim().length < CLEAR_REASON_MIN) {
      throw new Error(`Write what was checked or fixed, in at least ${CLEAR_REASON_MIN} characters.`)
    }
  },

  execute: async (input) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error('This device is offline. Clear the check once you are back online.')
    }
    const { data, error, status } = await supabase.rpc('clear_failed_equipment_check', {
      p_unit_id: input.unitId,
      p_client_uuid: input.clientUuid,
      p_reason: input.reason.trim(),
    })
    if (error) {
      if (!error.code || status === 0) {
        throw new Error('No answer came back, so it is not known whether the check was cleared. Press Clear Failed Check again: it is never recorded twice.')
      }
      throw new Error(error.message.replace(/^GATE:[^|]*\|/, ''))
    }
    if ((data as { cleared?: boolean } | null)?.cleared !== true) {
      throw new Error('The database did not confirm it. Refresh the page before trying again.')
    }
    return { result: { unitId: input.unitId }, events: [{ type: EVENT_TYPES.INVENTORY_AVAILABLE, payload: { unitId: input.unitId } }] }
  },
})
