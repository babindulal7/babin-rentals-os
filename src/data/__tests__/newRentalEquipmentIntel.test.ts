import { describe, expect, it } from 'vitest'
import { newRentalEquipmentDetail } from '../newRentalEquipmentIntel'
import type { EquipmentResult } from '../../modules/rentals/booking/itemCatalogue'
import { rupees } from '../../lib/money'

/* F-RC17-18a (RC-17.5): the Serial field read "Bulk stock" for every row whose
   serial is '—'. Only a non-serialised product is bulk stock; a serialised product
   with no unit assigned yet is "Serial not yet assigned" (copy is a proposal for
   the copy owner). */

function equipmentRow(overrides: Partial<EquipmentResult>): EquipmentResult {
  return {
    kind: 'equipment',
    id: 'Sony FX3',
    productKey: 'prod-fx3',
    name: 'Sony FX3',
    serial: '—',
    category: 'Cameras',
    location: 'Kathmandu HQ',
    committedTo: '—',
    ratePaisa: rupees(5000),
    inBundles: [],
    availability: {
      level: 'available',
      label: 'Available',
      detail: 'Free for the selected window',
      tone: 'primary',
      icon: 'package',
      shortLines: [],
      freedLines: [],
    },
    haystack: [],
    ...overrides,
  }
}

function serialValue(row: EquipmentResult): unknown {
  const identity = newRentalEquipmentDetail(row).find((group) => group.title === 'Identity')
  return identity?.fields.find((field) => field.label === 'Serial')?.value
}

describe('newRentalEquipmentDetail — Serial field (F-RC17-18a)', () => {
  it('does not say "Bulk stock" for a serialised product with no unit assigned', () => {
    const value = serialValue(equipmentRow({ trackingMode: 'Serialised' }))
    expect(value).not.toBe('Bulk stock')
    expect(value).toBe('Serial not yet assigned')
  })

  it('keeps "Bulk stock" for a non-serialised product with no serial', () => {
    expect(serialValue(equipmentRow({ trackingMode: 'Quantity' }))).toBe('Bulk stock')
    expect(serialValue(equipmentRow({ trackingMode: 'Consumable' }))).toBe('Bulk stock')
  })

  it('shows the unit serial when the unit has one', () => {
    expect(serialValue(equipmentRow({ serial: 'FX3-001', trackingMode: 'Serialised' }))).toBe('FX3-001')
  })
})
