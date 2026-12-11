import { listInventory, listUnits, type InventoryListRow, type InventoryUnitRow } from './inventory'

export const UNIT_LABEL_SCHEMA = 'babin.unit-labels.v1'
export const UNIT_LABEL_LIMIT = 500
// Keep the exact tag + '#1' within Sticker Studio's 120-character history key.
export const UNIT_LABEL_TAG_LIMIT = 118

type Product = Pick<InventoryListRow, 'id' | 'assetCode' | 'name' | 'category' | 'shortName'>
type Unit = Pick<InventoryUnitRow, 'id' | 'productId' | 'assetTag' | 'serialNo' | 'state' | 'retiredAtAd'>

export interface UnitLabelRow {
  unit_id: string
  product_id: string
  asset_code: string
  asset_tag: string
  name: string
  category: string
  status: string
  serial_no: string | null
  short_name: string | null
}

export interface UnitLabelBatch {
  schema: typeof UNIT_LABEL_SCHEMA
  units: UnitLabelRow[]
}

function required(value: string | null, field: string): string {
  if (!value || value !== value.trim() || value.length > 512 || Array.from(value).some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) {
    throw new Error('Invalid ' + field + '. Correct the inventory record first.')
  }
  return value
}

export function makeUnitLabelBatch(product: Product, units: readonly Unit[]): UnitLabelBatch {
  if (units.length > UNIT_LABEL_LIMIT) throw new Error('Too many units for one export. No file created.')
  const ids = new Set<string>()
  const tags = new Set<string>()
  const productId = required(product.id, 'product ID')
  const code = required(product.assetCode, 'product code')
  const name = required(product.name, 'equipment name')
  const category = required(product.category, 'category')
  const rows: UnitLabelRow[] = []
  for (const unit of units) {
    const id = required(unit.id, 'unit ID')
    const tag = required(unit.assetTag, 'asset tag')
    if (tag.length > UNIT_LABEL_TAG_LIMIT) {
      throw new Error('Asset tag exceeds the Sticker Studio history limit (118 characters). No file created.')
    }
    if (unit.productId !== productId || ids.has(id.toUpperCase()) || tags.has(tag.toUpperCase()) || tag.toUpperCase() === code.toUpperCase()) {
      throw new Error('Conflicting unit identity. No file created.')
    }
    ids.add(id.toUpperCase())
    tags.add(tag.toUpperCase())
    if (unit.state === 'Retired' || unit.retiredAtAd != null) continue
    rows.push({
      unit_id: id,
      product_id: productId,
      asset_code: code,
      asset_tag: tag,
      name,
      category,
      status: required(unit.state, 'status'),
      serial_no: unit.serialNo === null || unit.serialNo === '' ? null : required(unit.serialNo, 'serial number'),
      short_name: product.shortName === null || product.shortName === '' ? null : required(product.shortName, 'short name'),
    })
  }
  return { schema: UNIT_LABEL_SCHEMA, units: rows }
}

/** Exact product lookup; existing permission-filtered views, never finance columns.
 * Count plus a bounded range prevents a truncated response becoming a successful export.
 * This is a snapshot, not a reservation or an inventory write.
 */
export async function readUnitLabelBatch(assetCode: string): Promise<UnitLabelBatch> {
  const code = assetCode.trim()
  if (!/^EQ[0-9]{6}$/.test(code)) throw new Error('Enter the exact equipment product code (for example EQ000123).')
  const result = await listInventory({ chips: { asset_code: [code] }, withMoney: false, withCount: true, range: { from: 0, to: 1 } })
  const product = result.rows[0]
  if (result.total !== 1 || result.rows.length !== 1 || !product || product.assetCode !== code) {
    throw new Error('Equipment not found or not accessible.')
  }
  const units = await listUnits(product.id, { withMoney: false, withCount: true, range: { from: 0, to: UNIT_LABEL_LIMIT - 1 } })
  if (units.total == null || units.total !== units.rows.length || units.total > UNIT_LABEL_LIMIT) {
    throw new Error('Unit list is incomplete or exceeds 500 records. No file created.')
  }
  return makeUnitLabelBatch(product, units.rows)
}
