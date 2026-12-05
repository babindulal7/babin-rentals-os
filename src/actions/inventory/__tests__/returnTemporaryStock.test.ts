import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockRpc = vi.hoisted(() => vi.fn())

vi.mock('../../../lib/supabase', () => ({
  supabase: { rpc: mockRpc },
}))

import { returnTemporaryStock, returnTemporaryStockConfig } from '../returnTemporaryStock'

const MANAGER = { userId: 'u-mgr', role: 'Manager' as const }
const WAREHOUSE = { userId: 'u-wh', role: 'Warehouse' as const }
const DRIVER = { userId: 'u-drv', role: 'Driver' as const }

describe('returnTemporaryStock', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('requires temporaryStockId', () => {
    expect(() =>
      returnTemporaryStockConfig.validate!({ temporaryStockId: '' }),
    ).toThrow(/Temporary stock ID/i)
  })

  it('denies Driver role in execute and enforces inventory.update via createAction', async () => {
    await expect(
      returnTemporaryStockConfig.execute!({ temporaryStockId: 'ts-1' }, DRIVER),
    ).rejects.toThrow(/AUTH:permission_denied/)

    await expect(
      returnTemporaryStock({ temporaryStockId: 'ts-1' }, WAREHOUSE),
    ).rejects.toThrow(/inventory\.update/)
  })

  it('calls return_temporary_stock RPC for Manager and returns result', async () => {
    mockRpc.mockResolvedValue({
      data: {
        id: 'ts-1',
        status: 'Returned to partner',
        returned_at: '2026-12-05T10:00:00Z',
      },
      error: null,
    })

    const out = await returnTemporaryStock(
      { temporaryStockId: 'ts-1', notes: 'Checked in good condition' },
      MANAGER,
    )
    expect(out).toEqual({
      id: 'ts-1',
      status: 'Returned to partner',
      returned_at: '2026-12-05T10:00:00Z',
    })
    expect(mockRpc).toHaveBeenCalledWith('return_temporary_stock', {
      p_payload: {
        temporary_stock_id: 'ts-1',
        notes: 'Checked in good condition',
      },
    })
  })

  it('propagates RPC error', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'already returned' } })
    await expect(
      returnTemporaryStock({ temporaryStockId: 'ts-1' }, MANAGER),
    ).rejects.toThrow('already returned')
  })
})
