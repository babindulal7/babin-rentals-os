import { createAction, type ActionConfig, type ActionContext } from '../core'
import { EVENT_TYPES } from '../../events/eventBus'
import { newClientUuid, supabase } from '../../lib/supabase'

/**
 * Clearing damage on quantity (non-serialised) stock, chosen per case.
 *
 * RULING 2026-12-22 (R-1222.16): damaged quantity stock stays out of availability
 * until it is repaired (the units go back to stock) or written off (the product's
 * total quantity goes down by the damaged quantity). Both go through one audited
 * database action, `resolve_quantity_damage_finding` (0345), which re-checks the
 * role, writes the audit row and refuses a replayed key that names a different
 * outcome. This file only carries the input there; the rules live in the database.
 *
 * Roles mirror the existing paths, not a new opinion: repair is `maintenance.complete`
 * (close_maintenance_job, 0184: Owner, Admin, Manager, Technician) and write-off is
 * `inventory.stock_adjust` (adjust_stock, 0140: Owner, Admin, Manager).
 */
export type QuantityDamageOutcome = 'Repaired' | 'Written off'

export interface ClearQuantityDamageInput {
  findingId: string
  /** Repair: what was done, 3+ characters. Write-off: the reason, 10+ characters. */
  note: string
  /** Reuse on retry: the database returns the first result instead of clearing twice. */
  clientUuid?: string
}

export interface ClearQuantityDamageResult {
  findingId: string
  productId: string
  qty: number
  outcome: QuantityDamageOutcome
  /** The product's total quantity after the action (lower after a write-off). */
  totalQuantity: number
  replayed: boolean
}

export const MIN_REPAIR_NOTE = 3
export const MIN_WRITE_OFF_REASON = 10

function validateFor(outcome: QuantityDamageOutcome) {
  return (input: ClearQuantityDamageInput): void => {
    if (!input.findingId) throw new Error('Choose the damaged stock to clear.')
    const note = (input.note ?? '').trim()
    if (outcome === 'Repaired' && note.length < MIN_REPAIR_NOTE) {
      throw new Error(`Write what was repaired (at least ${MIN_REPAIR_NOTE} characters).`)
    }
    if (outcome === 'Written off' && note.length < MIN_WRITE_OFF_REASON) {
      throw new Error(`A write-off needs a reason of at least ${MIN_WRITE_OFF_REASON} characters.`)
    }
  }
}

async function clear(outcome: QuantityDamageOutcome, input: ClearQuantityDamageInput): Promise<ClearQuantityDamageResult> {
  const { data, error } = await supabase.rpc('resolve_quantity_damage_finding' as never, {
    p_finding_id: input.findingId,
    p_outcome: outcome,
    p_note: input.note.trim(),
    p_client_uuid: input.clientUuid ?? newClientUuid(),
  } as never)
  if (error) throw error
  const row = data as unknown as Record<string, unknown> | null
  if (
    !row
    || row.damage_finding_id !== input.findingId
    || row.outcome !== outcome
    || !Number.isInteger(row.qty)
    || !Number.isInteger(row.total_quantity)
  ) {
    throw new Error('Clearing the damaged stock was not confirmed by the database. Refresh before retrying.')
  }
  return {
    findingId: input.findingId,
    productId: String(row.product_id),
    qty: row.qty as number,
    outcome,
    totalQuantity: row.total_quantity as number,
    replayed: row.replayed === true,
  }
}

export const repairQuantityDamageConfig: ActionConfig<ClearQuantityDamageInput, ClearQuantityDamageResult> = {
  name: 'REPAIR_QUANTITY_DAMAGE',
  permissions: ['maintenance.complete'],
  implemented: true,
  validate: validateFor('Repaired'),
  execute: async (input, _ctx: ActionContext) => ({ result: await clear('Repaired', input), events: [] }),
}

export const writeOffQuantityDamageConfig: ActionConfig<ClearQuantityDamageInput, ClearQuantityDamageResult> = {
  name: 'WRITE_OFF_QUANTITY_DAMAGE',
  permissions: ['inventory.stock_adjust'],
  implemented: true,
  validate: validateFor('Written off'),
  execute: async (input, ctx: ActionContext) => {
    const result = await clear('Written off', input)
    return {
      result,
      events: result.replayed ? [] : [{
        type: EVENT_TYPES.STOCK_ADJUSTED,
        payload: { productId: result.productId, delta: -result.qty, reason: input.note.trim(), userId: ctx.userId },
      }],
    }
  },
}

export const repairQuantityDamage = createAction<ClearQuantityDamageInput, ClearQuantityDamageResult>(repairQuantityDamageConfig)
export const writeOffQuantityDamage = createAction<ClearQuantityDamageInput, ClearQuantityDamageResult>(writeOffQuantityDamageConfig)
