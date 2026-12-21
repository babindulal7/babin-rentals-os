import { describe, it, expect } from 'vitest'
import {
  BOX_CATEGORIES,
  CREW_ROLES,
  VEHICLE_TYPES,
  iconForCategory,
} from '../addBundle'

describe('addBundle query layer', () => {
  it('exports box categories set', () => {
    expect(BOX_CATEGORIES.has('Case')).toBe(true)
    expect(BOX_CATEGORIES.has('Bag')).toBe(true)
    expect(BOX_CATEGORIES.has('Camera')).toBe(false)
  })

  it('exports crew roles and vehicle types', () => {
    expect(CREW_ROLES.length).toBeGreaterThan(0)
    expect(VEHICLE_TYPES.length).toBeGreaterThan(0)
  })

  it('maps category to valid icon', () => {
    expect(iconForCategory('Camera')).toBe('camera')
    expect(iconForCategory('Case')).toBe('package')
  })

  it('falls back to the Other glyph for a category name outside the sixteen', () => {
    // `Consumable` is a real product_category member (0001_enums.sql:499) and a
    // seeded inventory_categories row (0123); 'Cameras' is the shape a renamed or
    // imported category takes. Neither may reach <Icon> as undefined.
    expect(iconForCategory('Consumable')).toBe(iconForCategory('Other'))
    expect(iconForCategory('Cameras')).toBe(iconForCategory('Other'))
    expect(iconForCategory('')).toBe(iconForCategory('Other'))
  })

  it('listActiveBundleTemplates returns empty array when empty or error', async () => {
    const { listActiveBundleTemplates } = await import('../addBundle')
    const res = await listActiveBundleTemplates()
    expect(res).toEqual([])
  })
})
