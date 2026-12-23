import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ActionContext } from '../../core'
import { clearFailedCheck } from '../clearFailedCheck'

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('../../../lib/supabase', () => ({ supabase: { rpc: mocks.rpc, from: () => { throw new Error('a clearance never touches a table directly') } } }))

const as = (role: string): ActionContext => ({ userId: 'u1', role: role as ActionContext['role'], isOnline: true })
const input = { unitId: 'unit-1', reason: ' Tested for an hour, works ', clientUuid: 'key-1' }

describe('clearFailedCheck (R-1223.6, O-111)', () => {
  beforeEach(() => {
    mocks.rpc.mockReset().mockResolvedValue({ data: { cleared: true }, error: null, status: 200 })
    vi.stubGlobal('navigator', { onLine: true })
  })

  it.each(['Owner', 'Admin', 'Manager'])('sends the unit, the reason and the retry key for %s', async (role) => {
    await clearFailedCheck(input, as(role))
    expect(mocks.rpc).toHaveBeenCalledWith('clear_failed_equipment_check', { p_unit_id: 'unit-1', p_client_uuid: 'key-1', p_reason: 'Tested for an hour, works' })
  })

  it.each(['Coordinator', 'Accounts', 'Warehouse', 'Technician', 'Driver', 'Client'])('refuses %s before anything is sent', async (role) => {
    await expect(clearFailedCheck(input, as(role))).rejects.toThrow()
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('refuses a short reason and an offline device', async () => {
    await expect(clearFailedCheck({ ...input, reason: ' fixed ' }, as('Owner'))).rejects.toThrow(/at least 10 characters/)
    vi.stubGlobal('navigator', { onLine: false })
    await expect(clearFailedCheck(input, as('Owner'))).rejects.toThrow()
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('never reports success without an answer, and shows a refusal in plain words', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: '', message: 'Failed to fetch' }, status: 0 })
    await expect(clearFailedCheck(input, as('Owner'))).rejects.toThrow(/not known whether the check was cleared/)
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: '23514', message: 'GATE:gate.qc.clear_damage_open|Finish the repair first.' }, status: 400 })
    await expect(clearFailedCheck(input, as('Owner'))).rejects.toThrow(/^Finish the repair first\.$/)
    mocks.rpc.mockResolvedValueOnce({ data: null, error: null, status: 200 })
    await expect(clearFailedCheck(input, as('Owner'))).rejects.toThrow(/did not confirm/)
  })
})
