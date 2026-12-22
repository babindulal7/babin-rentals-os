import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  repairQuantityDamage,
  repairQuantityDamageConfig,
  writeOffQuantityDamage,
  writeOffQuantityDamageConfig,
} from '../clearQuantityDamage'
import { ActionPermissionError } from '../../core'
import { EVENT_TYPES } from '../../../events/eventBus'
import { supabase } from '../../../lib/supabase'

vi.mock('../../../lib/supabase', () => ({
  supabase: { rpc: vi.fn() },
  newClientUuid: () => 'generated-key',
}))

const FINDING = '11111111-1111-4111-8111-111111111111'
const PRODUCT = '22222222-2222-4222-8222-222222222222'
const answer = (outcome: string, extra: Record<string, unknown> = {}) => ({
  data: { damage_finding_id: FINDING, product_id: PRODUCT, qty: 2, outcome, total_quantity: 8, replayed: false, ...extra },
  error: null,
})

// RULING 2026-12-22 (R-1222.16): repair returns the units to stock; write-off lowers total_quantity.
describe('clearing damaged quantity stock (0345)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('navigator', { onLine: true })
  })

  it('uses the existing role rules: repair as a repair job, write-off as a stock adjustment', () => {
    expect(repairQuantityDamageConfig.permissions).toEqual(['maintenance.complete'])
    expect(writeOffQuantityDamageConfig.permissions).toEqual(['inventory.stock_adjust'])
  })

  it('asks for what was repaired and why stock is written off', () => {
    expect(() => repairQuantityDamageConfig.validate({ findingId: FINDING, note: 'ok' })).toThrow(/at least 3/)
    expect(() => writeOffQuantityDamageConfig.validate({ findingId: FINDING, note: 'torn' })).toThrow(/at least 10/)
    expect(() => writeOffQuantityDamageConfig.validate({ findingId: '', note: 'Beyond repair, disposed of' })).toThrow(/Choose/)
  })

  it('repairs through the audited database action with the caller key', async () => {
    vi.mocked(supabase.rpc).mockResolvedValueOnce(answer('Repaired', { total_quantity: 10 }) as never)
    const { result, events } = await repairQuantityDamageConfig.execute(
      { findingId: FINDING, note: ' Seams restitched ', clientUuid: 'key-1' },
      { userId: 'tech-1', role: 'Technician' },
    )
    expect(supabase.rpc).toHaveBeenCalledWith('resolve_quantity_damage_finding', {
      p_finding_id: FINDING, p_outcome: 'Repaired', p_note: 'Seams restitched', p_client_uuid: 'key-1',
    })
    expect(result).toEqual({ findingId: FINDING, productId: PRODUCT, qty: 2, outcome: 'Repaired', totalQuantity: 10, replayed: false })
    expect(events).toEqual([])
  })

  it('writes off and reports the stock adjustment once, not on a replay', async () => {
    vi.mocked(supabase.rpc).mockResolvedValueOnce(answer('Written off') as never)
    const first = await writeOffQuantityDamageConfig.execute({ findingId: FINDING, note: 'Beyond repair, disposed of' }, { userId: 'mgr-1', role: 'Manager' })
    expect(first.result.totalQuantity).toBe(8)
    expect(first.events).toEqual([{ type: EVENT_TYPES.STOCK_ADJUSTED, payload: { productId: PRODUCT, delta: -2, reason: 'Beyond repair, disposed of', userId: 'mgr-1' } }])
    expect(vi.mocked(supabase.rpc).mock.calls[0]?.[1]).toMatchObject({ p_client_uuid: 'generated-key' })

    vi.mocked(supabase.rpc).mockResolvedValueOnce(answer('Written off', { replayed: true }) as never)
    const again = await writeOffQuantityDamageConfig.execute({ findingId: FINDING, note: 'Beyond repair, disposed of', clientUuid: 'generated-key' }, { userId: 'mgr-1', role: 'Manager' })
    expect(again.result.replayed).toBe(true)
    expect(again.events).toEqual([])
  })

  it('passes a refusal through and refuses an answer it cannot confirm', async () => {
    vi.mocked(supabase.rpc).mockResolvedValueOnce({ data: null, error: { message: 'GATE:damage.quantity.write_off_below_zero|Writing this off would take stock below zero.' } } as never)
    await expect(writeOffQuantityDamageConfig.execute({ findingId: FINDING, note: 'Beyond repair, disposed of' }, { userId: 'o', role: 'Owner' }))
      .rejects.toMatchObject({ message: expect.stringMatching(/below zero/) })
    vi.mocked(supabase.rpc).mockResolvedValueOnce(answer('Repaired') as never)
    await expect(writeOffQuantityDamageConfig.execute({ findingId: FINDING, note: 'Beyond repair, disposed of' }, { userId: 'o', role: 'Owner' }))
      .rejects.toThrow(/not confirmed/)
  })

  it('refuses roles the database refuses, before any call', async () => {
    await expect(writeOffQuantityDamage({ findingId: FINDING, note: 'Beyond repair, disposed of' }, { userId: 't', role: 'Technician' }))
      .rejects.toBeInstanceOf(ActionPermissionError)
    await expect(repairQuantityDamage({ findingId: FINDING, note: 'Seams restitched' }, { userId: 'w', role: 'Warehouse' }))
      .rejects.toBeInstanceOf(ActionPermissionError)
    expect(supabase.rpc).not.toHaveBeenCalled()
  })
})
