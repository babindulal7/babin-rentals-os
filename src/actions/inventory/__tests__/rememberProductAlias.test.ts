import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockRpc = vi.hoisted(() => vi.fn())

vi.mock('../../../lib/supabase', () => ({
  newClientUuid: () => 'alias-uuid-1',
  supabase: { rpc: mockRpc },
}))

import { rememberProductAlias, rememberProductAliasConfig } from '../rememberProductAlias'

const COORDINATOR = { userId: 'u-coord', role: 'Coordinator' as const }

describe('rememberProductAlias', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('validates productId, length bounds, and non-punctuation aliases', () => {
    expect(() =>
      rememberProductAliasConfig.validate!({ productId: '', alias: 'fx3' }),
    ).toThrow(/product/i)

    expect(() =>
      rememberProductAliasConfig.validate!({ productId: 'p-1', alias: 'a' }),
    ).toThrow(/at least two characters/i)

    expect(() =>
      rememberProductAliasConfig.validate!({ productId: 'p-1', alias: '---!!!' }),
    ).toThrow(/letter or number/i)

    expect(() =>
      rememberProductAliasConfig.validate!({ productId: 'p-1', alias: 'x'.repeat(121) }),
    ).toThrow(/120 characters/i)
  })

  it('normalises alias, calls remember_product_alias RPC, and requires string id confirmation', async () => {
    mockRpc.mockResolvedValue({ data: 'alias-row-1', error: null })
    const out = await rememberProductAlias(
      { productId: 'p-1', alias: '  Sony FX-3  ', clientUuid: 'cu-1' },
      COORDINATOR,
    )
    expect(out).toEqual({
      success: true,
      aliasId: 'alias-row-1',
      productId: 'p-1',
      alias: 'Sony FX-3',
      normalised: 'sony fx 3',
    })
    expect(mockRpc).toHaveBeenCalledWith('remember_product_alias', {
      p_product_id: 'p-1',
      p_alias: 'Sony FX-3',
      p_alias_normalised: 'sony fx 3',
      p_client_uuid: 'cu-1',
    })
  })

  it('refuses when RPC does not return a non-empty string id (Law 16)', async () => {
    mockRpc.mockResolvedValue({ data: null, error: null })
    await expect(
      rememberProductAlias({ productId: 'p-1', alias: 'fx3' }, COORDINATOR),
    ).rejects.toThrow(/did not confirm/i)
  })
})
