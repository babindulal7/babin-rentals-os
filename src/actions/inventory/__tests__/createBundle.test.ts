import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockRpc, mockMaybeSingle, mockIdempotentInsert } = vi.hoisted(() => ({
  mockRpc: vi.fn(),
  mockMaybeSingle: vi.fn(),
  mockIdempotentInsert: vi.fn(),
}))

vi.mock('../../../lib/supabase', () => ({
  supabase: {
    rpc: mockRpc,
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: mockMaybeSingle }),
      }),
    }),
  },
}))

vi.mock('../../../lib/dataAccess', () => ({
  idempotentInsert: mockIdempotentInsert,
}))

import { createBundle } from '../createBundle'

describe('createBundle', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRpc.mockResolvedValue({ data: 'BND-12', error: null })
    mockIdempotentInsert.mockResolvedValue({ data: null, error: null })
    mockMaybeSingle.mockResolvedValue({
      data: { id: 'bnd-uuid-1', bundle_code: 'BND-12' },
      error: null,
    })
  })

  it('validates bundle name, clientUuid, and item constraints', async () => {
    await expect(
      createBundle({ name: '   ', clientUuid: 'uuid-1' }, { userId: 'u-1', role: 'Manager' }),
    ).rejects.toThrow(/Bundle name is required/)

    await expect(
      createBundle(
        {
          name: 'Kit',
          clientUuid: 'uuid-1',
          items: [{ modelId: 'm-1', productId: 'p-1', qty: 0, clientUuid: 'item-1' }],
        },
        { userId: 'u-1', role: 'Manager' },
      ),
    ).rejects.toThrow(/quantity below 1/)
  })

  it('allocates bundle_code, inserts bundle, and returns confirmed bundleId', async () => {
    const out = await createBundle(
      { name: 'Cinema Starter Kit', clientUuid: 'uuid-bnd-1', isDraft: false },
      { userId: 'u-1', role: 'Manager' },
    )
    expect(mockRpc).toHaveBeenCalledWith('next_document_number', { p_sequence_key: 'bundle' })
    expect(mockIdempotentInsert).toHaveBeenCalledWith(
      'bundles',
      expect.objectContaining({
        client_uuid: 'uuid-bnd-1',
        bundle_code: 'BND-12',
        name: 'Cinema Starter Kit',
      }),
      { returnRow: false },
    )
    expect(out).toEqual({
      bundleId: 'bnd-uuid-1',
      bundleCode: 'BND-12',
      itemCount: 0,
    })
  })
})
