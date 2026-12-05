import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockRpc = vi.hoisted(() => vi.fn())

vi.mock('../../../lib/supabase', () => ({
  supabase: { rpc: mockRpc },
  newClientUuid: () => 'uuid-save-plan-1',
}))

import { saveMembershipPlan } from '../saveMembershipPlan'

const validInput = {
  level: 'Creator',
  label: 'Partner',
  annualFee: 50000,
  individualDiscountPct: 10,
  bundleDiscountPct: 15,
  monthlyBookingLimit: 5,
  simultaneousRentalLimit: 2,
  authorizedUsers: 3,
  defaultCreditLimit: 100000,
}

describe('saveMembershipPlan', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRpc.mockResolvedValue({
      data: { ok: true, plan_id: 'plan-1', level: 'Creator', status: 'active' },
      error: null,
    })
  })

  it('rejects invalid level, label, or discount > 25%', async () => {
    await expect(
      saveMembershipPlan({ ...validInput, level: 'Invalid' }, { userId: 'u-1', role: 'Owner' }),
    ).rejects.toThrow(/Level must be one of/)

    await expect(
      saveMembershipPlan({ ...validInput, label: 'Invalid' }, { userId: 'u-1', role: 'Owner' }),
    ).rejects.toThrow(/Label must be one of/)

    await expect(
      saveMembershipPlan({ ...validInput, individualDiscountPct: 30 }, { userId: 'u-1', role: 'Owner' }),
    ).rejects.toThrow(/cannot exceed 25%/)
  })

  it('calls save_membership_plan RPC for authorized Manager/Admin/Owner', async () => {
    const out = await saveMembershipPlan(validInput, { userId: 'u-1', role: 'Admin', isOnline: true })
    expect(out).toEqual({
      ok: true,
      plan_id: 'plan-1',
      level: 'Creator',
      status: 'active',
    })
    expect(mockRpc).toHaveBeenCalledWith('save_membership_plan', expect.objectContaining({
      p_level: 'Creator',
      p_label: 'Partner',
      p_client_uuid: 'uuid-save-plan-1',
    }))
  })
})
