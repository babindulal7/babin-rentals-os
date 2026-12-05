import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockRpc = vi.hoisted(() => vi.fn())

vi.mock('../../../lib/supabase', () => ({
  supabase: { rpc: mockRpc },
  newClientUuid: () => 'uuid-retire-1',
}))

import { retireMembershipPlan } from '../retireMembershipPlan'

describe('retireMembershipPlan', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRpc.mockResolvedValue({
      data: { ok: true, plan_id: 'plan-1', level: 'Creator', status: 'retired' },
      error: null,
    })
  })

  it('validates planId and enforces Manager+ role', async () => {
    await expect(
      retireMembershipPlan({ planId: '' }, { userId: 'u-1', role: 'Manager' }),
    ).rejects.toThrow(/Plan ID is required/)

    await expect(
      retireMembershipPlan({ planId: 'plan-1' }, { userId: 'u-1', role: 'Coordinator' }),
    ).rejects.toThrow(/Only Manager, Admin, or Owner/)
  })

  it('requires online connection and invokes retire_membership_plan RPC', async () => {
    await expect(
      retireMembershipPlan({ planId: 'plan-1' }, { userId: 'u-1', role: 'Owner', isOnline: false }),
    ).rejects.toThrow(/Connect/)

    const out = await retireMembershipPlan(
      { planId: 'plan-1', retire: true },
      { userId: 'u-1', role: 'Owner', isOnline: true },
    )
    expect(out).toEqual({
      ok: true,
      plan_id: 'plan-1',
      level: 'Creator',
      status: 'retired',
    })
    expect(mockRpc).toHaveBeenCalledWith('retire_membership_plan', {
      p_plan_id: 'plan-1',
      p_retire: true,
      p_client_uuid: 'uuid-retire-1',
    })
  })
})
