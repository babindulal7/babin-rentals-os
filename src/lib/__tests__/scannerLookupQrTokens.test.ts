import { describe, it, expect, vi, beforeEach } from 'vitest'

// Sweep 2026-12-18 #3: a printed /e/<token> label lives in qr_tokens (0302), not on
// product_units.qr_code, so the scanner must resolve the token map first.

type Row = Record<string, unknown>
const tables: Record<string, Row[]> = {}
const calls: Array<{ table: string; filter: string }> = []
const readError: { current: { message: string; code?: string } | null } = { current: null }

function query(table: string) {
  let rows = [...(tables[table] ?? [])]
  const q = {
    select: () => q,
    eq: (col: string, val: unknown) => {
      calls.push({ table, filter: `${col}=${String(val)}` })
      rows = rows.filter((r) => r[col] === val)
      return q
    },
    or: (expr: string) => {
      calls.push({ table, filter: expr })
      const parts = expr.split(',').map((p) => p.split('.eq.'))
      rows = rows.filter((r) => parts.some(([col, val]) => col !== undefined && String(r[col]) === val))
      return q
    },
    maybeSingle: async () =>
      table === 'qr_tokens' && readError.current
        ? { data: null, error: readError.current }
        : { data: rows[0] ?? null, error: null },
  }
  return q
}

vi.mock('../supabase', () => ({
  supabase: { from: (table: string) => query(table) },
  IS_MOCK: true,
  loadMockClient: vi.fn(),
}))

import { resolveScannedCode } from '../scannerLookup'

const UNIT_ID = '11111111-1111-4111-8111-111111111111'
const PRODUCT_ID = '22222222-2222-4222-8222-222222222222'
const URL_FOR = (token: string) => `https://babinrentals.com/e/${token}`

beforeEach(() => {
  calls.length = 0
  readError.current = null
  for (const key of Object.keys(tables)) delete tables[key]
  tables.qr_tokens = [
    { token: 'UnitTok12345', entity_type: 'equipment_unit', entity_id: UNIT_ID, status: 'active' },
    { token: 'ProdTok12345', entity_type: 'equipment_product', entity_id: PRODUCT_ID, status: 'active' },
    { token: 'OldTok123456', entity_type: 'equipment_unit', entity_id: UNIT_ID, status: 'retired' },
    { token: 'ShelfTok1234', entity_type: 'shelf', entity_id: UNIT_ID, status: 'active' },
  ]
  tables.product_units_v = [
    {
      id: UNIT_ID,
      serial_no: 'SN-1',
      asset_tag: 'CAM-FX3-01',
      barcode: null,
      qr_code: null,
      status: 'Available',
      product: { id: PRODUCT_ID, name: 'FX3', brand: 'Sony', model: 'FX3', asset_code: 'CAM-FX3' },
    },
  ]
  tables.products_v = [{ id: PRODUCT_ID, name: 'FX3', brand: 'Sony', model: 'FX3', asset_code: 'CAM-FX3' }]
  tables.bookings = []
})

describe('scanner resolves registered QR tokens (sweep 2026-12-18 #3)', () => {
  it('finds the unit a unit token points to', async () => {
    const res = await resolveScannedCode(URL_FOR('UnitTok12345'))
    expect(res.status).toBe('unit_matched')
    if (res.status === 'unit_matched') {
      expect(res.unitId).toBe(UNIT_ID)
      expect(res.qrUrl).toBe(URL_FOR('UnitTok12345'))
    }
    expect(calls).toContainEqual({ table: 'product_units_v', filter: `id.eq.${UNIT_ID}` })
  })

  it('finds the product a product token points to', async () => {
    const res = await resolveScannedCode(URL_FOR('ProdTok12345'))
    expect(res.status).toBe('product_matched')
    if (res.status === 'product_matched') {
      expect(res.productId).toBe(PRODUCT_ID)
      expect(res.entityType).toBe('equipment_product')
    }
    expect(calls.some((c) => c.table === 'product_units_v')).toBe(false)
  })

  it('says a retired label is retired', async () => {
    const res = await resolveScannedCode(URL_FOR('OldTok123456'))
    expect(res.status).toBe('unknown_code')
    if (res.status === 'unknown_code') expect(res.message).toContain('retired')
  })

  it('says a shelf label is not equipment', async () => {
    const res = await resolveScannedCode(URL_FOR('ShelfTok1234'))
    expect(res.status).toBe('unknown_code')
    if (res.status === 'unknown_code') expect(res.message).toContain('shelf')
  })

  it('still matches a legacy token stored on the unit row', async () => {
    tables.product_units_v![0]!.qr_code = 'LegacyTok123'
    const res = await resolveScannedCode(URL_FOR('LegacyTok123'))
    expect(res.status).toBe('unit_matched')
  })

  it('does not fall through to bookings when the mapped unit is not visible', async () => {
    tables.product_units_v = []
    const res = await resolveScannedCode(URL_FOR('UnitTok12345'))
    expect(res.status).toBe('unknown_code')
    expect(calls.some((c) => c.table === 'bookings')).toBe(false)
  })
  it('reports a failed label read instead of calling the label unknown (review F-09)', async () => {
    readError.current = { message: 'network request failed' }
    const res = await resolveScannedCode(URL_FOR('UnitTok12345'))
    expect(res.status).toBe('query_failed')
    expect(res.status === 'query_failed' && res.error).toMatch(/Could not check this label/)
  })

  it('falls back to the legacy match when qr_tokens is not applied yet', async () => {
    readError.current = { message: 'relation "public.qr_tokens" does not exist', code: '42P01' }
    const res = await resolveScannedCode(URL_FOR('UnitTok12345'))
    expect(res.status).not.toBe('query_failed')
  })
})
