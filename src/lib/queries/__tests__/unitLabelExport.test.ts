import { describe, expect, it, vi } from 'vitest'
import { makeUnitLabelBatch, readUnitLabelBatch, UNIT_LABEL_SCHEMA, UNIT_LABEL_TAG_LIMIT } from '../unitLabelExport'
import { listInventory, listUnits } from '../inventory'
import type { InventoryListRow, InventoryUnitRow } from '../inventory'

vi.mock('../inventory', () => ({ listInventory: vi.fn(), listUnits: vi.fn() }))
const product = { id: 'p1', assetCode: 'EQ000001', name: 'Synthetic camera', category: 'Camera', shortName: null } satisfies Parameters<typeof makeUnitLabelBatch>[0]
const unit = (id: string, patch: Partial<Parameters<typeof makeUnitLabelBatch>[1][number]> = {}) => ({
  id, productId: 'p1', assetTag: 'EQ000001-' + id, serialNo: null, state: 'In Stock' as const, retiredAtAd: null, ...patch,
})
describe('unit label export', () => {
  it('uses actual nonconsecutive tags and the agreed schema', () => {
    const batch = makeUnitLabelBatch(product, [unit('01'), unit('09')])
    expect(batch.schema).toBe(UNIT_LABEL_SCHEMA)
    expect(batch.units.map(row => row.asset_tag)).toEqual(['EQ000001-01', 'EQ000001-09'])
  })
  it('excludes retired status and retirement timestamp independently', () => {
    expect(makeUnitLabelBatch(product, [unit('01', { state: 'Retired' }), unit('02', { retiredAtAd: '2026-12-01' }), unit('03')]).units.map(row => row.unit_id)).toEqual(['03'])
  })
  it('never invents units for quantity stock', () => expect(makeUnitLabelBatch(product, []).units).toEqual([]))
  it('rejects duplicate tags even if letter case differs', () => expect(() => makeUnitLabelBatch(product, [unit('A'), unit('B', { assetTag: 'eq000001-a' })])).toThrow())
  it('rejects a mismatched product and product code as unit tag', () => {
    expect(() => makeUnitLabelBatch(product, [unit('01', { productId: 'wrong' })])).toThrow()
    expect(() => makeUnitLabelBatch(product, [unit('01', { assetTag: product.assetCode })])).toThrow()
  })
  it('projects only the agreed nonfinancial fields', () => {
    const row = makeUnitLabelBatch(product, [unit('01')]).units[0]
    expect(Object.keys(row ?? {}).sort()).toEqual(['asset_code','asset_tag','category','name','product_id','serial_no','short_name','status','unit_id'].sort())
  })
  it('preserves a 118-character asset tag and refuses 119 characters without truncation', () => {
    const tag = 'X'.repeat(UNIT_LABEL_TAG_LIMIT)
    expect(makeUnitLabelBatch(product, [unit('01', { assetTag: tag })]).units[0]?.asset_tag).toBe(tag)
    expect(() => makeUnitLabelBatch(product, [unit('01', { assetTag: tag + 'X' })])).toThrow('118 characters')
  })
  it('matches the Sticker Studio candidate fixture for a single product, including nullable optional fields', () => {
    const batch = makeUnitLabelBatch({
      id: 'p-001', assetCode: 'EQ000001', name: 'Synthetic camera body A', category: 'Camera', shortName: 'CAM A',
    }, [
      unit('01', { id: 'u-0001', productId: 'p-001', serialNo: 'SYN-0001' }),
      unit('09', { id: 'u-0002', productId: 'p-001' }),
      unit('10', { id: 'u-0005', productId: 'p-001', state: 'Retired' }),
    ])
    expect(batch).toEqual({ schema: 'babin.unit-labels.v1', units: [
      { unit_id: 'u-0001', product_id: 'p-001', asset_code: 'EQ000001', asset_tag: 'EQ000001-01', name: 'Synthetic camera body A', category: 'Camera', status: 'In Stock', serial_no: 'SYN-0001', short_name: 'CAM A' },
      { unit_id: 'u-0002', product_id: 'p-001', asset_code: 'EQ000001', asset_tag: 'EQ000001-09', name: 'Synthetic camera body A', category: 'Camera', status: 'In Stock', serial_no: null, short_name: 'CAM A' },
    ] })
    expect(JSON.parse(JSON.stringify(batch))).toEqual(batch)
  })
  it('rejects truncated list', async () => {
    vi.mocked(listInventory).mockResolvedValueOnce({ rows: [product as InventoryListRow], total: 1 })
    vi.mocked(listUnits).mockResolvedValueOnce({ rows: [unit('01') as InventoryUnitRow], total: 2 })
    await expect(readUnitLabelBatch(product.assetCode)).rejects.toThrow('incomplete')
    expect(listUnits).toHaveBeenCalledWith('p1', expect.objectContaining({ withMoney: false, withCount: true }))
  })
})
