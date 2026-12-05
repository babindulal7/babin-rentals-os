import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockRpc = vi.hoisted(() => vi.fn())

vi.mock('../../../lib/supabase', () => ({
  supabase: { rpc: mockRpc },
}))

import { resolveAtRisk, resolveAtRiskConfig } from '../resolveAtRisk'

const MANAGER = { userId: 'u-mgr', role: 'Manager' as const }

describe('resolveAtRisk', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('validates atRiskId and allowed resolution values', () => {
    expect(() =>
      resolveAtRiskConfig.validate!({ atRiskId: '', resolution: 'sub_rent' }),
    ).toThrow(/atRiskId/i)

    expect(() =>
      resolveAtRiskConfig.validate!({
        atRiskId: 'ar-1',
        resolution: 'invalid_res' as 'sub_rent',
      }),
    ).toThrow(/Invalid resolution/i)
  })

  it('calls resolve_booking_at_risk RPC and returns mapped result', async () => {
    mockRpc.mockResolvedValue({
      data: {
        success: true,
        at_risk_id: 'ar-1',
        resolution: 'credit',
        resolved_at: '2026-11-27T06:00:00Z',
      },
      error: null,
    })

    const out = await resolveAtRisk(
      {
        atRiskId: 'ar-1',
        resolution: 'credit',
        creditAmount: 50_000,
        notes: 'Client accepted credit',
        clientUuid: 'cu-ar-1',
      },
      MANAGER,
    )

    expect(out).toEqual({
      success: true,
      atRiskId: 'ar-1',
      resolution: 'credit',
      resolvedAt: '2026-11-27T06:00:00Z',
    })
    expect(mockRpc).toHaveBeenCalledWith('resolve_booking_at_risk', {
      p_payload: {
        at_risk_id: 'ar-1',
        resolution: 'credit',
        notes: 'Client accepted credit',
        credit_amount: 50_000,
        client_uuid: 'cu-ar-1',
      },
    })
  })

  it('surfaces RPC gate errors', async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: { message: 'Coordinator cannot grant credit' },
    })
    await expect(
      resolveAtRisk({ atRiskId: 'ar-1', resolution: 'credit' }, MANAGER),
    ).rejects.toThrow(/Failed to resolve at-risk booking: Coordinator cannot grant credit/)
  })
})
