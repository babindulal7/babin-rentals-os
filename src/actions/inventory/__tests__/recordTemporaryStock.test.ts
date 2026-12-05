import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockRpc = vi.hoisted(() => vi.fn())

vi.mock('../../../lib/supabase', () => ({
  newClientUuid: () => 'uuid-gen-1',
  supabase: { rpc: mockRpc },
}))

import { recordTemporaryStock, recordTemporaryStockConfig } from '../recordTemporaryStock'

const MANAGER = { userId: 'u-mgr', role: 'Manager' as const }
const WAREHOUSE = { userId: 'u-wh', role: 'Warehouse' as const }

const BASE_INPUT = {
  supplierId: 'sup-1',
  productId: 'prod-1',
  quantity: 2,
  availableFrom: '2026-12-01T06:00:00Z',
  availableUntil: '2026-12-05T06:00:00Z',
  costKind: 'daily' as const,
  costPaisa: 150_000,
}

describe('recordTemporaryStock', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('validates dates, quantity, costKind, and non-negative cost', () => {
    expect(() =>
      recordTemporaryStockConfig.validate!({ ...BASE_INPUT, supplierId: '' }),
    ).toThrow(/Supplier ID/i)

    expect(() =>
      recordTemporaryStockConfig.validate!({
        ...BASE_INPUT,
        availableUntil: '2026-12-01T06:00:00Z',
      }),
    ).toThrow(/strictly after/i)

    expect(() =>
      recordTemporaryStockConfig.validate!({ ...BASE_INPUT, quantity: 0 }),
    ).toThrow(/greater than zero/i)

    expect(() =>
      recordTemporaryStockConfig.validate!({ ...BASE_INPUT, costPaisa: -1 }),
    ).toThrow(/negative/i)
  })

  it('denies Warehouse role in execute even if capability check is bypassed', async () => {
    await expect(
      recordTemporaryStockConfig.execute!(BASE_INPUT, WAREHOUSE),
    ).rejects.toThrow(/AUTH:permission_denied/)
  })

  it('calls record_temporary_stock RPC with Law 8 key and maps result', async () => {
    mockRpc.mockResolvedValue({
      data: {
        id: 'ts-1',
        client_uuid: 'uuid-gen-1',
        status: 'Active',
        quantity: 2,
        available_from: BASE_INPUT.availableFrom,
        available_until: BASE_INPUT.availableUntil,
      },
      error: null,
    })

    const out = await recordTemporaryStock(BASE_INPUT, MANAGER)
    expect(out.id).toBe('ts-1')
    expect(out.status).toBe('Active')
    expect(out.quantity).toBe(2)
    expect(mockRpc).toHaveBeenCalledWith('record_temporary_stock', {
      p_payload: expect.objectContaining({
        client_uuid: 'uuid-gen-1',
        supplier_id: 'sup-1',
        product_id: 'prod-1',
        quantity: 2,
        cost_kind: 'daily',
        cost_paisa: 150_000,
      }),
    })
  })
})
